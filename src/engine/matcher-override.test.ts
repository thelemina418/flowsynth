import { describe, expect, it } from "vitest";
import { applyIn, fresh, ownCells } from "./fixtures";
import { cellsWithin, type Cell } from "./hex";
import { patternOf } from "./modules";
import { instancesOf, patternCells, type AdjacencyOverride } from "./resonance";
import type { GameState, HabitClass, ModuleType } from "./types";

// The matcher's override point (spec chunk 08, issue #91): the matcher
// knows whose pattern it checks, and one override can say "from this
// oscillator, stepping in this direction lands there" (Sync, #93) or
// "this cell counts as holding this type" (Chorus, #98). Nothing fills
// it yet, so an override that is present but empty changes nothing.

const HOUR = 3600;

function board(hours: Partial<Record<HabitClass, number>>, layout: [ModuleType, Cell][], cables: [Cell, Cell][] = []): GameState {
  const s = fresh();
  for (const [habitClass, h] of Object.entries(hours)) s.records.classCredit[habitClass as HabitClass] = h * HOUR;
  ownCells(s, cellsWithin(2));
  s.game.openClasses.push("roadie", "mixer");
  for (const [module, cell] of layout) {
    const made = applyIn(s, { type: "placeModule", module, cell });
    if (!made.ok) throw new Error(`fixture placement failed: ${made.reason}`);
  }
  for (const [source, target] of cables) {
    const made = applyIn(s, { type: "patchCable", cable: "patch", source, target });
    if (!made.ok) throw new Error(`fixture cable failed: ${made.reason}`);
  }
  return s;
}

const c = (q: number, r: number): Cell => ({ q, r });

// Layouts from resonance.test.ts and cross-category.test.ts.
const BOARDS: Record<string, () => GameState> = {
  "the acceptance layout": () => board({ engineer: 23 }, [["sine", c(0, 0)], ["triangle", c(1, 0)], ["triangle", c(0, 1)]]),
  "a Square ring with a Saw line": () => board({ engineer: 23 }, [["square", c(0, 0)], ["sine", c(1, 0)], ["sine", c(1, -1)], ["saw", c(-1, 0)], ["triangle", c(0, -1)], ["saw", c(-2, 0)], ["sine", c(-2, 1)]]),
  "a Formant beside a Reverb with a Patch in": () => board({ engineer: 23 }, [["formant", c(0, 0)], ["reverb", c(1, 0)], ["flywheel", c(-1, 1)]], [[c(-1, 1), c(0, 0)]]),
  "a Noise between a Blade and a Flywheel": () => board({ engineer: 23, roadie: 5, producer: 5 }, [["noise", c(0, 0)], ["blade", c(1, 0)], ["flywheel", c(1, -1)], ["pulse", c(-1, 0)], ["flywheel", c(-1, 1)]]),
};

const INERT: AdjacencyOverride = { step: () => null, holds: () => undefined };

describe("an override that is present but empty", () => {
  for (const [name, make] of Object.entries(BOARDS)) {
    it(`leaves every pattern's instances deep-equal: ${name}`, () => {
      const s = make();
      const { board: b } = s.game;
      const oscillators = b.placements.filter((p) => patternOf(p.module));
      expect(oscillators.some((p) => instancesOf(b, p).length > 0)).toBe(true);
      for (const p of oscillators) {
        const plain = instancesOf(b, p);
        expect(instancesOf(b, p, {})).toEqual(plain);
        expect(instancesOf(b, p, INERT)).toEqual(plain);
        // The rates read the same walk.
        expect(s.game.rates.oscillators.find((o) => o.cell.q === p.cell.q && o.cell.r === p.cell.r)?.instances).toEqual(plain);
      }
    });

    it(`leaves the pace runner's pattern walk deep-equal: ${name}`, () => {
      const { board: b } = make().game;
      for (const p of b.placements) {
        const pattern = patternOf(p.module);
        if (!pattern) continue;
        const plain = patternCells(b, pattern, p);
        expect(patternCells(b, pattern, p, {})).toEqual(plain);
        expect(patternCells(b, pattern, p, INERT)).toEqual(plain);
      }
    });
  }
});

// What #93 and #98 fill in, shown on hand-made overrides.
describe("the override point", () => {
  it("a step from the origin can land on a far cell, and the partner names the cord it went through", () => {
    // A Saw at (-2,0) with a Sine two cells away at (0,0): stepping east
    // (direction 1) from the Saw lands on the Sine, then one more step is
    // the Triangle.
    const { board: b } = board({ engineer: 23 }, [["saw", c(-2, 0)], ["sine", c(0, 0)], ["triangle", c(1, 0)]]).game;
    const saw = b.placements.find((p) => p.module === "saw")!;
    expect(instancesOf(b, saw)).toEqual([]);
    const sync: AdjacencyOverride = { step: (direction) => (direction === 1 ? { cell: c(0, 0), via: saw.cell } : null) };
    expect(instancesOf(b, saw, sync)).toEqual([{
      partners: [
        { cell: c(0, 0), module: "sine", via: c(-2, 0) },
        { cell: c(1, 0), module: "triangle", via: c(-2, 0) },
      ],
    }]);
  });

  it("the step is only from the origin itself: other cells see the real board", () => {
    const { board: b } = board({ engineer: 23 }, [["saw", c(-2, 0)], ["sine", c(-1, 0)]]).game;
    const saw = b.placements.find((p) => p.module === "saw")!;
    let asked = 0;
    const watch: AdjacencyOverride = { step: () => { asked++; return null; } };
    instancesOf(b, saw, watch);
    // 12 orientations, each path's first step only: [0] and [0, 0] leave the Saw once each.
    expect(asked).toBe(24);
  });

  it("a cell can count as holding a type: the partner reads the type it counts as, and what it really holds", () => {
    const { board: b } = board({ engineer: 23, mixer: 5 }, [["triangle", c(0, 0)], ["reverb", c(1, 0)], ["sine", c(0, 1)]]).game;
    const triangle = b.placements.find((p) => p.module === "triangle")!;
    const before = instancesOf(b, triangle);
    const chorus: AdjacencyOverride = { holds: (cell) => (cell.q === 1 && cell.r === 0 ? triangle.module : undefined) };
    const after = instancesOf(b, triangle, chorus);
    expect(after.length).toBeGreaterThan(before.length);
    expect(after.flatMap((i) => i.partners)).toContainEqual({ cell: c(1, 0), module: "triangle", holds: "reverb" });
  });

  it("the walk the pace runner reads follows the override too", () => {
    const { board: b } = board({ engineer: 23 }, [["saw", c(-2, 0)]]).game;
    const saw = b.placements[0]!;
    const sync: AdjacencyOverride = { step: (direction) => (direction === 1 ? { cell: c(0, 0), via: saw.cell } : null) };
    const east = patternCells(b, patternOf("saw")!, saw, sync).find((o) => o[0]!.via)!;
    expect(east.map((p) => p.cell)).toEqual([c(0, 0), c(1, 0)]);
    expect(east.map((p) => p.via)).toEqual([c(-2, 0), c(-2, 0)]);
  });
});

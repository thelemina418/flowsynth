import { describe, expect, it } from "vitest";
import { applyIn, fresh, ownCells } from "./fixtures";
import { channelFaders } from "./console";
import { entriesOf } from "./encyclopedia";
import { cellsWithin, type Cell } from "./hex";
import { arrivalOf, grantsOf } from "./levels";
import type { ChorusRate, GameState, HabitClass, ModuleType } from "./types";

// The Chorus (spec chunk 08, issue #98), through the GameState seam: the
// Mixer's third type, arriving alongside Mixer Lv 8's Effect. For the own
// pattern of each oscillator bordering it, its cell counts as holding a
// copy of that oscillator, read through the partner rule; for everything
// else it is the Effect it is. It has no facing, no fader and no lift.
//
// The spec's own test reads "a Chorus closes a Sine's pattern". A Sine
// asks for Triangles, so a copy of a Sine never closes it: the maintainer
// chose the copy rule over the Sine test, which a Triangle stands in for.

const HOUR = 3600;
const c = (q: number, r: number): Cell => ({ q, r });
const same = (a: Cell, b: Cell) => a.q === b.q && a.r === b.r;

function must(s: GameState, action: Parameters<typeof applyIn>[1]): void {
  const done = applyIn(s, action);
  if (!done.ok) throw new Error(`fixture ${action.type} failed: ${done.reason}`);
}

// Engineer far up its ladder, every class open, Mixer at `mixer` hours
// (Lv 8 at 23 h), the cells within 2 owned.
function board(layout: [ModuleType, Cell][], mixer = 23, cables: [Cell, Cell][] = []): GameState {
  const s = fresh();
  const hours: Partial<Record<HabitClass, number>> = { engineer: 23, mixer, producer: 5 };
  for (const [habitClass, h] of Object.entries(hours)) s.records.classCredit[habitClass as HabitClass] = h * HOUR;
  ownCells(s, cellsWithin(2));
  s.game.openClasses.push("roadie", "mixer");
  for (const [module, cell] of layout) must(s, { type: "placeModule", module, cell });
  for (const [source, target] of cables) must(s, { type: "patchCable", cable: "patch", source, target });
  return s;
}

const oscillatorAt = (s: GameState, cell: Cell) => s.game.rates.oscillators.find((o) => same(o.cell, cell))!;
const chorusAt = (s: GameState, cell: Cell) => s.game.rates.effects.find((e) => same(e.cell, cell)) as ChorusRate;

describe("the Chorus arrives", () => {
  it("alongside Mixer Lv 8's Effect, 23 h on the class", () => {
    expect(arrivalOf("chorus")).toEqual({ habitClass: "mixer", level: 8, hours: 23 });
    const before = board([], 17);
    expect(grantsOf(before).arrived).not.toContain("chorus");
    expect(applyIn(before, { type: "placeModule", module: "chorus", cell: c(0, 0) }).ok).toBe(false);
    expect(grantsOf(board([])).arrived).toContain("chorus");
  });

  it("with no facing and no fader", () => {
    const s = board([["chorus", c(0, 0)]]);
    expect(applyIn(s, { type: "rotateModule", cell: c(0, 0), turn: "clockwise" }).ok).toBe(false);
    expect(channelFaders(s)).not.toContainEqual({ kind: "channel", type: "chorus" });
  });

  it("with an Encyclopedia line in the Effects entry", () => {
    const line = "Chorus · each oscillator beside it counts it as one of its own type";
    const lines = (s: GameState) => entriesOf(s).find((e) => e.id === "effects")!.lines;
    // A placement reveals the entry, as any action does.
    expect(lines(board([["reverb", c(0, 0)]], 17))).not.toContain(line);
    expect(lines(board([["reverb", c(0, 0)]]))).toContain(line);
  });
});

describe("the Chorus's cell, for each bordering oscillator's own pattern", () => {
  // A Triangle at the centre with a Sine to its SE: its pattern wants two
  // touching oscillators beside it, and has one. A Chorus to its E, which
  // touches the Sine, counts as a Triangle for it.
  it("closes a Triangle's pattern from the Chorus's cell", () => {
    const alone = board([["triangle", c(0, 0)], ["sine", c(0, 1)]]);
    expect(oscillatorAt(alone, c(0, 0)).instances).toEqual([]);
    const s = board([["triangle", c(0, 0)], ["sine", c(0, 1)], ["chorus", c(1, 0)]]);
    const triangle = oscillatorAt(s, c(0, 0));
    expect(triangle.instances).toEqual([{
      partners: [
        { cell: c(1, 0), module: "triangle", holds: "chorus" },
        { cell: c(0, 1), module: "sine" },
      ],
    }]);
    expect(triangle.resonance.toNumber()).toBeCloseTo(1.75, 12);
    expect(chorusAt(s, c(1, 0))).toEqual({ cell: c(1, 0), role: "chorus", module: "chorus", closes: 1 });
  });

  it("adds no lift: the stacking cap holds", () => {
    const s = board([["triangle", c(0, 0)], ["sine", c(0, 1)], ["chorus", c(1, 0)]]);
    const triangle = oscillatorAt(s, c(0, 0));
    expect(triangle.liftsOffered).toBe(0);
    expect(triangle.lift.toNumber()).toBe(1);
  });

  it("counts as the oscillator's own type, so a Sine's copy never stands in for a Triangle", () => {
    const s = board([["sine", c(0, 0)], ["triangle", c(-1, 0)], ["chorus", c(1, 0)]]);
    expect(oscillatorAt(s, c(0, 0)).instances).toEqual([]);
    expect(chorusAt(s, c(1, 0)).closes).toBe(0);
  });

  it("is a copy for each bordering oscillator separately: a Chorus between two Saws is a Saw to each", () => {
    const s = board([["saw", c(-1, 0)], ["chorus", c(0, 0)], ["saw", c(1, 0)]]);
    // The Saw at (1,0): west, the Chorus (a Saw for it) then the Saw at (−1,0).
    expect(oscillatorAt(s, c(1, 0)).instances).toContainEqual({
      partners: [{ cell: c(0, 0), module: "saw", holds: "chorus" }, { cell: c(-1, 0), module: "saw" }],
    });
    expect(oscillatorAt(s, c(-1, 0)).instances).toContainEqual({
      partners: [{ cell: c(0, 0), module: "saw", holds: "chorus" }, { cell: c(1, 0), module: "saw" }],
    });
    expect(chorusAt(s, c(0, 0)).closes).toBe(2);
  });
});

describe("for everything else, the Chorus is an Effect", () => {
  it("an oscillator not bordering it sees the real board: a Saw's line ending on it two cells away", () => {
    // The Saw at (−1,0) runs east through a Sine at (0,0) to the Chorus
    // at (1,0): an Effect, not an oscillator, exactly as a Reverb there.
    const layout = (effect: ModuleType): [ModuleType, Cell][] => [["saw", c(-1, 0)], ["sine", c(0, 0)], [effect, c(1, 0)]];
    const chorus = board(layout("chorus"));
    const reverb = board(layout("reverb"));
    expect(oscillatorAt(chorus, c(-1, 0)).instances).toEqual([]);
    expect(oscillatorAt(chorus, c(-1, 0)).instances).toEqual(oscillatorAt(reverb, c(-1, 0)).instances);
  });

  it("a Formant beside it still counts it as its Effect partner", () => {
    const s = board([["formant", c(0, 0)], ["chorus", c(1, 0)], ["flywheel", c(-1, 1)]], 23, [[c(-1, 1), c(0, 0)]]);
    expect(oscillatorAt(s, c(0, 0)).instances).toEqual([{ partners: [{ cell: c(1, 0), module: "chorus" }] }]);
    expect(chorusAt(s, c(1, 0)).closes).toBe(0);
  });

  it("a Square counts it as one of its 4 sides, as any module", () => {
    const s = board([["square", c(0, 0)], ["sine", c(1, -1)], ["sine", c(-1, 0)], ["triangle", c(0, -1)], ["chorus", c(1, 0)]]);
    expect(oscillatorAt(s, c(0, 0)).instances).toHaveLength(1);
    expect(oscillatorAt(s, c(0, 0)).instances[0]!.partners).toContainEqual({ cell: c(1, 0), module: "chorus" });
    expect(chorusAt(s, c(1, 0)).closes).toBe(0);
  });
});

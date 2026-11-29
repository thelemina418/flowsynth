import { describe, expect, it } from "vitest";
import { advanceIn, applyIn, begin, fresh, giveHabit, openRoadie, ownCells, woundWall } from "./fixtures";
import { lifetimeCells, neighbours, ring, sameCell, type Cell } from "./hex";
import { wallAt, wallOf } from "./map";
import { wallRateAt } from "./rates";
import { scaledWalls } from "./conquest";
import type { GameState, ModuleType } from "./types";

// `Only in breathers` (spec 08, issue #99), through the GameState seam: the
// wall takes damage only during a breather, and regenerates always. In
// flow its rate reads no damage, so it only heals; a breather's `advance`
// fights it at the breather's 2×.

const HOUR = 3600;
// The ring-4 Quartz, the ring-3 Gneiss beside it (where the Blade
// stands), and the ring-2 cell behind that (its Flywheel).
const WALL = { q: -4, r: 2 };
const BESIDE = { q: -3, r: 2 };
const FEED = { q: -2, r: 2 };
// From BESIDE, the wall is NW (DIRECTIONS index 4).
const NW = 4;
// Quartz regen, as tuned (issue #104).
const REGEN = wallOf(WALL).regen.toNumber();
const WOUNDED = 1e149;
// The Blade's channel level that brings its strike up to the Quartz's
// scale: 14/s × 1.1^3475 ≈ 0.8 × its regen, so a breather's 2× outpaces
// the regen and flow alone never does.
const BLADE_LEVEL = 3475;
// Equal to 9 significant figures: these walls' numbers run past what an
// absolute closeness can read.
const near = (actual: number, expected: number) => expect(actual / expected).toBeCloseTo(1, 9);

function must(s: GameState, action: Parameters<typeof applyIn>[1]): void {
  const done = applyIn(s, action);
  if (!done.ok) throw new Error(`fixture ${action.type} failed: ${done.reason}`);
}

function place(s: GameState, module: ModuleType, cell: Cell, facing = 0): void {
  must(s, { type: "placeModule", module, cell });
  for (let i = 0; i < facing; i++) must(s, { type: "rotateModule", cell, turn: "clockwise" });
}

// Record, Roadie at 1 h, a fed Blade at BLADE_LEVEL facing the wall, and the wall worn
// down to WOUNDED.
function fighting(): GameState {
  const s = fresh();
  openRoadie(s);
  s.game.board.arc = "record";
  s.records.classCredit.roadie = HOUR;
  s.records.classCredit.producer = 4 * HOUR;
  for (const p of [...s.game.board.placements]) must(s, { type: "removeModule", cell: p.cell });
  s.game.console.channels.blade = BLADE_LEVEL;
  ownCells(s, [FEED, BESIDE]);
  place(s, "blade", BESIDE, NW);
  place(s, "flywheel", FEED);
  must(s, { type: "patchCable", cable: "patch", source: FEED, target: BESIDE });
  woundWall(s, WALL, WOUNDED);
  return s;
}

const hpOf = (s: GameState) => s.game.board.walls.find((w) => sameCell(w.cell, WALL))!.hp.toNumber();

function bladeDamage(s: GameState): number {
  const arm = s.game.rates.arms.find((a) => sameCell(a.cell, BESIDE));
  if (arm?.role !== "strike") throw new Error("no Blade");
  return arm.damage.toNumber();
}

// A 25-minute Engineer session, ended and dismissed: it banks 5 minutes.
function session(s: GameState): void {
  giveHabit(s, "Piano", "engineer");
  begin(s, 1500, 0);
  advanceIn(s, 1500, "flow");
  must(s, { type: "endSession", now: 1_000 });
  must(s, { type: "dismissSummary" });
}

describe("Only in breathers", () => {
  it("sits on the ring-4 Quartz (−4,2), which the ring-3 Gneiss (−3,2) borders", () => {
    const cells = lifetimeCells().filter((c) => wallAt(c)?.modifier === "breatherOnly");
    expect(cells).toEqual([WALL]);
    expect(wallOf(WALL).kind).toBe("quartz");
    expect(ring(WALL)).toBe(4);
    expect(neighbours(WALL).some((n) => sameCell(n, BESIDE))).toBe(true);
  });

  it("reads no damage in flow, though the Blade strikes it", () => {
    const s = fighting();
    expect(bladeDamage(s)).toBeGreaterThan(0);
    const rate = wallRateAt(s.game.rates, WALL);
    expect(rate.damage.toNumber()).toBe(0);
    expect(rate.net.toNumber()).toBe(-REGEN);
    // Under a breather's 2× it takes twice the Blade's strike.
    const breather = scaledWalls(s.game.rates, 2).walls.find((w) => sameCell(w.cell, WALL))!;
    near(breather.damage.toNumber(), 2 * bladeDamage(s));
  });

  it("regenerates in flow", () => {
    const s = fighting();
    session(s);
    near(hpOf(s), WOUNDED + REGEN * 1500);
  });

  it("loses HP to the Blade in a breather's advance, at 2×, while it regenerates", () => {
    const s = fighting();
    session(s);
    const before = hpOf(s);
    const strike = bladeDamage(s);
    must(s, { type: "takeBreather", now: 0 });
    advanceIn(s, 3600, "breather");
    const healedOnly = before + REGEN * 300;
    near(hpOf(s), healedOnly - 2 * strike * 300);
    expect(hpOf(s)).toBeLessThan(before);
    expect(s.game.breather.result!.walls).toEqual([expect.objectContaining({ cell: WALL, conquered: false, fought: true })]);
  });
});

// A Ram's stop and a Maul's halving (review of #90): they hold only while
// the wall takes damage, so on an `Only in breathers` wall they hold in a
// breather and never in flow, and the Arm's readout says so.
describe("Only in breathers, struck by a Ram or a Maul", () => {
  // Roadie at 12 h (the Maul has arrived) and a Corundum open (the Ram).
  function struckBy(module: "ram" | "maul"): GameState {
    const s = fighting();
    s.records.classCredit.roadie = 12 * HOUR;
    ownCells(s, [{ q: 4, r: 0 }]);
    must(s, { type: "removeModule", cell: BESIDE });
    s.game.console.channels[module] = BLADE_LEVEL - 40;
    place(s, module, BESIDE, NW);
    woundWall(s, WALL, WOUNDED);
    return s;
  }

  function strikeOf(s: GameState) {
    const arm = s.game.rates.arms.find((a) => sameCell(a.cell, BESIDE));
    if (arm?.role !== "strike") throw new Error("no Arm");
    return arm;
  }

  for (const [module, kept] of [["ram", 0], ["maul", 0.5]] as const) {
    it(`a ${module} leaves its regen whole in flow, and claims nothing`, () => {
      const s = struckBy(module);
      expect(strikeOf(s).damage.toNumber()).toBeGreaterThan(0);
      expect(strikeOf(s).stops).toBe(false);
      expect(strikeOf(s).halves).toBe(false);
      session(s);
      near(hpOf(s), WOUNDED + REGEN * 1500);
    });

    it(`a ${module} ${module === "ram" ? "stops" : "halves"} its regen in a breather's advance`, () => {
      const s = struckBy(module);
      session(s);
      const before = hpOf(s);
      const strike = strikeOf(s).damage.toNumber();
      must(s, { type: "takeBreather", now: 0 });
      advanceIn(s, 3600, "breather");
      near(hpOf(s), before + kept * REGEN * 300 - 2 * strike * 300);
    });
  }
});

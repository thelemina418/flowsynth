import { describe, expect, it } from "vitest";
import { advanceIn, applyIn, begin, fresh, giveHabit, openRoadie, ownCells, woundWall } from "./fixtures";
import { entriesOf, revealEntries } from "./encyclopedia";
import { wallOf } from "./map";
import { wallRateAt } from "./rates";
import { deserialize, serialize } from "./save";
import type { Cell } from "./hex";
import type { GameState, ModuleType, StrikeRate } from "./types";

// Arms retarget (spec chunk 08, issue #101), through the GameState seam.
// Roadie open leaves (1,−1) open; around it stand the Flint (2,−2) to its
// NE (60e3 HP), the Schists (2,−1) to its SE and (1,−2) to its N (3e6 HP
// each), and the open centre to its SW.

const HOUR = 3600;
const O = { q: 0, r: 0 };
const NE_CELL = { q: 1, r: -1 };
const FLINT = { q: 2, r: -2 };
const SCHIST_SE = { q: 2, r: -1 };
const SCHIST_N = { q: 1, r: -2 };
const OBSIDIAN = { q: 3, r: -3 };
const NE = 0;
const SW = 3;
const NW = 4;

function must(s: GameState, action: Parameters<typeof applyIn>[1]): void {
  const done = applyIn(s, action);
  if (!done.ok) throw new Error(`fixture ${action.type} failed: ${done.reason}`);
}

function place(s: GameState, module: ModuleType, cell: Cell, facing = 0): void {
  must(s, { type: "placeModule", module, cell });
  for (let i = 0; i < facing; i++) must(s, { type: "rotateModule", cell, turn: "clockwise" });
}

function sameCell(a: Cell, b: Cell): boolean {
  return a.q === b.q && a.r === b.r;
}

// Roadie open at Lv 9 (30 h: the Maul and Lance have arrived), Producer at
// 4 h (a Flywheel makes 1.4 charge/s), an empty board, in `arc`.
function armed(arc: "demo" | "record" = "record"): GameState {
  const s = fresh();
  openRoadie(s);
  s.records.classCredit.roadie = 30 * HOUR;
  s.records.classCredit.producer = 4 * HOUR;
  s.game.board.arc = arc;
  for (const p of [...s.game.board.placements]) must(s, { type: "removeModule", cell: p.cell });
  return s;
}

// `module` on `cell` facing `facing`, fed by a Flywheel on `feeder`.
function arm(s: GameState, module: ModuleType, cell: Cell, facing: number, feeder: Cell = O): GameState {
  place(s, module, cell, facing);
  place(s, "flywheel", feeder);
  must(s, { type: "patchCable", cable: "patch", source: feeder, target: cell });
  return s;
}

function armAt(s: GameState, cell: Cell): StrikeRate {
  const found = s.game.rates.arms.find((a) => sameCell(a.cell, cell));
  if (!found || found.role !== "strike") throw new Error("expected a striking Arm");
  return found;
}

describe("in Demo", () => {
  it("a Blade facing an open cell deals nothing", () => {
    const s = arm(armed("demo"), "blade", NE_CELL, SW);
    expect(armAt(s, NE_CELL).struck).toEqual([]);
    expect(armAt(s, NE_CELL).retargeted).toBe(false);
  });
});

describe("in Record, a faced Arm with nothing to fight", () => {
  it("strikes its weakest bordering wall, and keeps its facing", () => {
    const s = arm(armed(), "blade", NE_CELL, SW);
    const a = armAt(s, NE_CELL);
    expect(a.struck.map((w) => w.cell)).toEqual([FLINT]);
    expect(a.damage.toNumber()).toBeGreaterThan(0);
    expect(a.retargeted).toBe(true);
    expect(a.facing).toBe(SW);
    expect(s.game.board.placements.find((p) => sameCell(p.cell, NE_CELL))!.facing).toBe(SW);
  });

  it("reads HP left: a worn wall is weaker than a fresh one", () => {
    const s = armed();
    woundWall(s, SCHIST_SE, 1000);
    arm(s, "blade", NE_CELL, SW);
    expect(armAt(s, NE_CELL).struck.map((w) => w.cell)).toEqual([SCHIST_SE]);
  });

  it("breaks a tie clockwise from its facing", () => {
    // Facing SW, clockwise runs NW, N, NE, SE: the N Schist comes before
    // the SE one.
    const s = armed();
    woundWall(s, SCHIST_SE, 1000);
    woundWall(s, SCHIST_N, 1000);
    arm(s, "blade", NE_CELL, SW);
    expect(armAt(s, NE_CELL).struck.map((w) => w.cell)).toEqual([SCHIST_N]);
  });

  it("never turns away from a faced wall it can damage", () => {
    const s = armed();
    woundWall(s, SCHIST_SE, 1);
    arm(s, "blade", NE_CELL, NE);
    expect(armAt(s, NE_CELL).struck.map((w) => w.cell)).toEqual([FLINT]);
    expect(armAt(s, NE_CELL).retargeted).toBe(false);
  });

  it("turns from a faced wall that refuses it, and skips walls that refuse it", () => {
    // From (−2,1): the `No damage from beside it` Gneiss (−3,1) to its NW,
    // worn to 1 HP, then Basalt (−1,0) to its NE at 6e3.
    const shale = { q: -2, r: 1 };
    const gneiss = { q: -3, r: 1 };
    const s = armed();
    ownCells(s, [shale]);
    woundWall(s, gneiss, 1);
    arm(s, "blade", shale, NW, { q: -1, r: 1 });
    const a = armAt(s, shale);
    expect(a.struck.map((w) => w.cell)).toEqual([{ q: -1, r: 0 }]);
    expect(a.retargeted).toBe(true);
    expect(wallRateAt(s.game.rates, gneiss).damage.toNumber()).toBe(0);
  });

  it("a retargeted Maul halves the struck wall's regen", () => {
    const s = arm(armed(), "maul", NE_CELL, SW);
    expect(armAt(s, NE_CELL).halves).toBe(true);
    expect(wallRateAt(s.game.rates, FLINT).regen.toNumber()).toBeCloseTo(5, 9);
  });

  it("a retargeted Lance pierces along the new line", () => {
    const s = arm(armed(), "lance", NE_CELL, SW);
    expect(armAt(s, NE_CELL).struck.map((w) => w.cell)).toEqual([FLINT, OBSIDIAN]);
  });

  it("leaves the Pulse alone", () => {
    const s = arm(armed(), "pulse", NE_CELL, 0);
    expect(armAt(s, NE_CELL).retargeted).toBe(false);
    expect(armAt(s, NE_CELL).struck.map((w) => w.cell)).toEqual([FLINT, SCHIST_SE, SCHIST_N]);
  });
});

describe("the target", () => {
  it("changes only on a recompute", () => {
    const s = arm(armed(), "blade", NE_CELL, SW);
    giveHabit(s, "Piano", "engineer");
    begin(s, null, 0);
    advanceIn(s, 1, "flow");
    // The N Schist worn below the Flint mid-session: the cached target
    // holds until the session ends.
    woundWall(s, SCHIST_N, 10);
    advanceIn(s, 1, "flow");
    expect(armAt(s, NE_CELL).struck.map((w) => w.cell)).toEqual([FLINT]);
    must(s, { type: "endSession", now: 2 });
    expect(armAt(s, NE_CELL).struck.map((w) => w.cell)).toEqual([SCHIST_N]);
  });

  it("is picked again on load", () => {
    const s = arm(armed(), "blade", NE_CELL, SW);
    woundWall(s, SCHIST_N, 10);
    // Record loads from an open Obsidian, never from the saved arc.
    ownCells(s, [{ q: -3, r: 0 }]);
    const loaded = deserialize(serialize(s, 1_000)).state!;
    expect(armAt(loaded, NE_CELL).struck.map((w) => w.cell)).toEqual([SCHIST_N]);
    expect(armAt(loaded, NE_CELL).facing).toBe(SW);
  });
});

describe("the Arms entry", () => {
  const LINE = "Facing nothing · strikes the weakest wall beside it";
  const lines = (s: GameState) => entriesOf(s).find((e) => e.id === "arms")!.lines;

  it("gains the retarget line when Record begins", () => {
    const s = armed("demo");
    revealEntries(s);
    expect(lines(s)).not.toContain(LINE);
    s.game.board.arc = "record";
    expect(lines(s)).toContain(LINE);
  });
});

// The retarget asks the modifier rules delivery asks (spec 08 story 44,
// issues #99 and #101).
describe("a retarget reads the wall's modifier", () => {
  const session = (s: GameState) => {
    giveHabit(s, "Piano", "engineer");
    begin(s, 1500, 0);
    advanceIn(s, 1500, "flow");
    must(s, { type: "endSession", now: 1_000 });
    must(s, { type: "dismissSummary" });
  };
  const hpAt = (s: GameState, c: Cell) => s.game.board.walls.find((w) => sameCell(w.cell, c))!.hp.toNumber();

  it("never turns a Blade onto an `Only Pulse damage` wall, even the weakest beside it", () => {
    // The Blade on the ring-3 Gneiss (1,2) faces N onto its Flywheel (1,1).
    // Beside it: Gneiss (2,1) 3e7, Quartz (2,2) 1e150, the Only-Pulse
    // Granite (1,3) worn to 1000, Obsidian (0,3) 2.2e7; Flint (0,2) is owned.
    const GRANITE = { q: 1, r: 3 };
    const OBS = { q: 0, r: 3 };
    const s = armed();
    ownCells(s, [{ q: 1, r: 1 }, { q: 1, r: 2 }, { q: 0, r: 2 }]);
    woundWall(s, GRANITE, 1000);
    arm(s, "blade", { q: 1, r: 2 }, 5, { q: 1, r: 1 });
    const a = armAt(s, { q: 1, r: 2 });
    expect(a.retargeted).toBe(true);
    expect(a.struck.map((w) => w.cell)).toEqual([OBS]);
    expect(wallRateAt(s.game.rates, GRANITE).damage.toNumber()).toBe(0);
    session(s);
    const regen = wallOf(GRANITE).regen.toNumber();
    expect(hpAt(s, GRANITE) / (1000 + regen * 1500)).toBeCloseTo(1, 9);
  });

  it("turns a Blade onto an `Only in breathers` wall, whose damage counts only in a breather", () => {
    // The Blade on the ring-3 Gneiss (−3,2) faces SE onto its Flywheel
    // (−2,2). Its other neighbours are owned, bar the refused Gneiss
    // (−3,1) (`No damage from beside it`), so the Quartz (−4,2) is the
    // only wall it can damage.
    const QUARTZ = { q: -4, r: 2 };
    // The Quartz's numbers as tuned (issue #104), and a Blade channel
    // that brings its strike up to their scale (14/s × 1.1^3475).
    const REGEN = wallOf(QUARTZ).regen.toNumber();
    const WOUNDED = 1e149;
    const near = (actual: number, expected: number) => expect(actual / expected).toBeCloseTo(1, 9);
    const s = armed();
    s.game.console.channels.blade = 3475;
    ownCells(s, [{ q: -2, r: 2 }, { q: -3, r: 2 }, { q: -2, r: 1 }, { q: -3, r: 3 }, { q: -4, r: 3 }]);
    woundWall(s, QUARTZ, WOUNDED);
    arm(s, "blade", { q: -3, r: 2 }, 1, { q: -2, r: 2 });
    const a = armAt(s, { q: -3, r: 2 });
    expect(a.retargeted).toBe(true);
    expect(a.struck.map((w) => w.cell)).toEqual([QUARTZ]);
    const strike = a.damage.toNumber();
    expect(strike).toBeGreaterThan(0);
    const rate = wallRateAt(s.game.rates, QUARTZ);
    expect(rate.damage.toNumber()).toBe(0);
    near(rate.breatherDamage!.toNumber(), strike);
    // Flow: it only heals.
    session(s);
    near(hpAt(s, QUARTZ), WOUNDED + REGEN * 1500);
    // A breather: the retargeted strike lands, at 2×.
    expect(armAt(s, { q: -3, r: 2 }).struck.map((w) => w.cell)).toEqual([QUARTZ]);
    const before = hpAt(s, QUARTZ);
    must(s, { type: "takeBreather", now: 0 });
    advanceIn(s, 3600, "breather");
    near(hpAt(s, QUARTZ), before + REGEN * 300 - 2 * strike * 300);
    expect(hpAt(s, QUARTZ)).toBeLessThan(before);
  });
});

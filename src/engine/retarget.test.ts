import { describe, expect, it } from "vitest";
import { advanceIn, applyIn, begin, fresh, giveHabit, openRoadie, ownCells, woundWall } from "./fixtures";
import { entriesOf, revealEntries } from "./encyclopedia";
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

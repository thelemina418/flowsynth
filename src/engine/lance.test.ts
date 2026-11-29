import { describe, expect, it } from "vitest";
import { advanceIn, applyIn, begin, fresh, giveHabit, openRoadie, ownCells, woundWall } from "./fixtures";
import { grantsOf } from "./levels";
import { entriesOf, revealEntries } from "./encyclopedia";
import { channelFaders } from "./console";
import { cellKind } from "./board";
import { wallRateAt } from "./rates";
import { deserialize, serialize } from "./save";
import type { Cell } from "./hex";
import type { GameState, ModuleType, StrikeRate } from "./types";

// The Lance (spec chunk 08, issue #97), through the GameState seam. Roadie
// open leaves O, (1,−1), (1,0), (0,1), (−1,1) and (0,−1) open. Basalt
// (−1,0) borders the centre to its NW, and the Schist (−2,0) stands behind
// it in the same line.

const HOUR = 3600;
const O = { q: 0, r: 0 };
const SE = { q: 0, r: 1 };
const NE = 0;
const NW = 4;
const N = 5;
const BASALT_W = { q: -1, r: 0 };
const SCHIST_W = { q: -2, r: 0 };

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

// Roadie open at Lv 9 (30 h: the Lance has arrived), Producer at 4 h (a
// Flywheel makes 1.4 charge/s), and an empty board.
function armed(): GameState {
  const s = fresh();
  openRoadie(s);
  s.records.classCredit.roadie = 30 * HOUR;
  s.records.classCredit.producer = 4 * HOUR;
  for (const p of [...s.game.board.placements]) must(s, { type: "removeModule", cell: p.cell });
  return s;
}

// A Lance on `cell` facing `facing`, fed 1.4 charge/s by a Flywheel on
// `feeder` patched into it.
function lance(s: GameState, cell: Cell, facing: number, feeder: Cell): GameState {
  place(s, "lance", cell, facing);
  place(s, "flywheel", feeder);
  must(s, { type: "patchCable", cable: "patch", source: feeder, target: cell });
  return s;
}

function armAt(s: GameState, cell: Cell): StrikeRate {
  const arm = s.game.rates.arms.find((a) => sameCell(a.cell, cell));
  if (!arm || arm.role !== "strike") throw new Error("expected a striking Arm");
  return arm;
}

describe("the Lance arrives at Roadie Lv 9", () => {
  it("alongside Lv 9's Arm", () => {
    const s = fresh();
    openRoadie(s);
    s.records.classCredit.roadie = 29 * HOUR;
    expect(grantsOf(s).arrived).not.toContain("lance");
    const before = grantsOf(s).allowance.arm;
    s.records.classCredit.roadie = 30 * HOUR;
    expect(grantsOf(s).arrived).toContain("lance");
    expect(grantsOf(s).allowance.arm).toBe(before + 1);
  });

  it("brings its channel fader", () => {
    const types = channelFaders(armed()).map((f) => (f.kind === "channel" ? f.type : null));
    expect(types).toContain("lance");
  });
});

describe("the Lance", () => {
  it("strikes the wall it faces and the wall behind it, 8 × charge received each", () => {
    const s = lance(armed(), O, NW, SE);
    const arm = armAt(s, O);
    expect(arm.facing).toBe(NW);
    expect(arm.struck.map((w) => w.cell)).toEqual([BASALT_W, SCHIST_W]);
    expect(arm.struck.map((w) => w.damage.toNumber())).toEqual([expect.closeTo(11.2, 9), expect.closeTo(11.2, 9)]);
    expect(arm.damage.toNumber()).toBeCloseTo(22.4, 9);
    expect(wallRateAt(s.game.rates, BASALT_W).damage.toNumber()).toBeCloseTo(11.2, 9);
    expect(wallRateAt(s.game.rates, SCHIST_W).damage.toNumber()).toBeCloseTo(11.2, 9);
    expect(wallRateAt(s.game.rates, SCHIST_W).net.toNumber()).toBeCloseTo(11.2 - 15, 9);
  });

  it("strikes no dark cell behind", () => {
    // Sketch's arc ends at ring 2: the Gneiss (−3,1) behind the Schist
    // (−2,1) is dark.
    const shale = { q: -1, r: 1 };
    const s = lance(armed(), shale, NW, O);
    expect(armAt(s, shale).struck.map((w) => w.cell)).toEqual([{ q: -2, r: 1 }]);
  });

  it("strikes only the faced wall when the cell behind it isn't a wall", () => {
    const s = armed();
    ownCells(s, [SCHIST_W]);
    lance(s, O, NW, SE);
    expect(armAt(s, O).struck.map((w) => w.cell)).toEqual([BASALT_W]);
    expect(armAt(s, O).damage.toNumber()).toBeCloseTo(11.2, 9);
  });

  it("facing an open cell, it strikes nothing, though a wall stands beyond it", () => {
    // (1,−1) is open; the Flint (2,−2) stands behind it.
    const s = lance(armed(), O, NE, SE);
    expect(armAt(s, O).struck).toEqual([]);
    expect(s.game.rates.walls).toEqual([]);
  });

  it("strikes an `Only Arm damage` wall behind", () => {
    // Basalt (0,−1) left standing: the Lance faces it from the centre, and
    // the `Only Arm damage` Flint (0,−2) stands behind it.
    const s = armed();
    s.game.board.open = s.game.board.open.filter((c) => !sameCell(c, { q: 0, r: -1 }));
    lance(s, O, N, SE);
    const flint = { q: 0, r: -2 };
    expect(armAt(s, O).struck.map((w) => w.cell)).toEqual([{ q: 0, r: -1 }, flint]);
    expect(wallRateAt(s.game.rates, flint).damage.toNumber()).toBeCloseTo(11.2, 9);
  });

  it("deals a `No damage from beside it` wall behind nothing: Arms deal it nothing", () => {
    // From (−1,1) facing NW: the Schist (−2,1), then the Gneiss (−3,1).
    const shale = { q: -1, r: 1 };
    const gneiss = { q: -3, r: 1 };
    const s = armed();
    s.game.board.arc = "demo";
    lance(s, shale, NW, O);
    const arm = armAt(s, shale);
    expect(arm.struck.map((w) => w.cell)).toEqual([{ q: -2, r: 1 }, gneiss]);
    expect(arm.struck[1]!.damage.toNumber()).toBe(0);
    expect(arm.damage.toNumber()).toBeCloseTo(11.2, 9);
    expect(s.game.rates.walls.some((w) => sameCell(w.cell, gneiss) && w.damage.toNumber() > 0)).toBe(false);
  });

  it("its channel and the Arms bus multiply both strikes", () => {
    const s = armed();
    s.game.console.channels = { lance: 1 };
    s.game.console.buses = { arm: 1 };
    lance(s, O, NW, SE);
    // 11.2 × 1.1 × 1.05, twice.
    expect(armAt(s, O).damage.toNumber()).toBeCloseTo(2 * 12.936, 9);
  });
});

describe("conquest under a Lance", () => {
  it("times the fall of the wall behind by the pierce", () => {
    // The Flint (0,−2), regen 10, worn to 12 HP behind Basalt (0,−1): at
    // 11.2 − 10 = 1.2/s it falls at 10 s.
    const s = armed();
    s.game.board.open = s.game.board.open.filter((c) => !sameCell(c, { q: 0, r: -1 }));
    lance(s, O, N, SE);
    const flint = { q: 0, r: -2 };
    woundWall(s, flint, 12);
    giveHabit(s, "Piano", "engineer");
    begin(s, null, 0);
    advanceIn(s, 9.9, "flow");
    expect(cellKind(s.game.board, flint)).toBe("wall");
    advanceIn(s, 0.2, "flow");
    expect(cellKind(s.game.board, flint)).toBe("open");
  });
});

describe("the save", () => {
  it("round-trips a Lance with its pierce", () => {
    const loaded = deserialize(serialize(lance(armed(), O, NW, SE), 1_000)).state!;
    expect(armAt(loaded, O).struck.map((w) => w.cell)).toEqual([BASALT_W, SCHIST_W]);
  });
});

describe("the Arms entry", () => {
  const lines = (s: GameState) => entriesOf(s).find((e) => e.id === "arms")!.lines;
  const LANCE = "Lance · 8 × charge received to the wall it faces and the wall behind it";

  it("gains a line when the Lance arrives", () => {
    const s = fresh();
    openRoadie(s);
    revealEntries(s);
    s.records.classCredit.roadie = 29 * HOUR;
    expect(lines(s)).not.toContain(LANCE);
    s.records.classCredit.roadie = 30 * HOUR;
    expect(lines(s)).toContain(LANCE);
  });
});

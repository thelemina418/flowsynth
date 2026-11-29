import { describe, expect, it } from "vitest";
import { advanceIn, applyIn, begin, fresh, giveHabit, openRoadie, woundWall } from "./fixtures";
import { grantsOf } from "./levels";
import { entriesOf, revealEntries } from "./encyclopedia";
import { channelFaders } from "./console";
import { cellKind } from "./board";
import { wallRateAt } from "./rates";
import { deserialize, serialize } from "./save";
import type { Cell } from "./hex";
import type { GameState, ModuleType, StrikeRate } from "./types";

// The Maul (spec chunk 07, issue #74), through the GameState seam. Roadie
// open leaves O, (1,−1), (1,0), (0,1), (−1,1) and (0,−1) open; Basalt
// (−1,0), regen 1/s, borders the centre to its NW.

const HOUR = 3600;
const O = { q: 0, r: 0 };
const SE = { q: 0, r: 1 };
const NE = { q: 1, r: -1 };
const N = { q: 0, r: -1 };
const BASALT_W = { q: -1, r: 0 };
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

// Roadie open at Lv 6 (12 h: the Maul has arrived at Lv 5, 6 Arm allowance),
// Producer at 4 h (a Flywheel makes 1.4 charge/s, 3 Modulator allowance,
// 2 cables), and an empty board.
function armed(): GameState {
  const s = fresh();
  openRoadie(s);
  s.records.classCredit.roadie = 12 * HOUR;
  s.records.classCredit.producer = 4 * HOUR;
  for (const p of [...s.game.board.placements]) must(s, { type: "removeModule", cell: p.cell });
  return s;
}

// A Maul on the centre facing Basalt, fed 1.4 charge/s by a Flywheel on
// (0,1) patched into it.
function maulOnBasalt(): GameState {
  const s = armed();
  place(s, "maul", O, NW);
  place(s, "flywheel", SE);
  must(s, { type: "patchCable", cable: "patch", source: SE, target: O });
  return s;
}

function armAt(s: GameState, cell: Cell): StrikeRate {
  const arm = s.game.rates.arms.find((a) => sameCell(a.cell, cell));
  if (!arm || arm.role !== "strike") throw new Error("expected a striking Arm");
  return arm;
}

describe("the Maul arrives at Roadie Lv 5", () => {
  it("alongside Lv 5's Arm, moving no Arm allowance", () => {
    const s = fresh();
    openRoadie(s);
    const at = (hours: number) => {
      s.records.classCredit.roadie = hours * HOUR;
      return grantsOf(s);
    };
    expect(at(5).arrived).not.toContain("maul");
    expect(at(8).arrived).toContain("maul");
    expect([5, 8, 12, 17].map((h) => at(h).allowance.arm)).toEqual([4, 5, 6, 7]);
  });

  it("brings its channel fader", () => {
    const types = channelFaders(armed()).map((f) => (f.kind === "channel" ? f.type : null));
    expect(types).toContain("maul");
  });
});

describe("the Maul", () => {
  it("deals 25 × charge received to the wall it faces, and halves that wall's regen", () => {
    const s = maulOnBasalt();
    const arm = armAt(s, O);
    expect(arm.facing).toBe(NW);
    expect(arm.chargeReceived.toNumber()).toBeCloseTo(1.4, 9);
    expect(arm.struck.map((w) => w.cell)).toEqual([BASALT_W]);
    expect(arm.damage.toNumber()).toBeCloseTo(35, 9);
    expect(arm.halves).toBe(true);
    const wall = wallRateAt(s.game.rates, BASALT_W);
    expect(wall.damage.toNumber()).toBeCloseTo(35, 9);
    expect(wall.regen.toNumber()).toBe(0.5);
    expect(wall.net.toNumber()).toBeCloseTo(34.5, 9);
  });

  it("isn't fed by a bordering modulator without a cable or reach", () => {
    const s = armed();
    place(s, "maul", O, NW);
    place(s, "flywheel", SE);
    expect(armAt(s, O).chargeReceived.toNumber()).toBe(0);
    expect(armAt(s, O).halves).toBe(false);
  });

  it("two Mauls on one wall halve its regen once", () => {
    const s = maulOnBasalt();
    // A second Maul on (−1,1) facing N onto Basalt, fed by a Flywheel on
    // (0,−1) patched into it.
    place(s, "maul", { q: -1, r: 1 }, 5);
    place(s, "flywheel", N);
    must(s, { type: "patchCable", cable: "patch", source: N, target: { q: -1, r: 1 } });
    expect(armAt(s, { q: -1, r: 1 }).struck.map((w) => w.cell)).toEqual([BASALT_W]);
    const wall = wallRateAt(s.game.rates, BASALT_W);
    expect(wall.damage.toNumber()).toBeCloseTo(70, 9);
    expect(wall.regen.toNumber()).toBe(0.5);
  });

  it("dealing nothing, it halves nothing", () => {
    const s = armed();
    place(s, "maul", O, NW);
    // A Flywheel on (1,−1) patched straight into Basalt: the wall takes
    // damage, the Maul none to deal.
    place(s, "flywheel", NE);
    must(s, { type: "patchCable", cable: "patch", source: NE, target: BASALT_W });
    expect(armAt(s, O).damage.toNumber()).toBe(0);
    expect(armAt(s, O).halves).toBe(false);
    expect(wallRateAt(s.game.rates, BASALT_W).regen.toNumber()).toBe(1);
  });

  it("facing an open cell, it strikes and halves nothing", () => {
    const s = armed();
    place(s, "maul", O);
    place(s, "flywheel", SE);
    must(s, { type: "patchCable", cable: "patch", source: SE, target: O });
    expect(armAt(s, O).struck).toEqual([]);
    expect(armAt(s, O).halves).toBe(false);
    expect(s.game.rates.walls).toEqual([]);
  });

  it("its channel and the Arms bus multiply its damage", () => {
    const s = armed();
    s.game.console.channels = { maul: 1 };
    s.game.console.buses = { arm: 1 };
    place(s, "maul", O, NW);
    place(s, "flywheel", SE);
    must(s, { type: "patchCable", cable: "patch", source: SE, target: O });
    // 35 × 1.1 × 1.05.
    expect(armAt(s, O).damage.toNumber()).toBeCloseTo(40.425, 9);
  });
});

describe("conquest under a Maul", () => {
  it("times the fall by the halved regen", () => {
    // Basalt worn to 100 HP: at 35 − 0.5 = 34.5/s it falls at 2.899 s, at
    // 35 − 1 it would stand until 2.941 s.
    const s = maulOnBasalt();
    woundWall(s, BASALT_W, 100);
    giveHabit(s, "Piano", "engineer");
    begin(s, null, 0);
    advanceIn(s, 2.89, "flow");
    expect(cellKind(s.game.board, BASALT_W)).toBe("wall");
    advanceIn(s, 0.02, "flow");
    expect(cellKind(s.game.board, BASALT_W)).toBe("open");
  });
});

describe("the save", () => {
  it("round-trips a Maul with its halving", () => {
    const loaded = deserialize(serialize(maulOnBasalt(), 1_000)).state!;
    expect(armAt(loaded, O).damage.toNumber()).toBeCloseTo(35, 9);
    expect(wallRateAt(loaded.game.rates, BASALT_W).regen.toNumber()).toBe(0.5);
  });
});

describe("the Arms entry", () => {
  const lines = (s: GameState) => entriesOf(s).find((e) => e.id === "arms")!.lines;
  const MAUL = "Maul · 25 × charge received to the wall it faces · halves its regen";

  it("gains a line when the Maul arrives", () => {
    const s = fresh();
    openRoadie(s);
    revealEntries(s);
    s.records.classCredit.roadie = 5 * HOUR;
    expect(lines(s)).not.toContain(MAUL);
    s.records.classCredit.roadie = 8 * HOUR;
    expect(lines(s)).toContain(MAUL);
  });
});

import { describe, expect, it } from "vitest";
import { applyIn, fresh, openRoadie, ownCells } from "./fixtures";
import { grantsOf } from "./levels";
import { entriesOf, revealEntries } from "./encyclopedia";
import { channelFaders } from "./console";
import { deserialize, serialize } from "./save";
import type { Cell } from "./hex";
import type { GameState, ModuleType, StrikeRate } from "./types";

// The Striker and the Pulse (spec chunk 07, issue #73), through the
// GameState seam. Roadie open leaves O, (1,−1), (1,0), (0,1), (−1,1) and
// (0,−1) open; Basalt (−1,0) borders the centre, and (0,−1) borders four
// walls: Schist (1,−2), Basalt (−1,0), Flint (−1,−1) and Flint (0,−2).

const HOUR = 3600;
const O = { q: 0, r: 0 };
const SE = { q: 0, r: 1 };
const E = { q: 1, r: 0 };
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

// Roadie open at Lv 4 (5 h: the Striker and the Pulse have arrived, 4 Arm
// allowance), Producer at 4 h (a Flywheel makes 1.4 charge/s, 3 Modulator
// allowance, 2 cables), and an empty board.
function armed(): GameState {
  const s = fresh();
  openRoadie(s);
  s.records.classCredit.roadie = 5 * HOUR;
  s.records.classCredit.producer = 4 * HOUR;
  for (const p of [...s.game.board.placements]) must(s, { type: "removeModule", cell: p.cell });
  return s;
}

function armAt(s: GameState, cell: Cell): StrikeRate {
  const arm = s.game.rates.arms.find((a) => sameCell(a.cell, cell));
  if (!arm || arm.role !== "strike") throw new Error("expected a striking Arm");
  return arm;
}

function wallDamage(s: GameState, cell: Cell): number {
  return s.game.rates.walls.find((w) => sameCell(w.cell, cell))?.damage.toNumber() ?? 0;
}

describe("the Striker and the Pulse arrive at Roadie levels", () => {
  it("the Striker with Lv 3 and the Pulse with Lv 4, moving no Arm allowance", () => {
    const s = fresh();
    openRoadie(s);
    const at = (hours: number) => {
      s.records.classCredit.roadie = hours * HOUR;
      return grantsOf(s);
    };
    expect(at(1.5).arrived).not.toContain("striker");
    expect(at(3).arrived).toContain("striker");
    expect(at(3).arrived).not.toContain("pulse");
    expect(at(5).arrived).toContain("pulse");
    expect([0, 0.5, 1.5, 3, 5, 8].map((h) => at(h).allowance.arm)).toEqual([1, 2, 2, 3, 4, 5]);
  });

  it("each brings its channel fader", () => {
    const s = armed();
    const types = channelFaders(s).map((f) => (f.kind === "channel" ? f.type : null));
    expect(types).toContain("striker");
    expect(types).toContain("pulse");
  });
});

describe("the Striker", () => {
  it("beside a Flywheel, with no cable, it deals 6 × the Flywheel's output to the wall it faces", () => {
    const s = armed();
    place(s, "striker", O, NW);
    // A Flywheel on (0,1) facing NE: its reach is (1,0) and (2,−1).
    place(s, "flywheel", SE);
    const arm = armAt(s, O);
    expect(arm.chargeReceived.toNumber()).toBeCloseTo(1.4, 9);
    expect(arm.struck.map((w) => w.cell)).toEqual([BASALT_W]);
    expect(arm.damage.toNumber()).toBeCloseTo(8.4, 9);
    expect(wallDamage(s, BASALT_W)).toBeCloseTo(8.4, 9);
  });

  it("the Flywheel's own reach still delivers", () => {
    const s = armed();
    place(s, "striker", O, NW);
    place(s, "sine", E);
    place(s, "flywheel", SE);
    expect(s.game.rates.oscillators.find((o) => sameCell(o.cell, E))!.chargeReceived.toNumber()).toBeCloseTo(1.4, 9);
  });

  it("adds what it receives by cable to every bordering modulator's output", () => {
    const s = armed();
    place(s, "striker", O, NW);
    place(s, "flywheel", SE);
    // A second Flywheel on (1,−1), patched into the Striker: it borders it
    // too, so its output counts twice, once fed and once delivered.
    place(s, "flywheel", NE);
    must(s, { type: "patchCable", cable: "patch", source: NE, target: O });
    expect(armAt(s, O).chargeReceived.toNumber()).toBeCloseTo(4.2, 9);
    expect(wallDamage(s, BASALT_W)).toBeCloseTo(25.2, 9);
  });

  it("facing an open cell, it deals nothing", () => {
    const s = armed();
    place(s, "striker", O);
    place(s, "flywheel", SE);
    expect(armAt(s, O).struck).toEqual([]);
    expect(armAt(s, O).damage.toNumber()).toBe(0);
    expect(s.game.rates.walls).toEqual([]);
  });

  it("its channel and the Arms bus multiply its damage", () => {
    const s = armed();
    s.game.console.channels = { striker: 1 };
    s.game.console.buses = { arm: 1 };
    place(s, "striker", O, NW);
    place(s, "flywheel", SE);
    // 8.4 × 1.1 × 1.05.
    expect(wallDamage(s, BASALT_W)).toBeCloseTo(9.702, 9);
  });
});

describe("a Reverb's field", () => {
  // Mixer open (the Reverb and 1 Effect), and a Reverb on (1,−1): it
  // borders the centre, not the Flywheel on (0,1).
  function reverbed(): GameState {
    const s = armed();
    s.game.openClasses.push("mixer");
    place(s, "reverb", NE);
    return s;
  }

  it("lifts a Striker's damage by ×1.2", () => {
    const s = reverbed();
    place(s, "striker", O, NW);
    place(s, "flywheel", SE);
    // 6 × 1.4 × 1.2.
    expect(wallDamage(s, BASALT_W)).toBeCloseTo(10.08, 9);
  });

  it("lifts a Pulse's damage by ×1.2", () => {
    const s = reverbed();
    place(s, "pulse", O);
    place(s, "flywheel", SE, 5);
    // 3 × 1.4 × 1.2.
    expect(wallDamage(s, BASALT_W)).toBeCloseTo(5.04, 9);
  });
});

describe("the save", () => {
  it("round-trips a placed Striker and Pulse with their rates", () => {
    const s = armed();
    place(s, "striker", O, NW);
    place(s, "flywheel", SE);
    place(s, "pulse", N);
    const loaded = deserialize(serialize(s, 1_000)).state!;
    expect(loaded.game.board.placements).toEqual(s.game.board.placements);
    expect(armAt(loaded, O).damage.toNumber()).toBeCloseTo(8.4, 9);
    expect(armAt(loaded, N).struck).toHaveLength(4);
  });
});

describe("the Arms entry", () => {
  const lines = (s: GameState) => entriesOf(s).find((e) => e.id === "arms")!.lines;
  const STRIKER = "Striker · 6 × charge as damage · bordering modulators feed it";
  const PULSE = "Pulse · 3 × charge received to every bordering wall";

  it("gains a line for each as it arrives", () => {
    const s = fresh();
    openRoadie(s);
    revealEntries(s);
    expect(lines(s)).not.toContain(STRIKER);
    s.records.classCredit.roadie = 3 * HOUR;
    expect(lines(s)).toContain(STRIKER);
    expect(lines(s)).not.toContain(PULSE);
    s.records.classCredit.roadie = 5 * HOUR;
    expect(lines(s)).toContain(PULSE);
  });
});

describe("the Pulse", () => {
  it("has no facing, and damages every wall it borders by 3 × charge received", () => {
    const s = armed();
    place(s, "pulse", N);
    expect(s.game.board.placements.find((p) => p.module === "pulse")!.facing).toBeUndefined();
    place(s, "flywheel", O, 5);
    must(s, { type: "patchCable", cable: "patch", source: O, target: N });
    const arm = armAt(s, N);
    expect(arm.facing).toBeNull();
    expect(arm.chargeReceived.toNumber()).toBeCloseTo(1.4, 9);
    expect(arm.struck).toHaveLength(4);
    for (const { cell, damage } of arm.struck) {
      expect(damage.toNumber()).toBeCloseTo(4.2, 9);
      expect(wallDamage(s, cell)).toBeCloseTo(4.2, 9);
    }
  });

  it("isn't fed by a bordering modulator without a cable or reach", () => {
    const s = armed();
    place(s, "pulse", O);
    // Facing NE, the Flywheel on (0,1) reaches (1,0) and (2,−1), not O.
    place(s, "flywheel", SE);
    expect(armAt(s, O).chargeReceived.toNumber()).toBe(0);
    expect(wallDamage(s, BASALT_W)).toBe(0);
  });

  it("away from walls it strikes nothing", () => {
    const s = armed();
    // Basalt (−1,0) owned, the centre borders no wall.
    ownCells(s, [BASALT_W]);
    place(s, "pulse", O);
    place(s, "flywheel", SE, 5);
    expect(armAt(s, O).chargeReceived.toNumber()).toBeCloseTo(1.4, 9);
    expect(armAt(s, O).struck).toEqual([]);
    expect(s.game.rates.walls).toEqual([]);
  });

  it("its channel and the Arms bus multiply its damage", () => {
    const s = armed();
    s.game.console.channels = { pulse: 2 };
    s.game.console.buses = { arm: 1 };
    place(s, "pulse", O);
    place(s, "flywheel", SE, 5);
    // 3 × 1.4 × 1.21 × 1.05.
    expect(wallDamage(s, BASALT_W)).toBeCloseTo(5.33610, 9);
  });
});

// A striking Arm turns exactly when it strikes the wall it faces (review
// of chunk 07): the Blade, Striker and Maul turn; the Pulse, striking
// every bordering wall, doesn't.
describe("a striking Arm turns when it strikes its faced wall", () => {
  it("the Blade, Striker and Maul take a turn; the Pulse refuses one", () => {
    const s = armed();
    s.records.classCredit.roadie = 12 * HOUR;
    const turns = (module: ModuleType) => {
      place(s, module, O);
      const turned = applyIn(s, { type: "rotateModule", cell: O, turn: "clockwise" }).ok;
      must(s, { type: "removeModule", cell: O });
      return turned;
    };
    expect(["blade", "striker", "maul", "pulse"].map((m) => turns(m as ModuleType))).toEqual([true, true, true, false]);
  });
});

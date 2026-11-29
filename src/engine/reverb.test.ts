import { describe, expect, it } from "vitest";
import { advanceIn, applyIn, fresh, ownCells, openRoadie } from "./fixtures";
import { SCHIST_CELL } from "./map";
import { cloneState } from "./state";
import type { Cell } from "./hex";
import type { FieldRate, GameState, ModuleType, StrikeRate } from "./types";

// The Reverb (spec chunk 07, issue #68), through the GameState seam: a
// facing-free Effect whose ring-1 field lifts every oscillator, modulator
// and striking Arm among its 6 neighbours by 1 + 0.2 × its channel
// (×1.2 at level 0); the Effects bus doesn't reach it (the stacking cap). A module in two fields takes the largest lift, never
// a product. Walls, empty cells and Effects are never lifted.

const HOUR = 3600;
const O = { q: 0, r: 0 };
const E = { q: 1, r: 0 };
const NE = { q: 1, r: -1 };
const SE = { q: 0, r: 1 };
const BASALT_N = { q: 0, r: -1 };
const SHALE = { q: -1, r: 1 };

function must(s: GameState, action: Parameters<typeof applyIn>[1]): void {
  const done = applyIn(s, action);
  if (!done.ok) throw new Error(`fixture ${action.type} failed: ${done.reason}`);
}

function place(s: GameState, module: ModuleType, cell: Cell): void {
  must(s, { type: "placeModule", module, cell });
}

const same = (a: Cell, b: Cell) => a.q === b.q && a.r === b.r;
const oscillatorAt = (s: GameState, cell: Cell) => s.game.rates.oscillators.find((o) => same(o.cell, cell))!;

// Mixer open (the marked Schist owned), at `hours` on the class: Lv 1
// (0.5 h) allows 2 Effects.
function mixer(hours = 0): GameState {
  const s = fresh();
  ownCells(s, [SHALE, SCHIST_CELL]);
  s.game.openClasses.push("mixer");
  s.records.classCredit.mixer = hours * HOUR;
  return s;
}

describe("a Reverb's field on an oscillator", () => {
  it("a Sine beside a Reverb reads ×1.2, and its rate rises by that", () => {
    const s = mixer();
    place(s, "sine", O);
    const before = oscillatorAt(s, O).rate.toNumber();
    expect(oscillatorAt(s, O).lift.toNumber()).toBe(1);
    place(s, "reverb", E);
    expect(oscillatorAt(s, O).lift.toNumber()).toBeCloseTo(1.2, 12);
    expect(oscillatorAt(s, O).rate.toNumber()).toBeCloseTo(before * 1.2, 12);
  });

  it("inside two fields it still reads ×1.2, never a product", () => {
    const s = mixer(0.5);
    place(s, "sine", O);
    place(s, "reverb", E);
    place(s, "reverb", NE);
    expect(oscillatorAt(s, O).lift.toNumber()).toBeCloseTo(1.2, 12);
  });

  it("a Reverb channel level raises the lift by 0.2 × 1.1", () => {
    const s = mixer();
    s.game.console.channels.reverb = 1;
    place(s, "sine", O);
    place(s, "reverb", E);
    expect(oscillatorAt(s, O).lift.toNumber()).toBeCloseTo(1.22, 12);
    expect((s.game.rates.effects[0] as FieldRate).lift.toNumber()).toBeCloseTo(1.22, 12);
  });

  it("the Effects bus doesn't reach the lift: its channel alone (the stacking cap)", () => {
    const s = mixer();
    s.game.console.buses = { effect: 3 };
    place(s, "sine", O);
    place(s, "reverb", E);
    expect(oscillatorAt(s, O).lift.toNumber()).toBeCloseTo(1.2, 12);
  });

  it("a Reverb two cells away lifts nothing", () => {
    const s = mixer();
    place(s, "sine", O);
    place(s, "reverb", SCHIST_CELL);
    expect(oscillatorAt(s, O).lift.toNumber()).toBe(1);
  });
});

describe("a Reverb's field on a modulator", () => {
  it("a Flywheel in a field delivers 1.2 × output, so its target's charge factor reads 1 + ln(1 + 1.2 × output)", () => {
    const s = mixer();
    // A Flywheel on (0,1) facing NE reaches (1,0) and (2,−1).
    place(s, "flywheel", SE);
    place(s, "sine", E);
    place(s, "reverb", O);
    expect(s.game.rates.modulators[0]!.output.toNumber()).toBeCloseTo(1.2, 12);
    expect(oscillatorAt(s, E).chargeReceived.toNumber()).toBeCloseTo(1.2, 12);
    expect(oscillatorAt(s, E).charge.toNumber()).toBeCloseTo(1 + Math.log(2.2), 12);
  });
});

describe("a Reverb's field on an Arm", () => {
  // Roadie and Mixer open. A Blade at the centre turned NW to Basalt
  // (−1,0), patched from a Flywheel on (1,0) at 1 charge/s: 10/s.
  function bladed(): GameState {
    const s = mixer(0.5);
    openRoadie(s);
    s.records.classCredit.roadie = 1.5 * HOUR;
    place(s, "blade", O);
    for (let i = 0; i < 4; i++) must(s, { type: "rotateModule", cell: O, turn: "clockwise" });
    place(s, "flywheel", E);
    must(s, { type: "patchCable", cable: "patch", source: E, target: O });
    return s;
  }

  it("a striking Blade in a field deals 1.2 × its damage", () => {
    const s = bladed();
    expect((s.game.rates.arms[0] as StrikeRate).damage.toNumber()).toBeCloseTo(10, 12);
    // Basalt (0,−1) borders the Blade but not the Flywheel.
    place(s, "reverb", BASALT_N);
    expect((s.game.rates.arms[0] as StrikeRate).damage.toNumber()).toBeCloseTo(12, 12);
    expect(s.game.rates.walls[0]!.damage.toNumber()).toBeCloseTo(12, 12);
  });

  it("walls, empty cells and Effects are never lifted", () => {
    const s = bladed();
    // Beside the Reverb on (0,−1): walls (1,−2), (−1,0), (−1,−1) and
    // (0,−2), the Reverb on (1,−1), and the Blade. Beside the one on
    // (1,−1): walls (2,−2), (2,−1) and (1,−2), the Flywheel, the Blade and
    // the other Reverb.
    place(s, "reverb", BASALT_N);
    place(s, "reverb", NE);
    const fields = s.game.rates.effects as FieldRate[];
    expect(fields.map((f) => f.lifted)).toEqual([[O], [E, O]]);
  });

  it("a guarding Arm is never lifted", () => {
    const s = bladed();
    place(s, "guardPlate", BASALT_N);
    place(s, "reverb", NE);
    expect((s.game.rates.effects[0] as FieldRate).lifted).toEqual([E, O]);
  });
});

describe("Effects make nothing themselves", () => {
  it("a lone Reverb adds no ν and no charge", () => {
    const s = mixer();
    place(s, "reverb", O);
    expect(s.game.rates.total.toNumber()).toBe(0);
    expect(s.game.rates.oscillators).toEqual([]);
    expect(s.game.rates.effects).toMatchObject([{ role: "field", module: "reverb", lifted: [] }]);
  });

  it("counts as a module for a Square's any-module pattern", () => {
    const s = mixer(0.5);
    s.records.classCredit.engineer = 3 * HOUR;
    ownCells(s, [{ q: -1, r: 0 }, BASALT_N]);
    place(s, "square", O);
    place(s, "sine", E);
    place(s, "triangle", SE);
    place(s, "triangle", NE);
    expect(oscillatorAt(s, O).instances).toHaveLength(0);
    place(s, "reverb", BASALT_N);
    expect(oscillatorAt(s, O).instances).toHaveLength(1);
  });

  it("advance in upgrade mode changes nothing with a Reverb on the board", () => {
    const s = mixer();
    place(s, "sine", O);
    place(s, "reverb", E);
    const before = cloneState(s);
    advanceIn(s, 10_000, "upgrade");
    expect(s).toEqual(before);
  });
});

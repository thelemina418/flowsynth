import { describe, expect, it } from "vitest";
import { applyIn, fresh, ownCells } from "./fixtures";
import { cellsWithin, type Cell } from "./hex";
import { channelFaders, costOf } from "./console";
import { grantsOf } from "./levels";
import type { GameState, HabitClass, ModuleType, OscillatorRate } from "./types";

// Cross-category oscillators (spec chunk 07, issue #75), through the
// GameState seam: Formant resonates beside an Effect while a cable leg
// ends on it; Noise resonates between an Arm and a modulator that border
// each other.

const HOUR = 3600;

function credited(hours: Partial<Record<HabitClass, number>>): GameState {
  const s = fresh();
  for (const [habitClass, h] of Object.entries(hours)) s.records.classCredit[habitClass as HabitClass] = h * HOUR;
  return s;
}

describe("Formant and Noise arrive alongside Engineer levels", () => {
  it("Formant arrives with Lv 5's Oscillator, Noise with Lv 6's Release, moving no grant", () => {
    // Lv 5 at 8 h, Lv 6 at 12 h: retuned so both land before the Obsidian
    // falls (chunk 07 review).
    const hours = [7.99, 8, 11.99, 12];
    const arrived = hours.map((h) => grantsOf(credited({ engineer: h })).arrived.filter((m) => m === "formant" || m === "noise" || m === "release"));
    expect(arrived).toEqual([[], ["formant"], ["formant"], ["formant", "release", "noise"]]);
    expect(hours.map((h) => grantsOf(credited({ engineer: h })).allowance.oscillator)).toEqual([4, 5, 5, 5]);
  });

  it("each brings its channel fader: Formant's at 4e4 ν, Noise's at 3e5 ν", () => {
    const s = credited({ engineer: 23 });
    const channels = channelFaders(s).flatMap((f) => (f.kind === "channel" ? [f.type] : []));
    expect(channels).toEqual(expect.arrayContaining(["formant", "noise"]));
    expect(costOf(s, { kind: "channel", type: "formant" }).toNumber()).toBe(4e4);
    expect(costOf(s, { kind: "channel", type: "noise" }).toNumber()).toBe(3e5);
  });
});

const O: Cell = { q: 0, r: 0 };
const NE: Cell = { q: 1, r: -1 };
const E: Cell = { q: 1, r: 0 };
const SW: Cell = { q: -1, r: 1 };
const W: Cell = { q: -1, r: 0 };
const NW: Cell = { q: 0, r: -1 };

const at = (h: Cell) => `${h.q},${h.r}`;
const partnersOf = (rate: OscillatorRate) => rate.instances.map((i) => i.partners.map((p) => `${p.module}@${at(p.cell)}`).sort().join(" ")).sort();

function must(s: GameState, action: Parameters<typeof applyIn>[1]): void {
  const done = applyIn(s, action);
  if (!done.ok) throw new Error(`fixture ${action.type} failed: ${done.reason}`);
}

function place(s: GameState, module: ModuleType, cell: Cell): void {
  must(s, { type: "placeModule", module, cell });
}

function rateAt(s: GameState, cell: Cell): OscillatorRate {
  const rate = s.game.rates.oscillators.find((o) => o.cell.q === cell.q && o.cell.r === cell.r);
  if (!rate) throw new Error(`no oscillator rate at ${at(cell)}`);
  return rate;
}

// The whole Sketch board owned, every class open: Engineer Lv 8 (23 h,
// Formant and Noise arrived), Producer, Roadie and Mixer at `hours`.
function board(hours: Partial<Record<HabitClass, number>> = {}): GameState {
  const s = credited({ engineer: 23, ...hours });
  ownCells(s, cellsWithin(2));
  s.game.openClasses.push("roadie", "mixer");
  return s;
}

describe("Formant: beside an Effect, with a cable in", () => {
  it("beside a Reverb with a Patch in, it resonates ×3.5 with the Reverb as its partner", () => {
    const s = board();
    place(s, "formant", O);
    place(s, "reverb", E);
    place(s, "flywheel", SW);
    must(s, { type: "patchCable", cable: "patch", source: SW, target: O });
    const formant = rateAt(s, O);
    expect(partnersOf(formant)).toEqual(["reverb@1,0"]);
    expect(formant.resonance.toNumber()).toBe(3.5);
  });

  it("a Filter is an Effect partner too: beside one with a Patch in, it resonates ×3.5", () => {
    // Mixer Lv 4 (5 h): the Filter has arrived.
    const s = board({ mixer: 5 });
    place(s, "formant", O);
    place(s, "filter", E);
    place(s, "flywheel", SW);
    must(s, { type: "patchCable", cable: "patch", source: SW, target: O });
    const formant = rateAt(s, O);
    expect(partnersOf(formant)).toEqual(["filter@1,0"]);
    expect(formant.resonance.toNumber()).toBe(3.5);
  });

  it("a Delay is an Effect partner too: beside one with a Patch in, it resonates ×3.5", () => {
    // Mixer Lv 2 (1.5 h): the Delay has arrived.
    const s = board({ mixer: 1.5 });
    place(s, "formant", O);
    place(s, "delay", E);
    place(s, "flywheel", SW);
    must(s, { type: "patchCable", cable: "patch", source: SW, target: O });
    const formant = rateAt(s, O);
    expect(partnersOf(formant)).toEqual(["delay@1,0"]);
    expect(formant.resonance.toNumber()).toBe(3.5);
  });

  it("a Delay's copy landing on it isn't a cable in: beside a Reverb, it doesn't resonate", () => {
    // A Flywheel on SW faces NE; a Delay on O facing NE copies it onto
    // (2,−2), two cells ahead, past the Flywheel's own reach.
    const s = board({ mixer: 1.5 });
    const ahead: Cell = { q: 2, r: -2 };
    place(s, "formant", ahead);
    place(s, "reverb", { q: 2, r: -1 });
    place(s, "flywheel", SW);
    place(s, "delay", O);
    const formant = rateAt(s, ahead);
    expect(formant.chargeReceived.toNumber()).toBeGreaterThan(0);
    expect(formant.instances).toEqual([]);
    expect(formant.resonance.toNumber()).toBe(1);
  });

  it("with only plain reach charging it, it doesn't resonate", () => {
    const s = board();
    place(s, "formant", O);
    place(s, "reverb", E);
    // A Flywheel on SW faces NE: its reach runs through O.
    place(s, "flywheel", SW);
    const formant = rateAt(s, O);
    expect(formant.chargeReceived.toNumber()).toBeGreaterThan(0);
    expect(formant.instances).toEqual([]);
    expect(formant.resonance.toNumber()).toBe(1);
  });

  it("with a Patch in but no Effect beside it, it doesn't resonate", () => {
    const s = board();
    place(s, "formant", O);
    place(s, "reverb", { q: 2, r: 0 });
    place(s, "flywheel", SW);
    must(s, { type: "patchCable", cable: "patch", source: SW, target: O });
    expect(rateAt(s, O).instances).toEqual([]);
  });

  it("a Mult leg counts as a cable in", () => {
    // Producer Lv 6 (12 h): the Mult has arrived.
    const s = board({ producer: 12 });
    place(s, "formant", O);
    place(s, "reverb", E);
    place(s, "flywheel", SW);
    place(s, "sine", W);
    must(s, { type: "patchCable", cable: "mult", source: SW, target: W, second: O });
    expect(partnersOf(rateAt(s, O))).toEqual(["reverb@1,0"]);
  });

  it("each bordering Effect is an instance: two Reverbs resonate ×4.75, 1 + 2.5 + 1.25", () => {
    // Mixer Lv 1 (0.5 h): 2 Effects.
    const s = board({ mixer: 0.5 });
    place(s, "formant", O);
    place(s, "reverb", E);
    place(s, "reverb", NW);
    place(s, "flywheel", SW);
    must(s, { type: "patchCable", cable: "patch", source: SW, target: O });
    const formant = rateAt(s, O);
    expect(partnersOf(formant)).toEqual(["reverb@0,-1", "reverb@1,0"]);
    expect(formant.resonance.toNumber()).toBe(4.75);
  });

  it("unplugging the cable ends the resonance", () => {
    const s = board();
    place(s, "formant", O);
    place(s, "reverb", E);
    place(s, "flywheel", SW);
    must(s, { type: "patchCable", cable: "patch", source: SW, target: O });
    must(s, { type: "unplugCable", source: SW });
    expect(rateAt(s, O).instances).toEqual([]);
  });
});

describe("Noise: an Arm and a modulator that border each other", () => {
  it("a Blade and a Flywheel on two touching neighbours resonate ×4, either way round", () => {
    for (const [arm, modulator] of [[E, NE], [NE, E]] as const) {
      const s = board();
      place(s, "noise", O);
      place(s, "blade", arm);
      place(s, "flywheel", modulator);
      const noise = rateAt(s, O);
      expect(partnersOf(noise)).toEqual([`blade@${at(arm)} flywheel@${at(modulator)}`]);
      expect(noise.resonance.toNumber()).toBe(4);
    }
  });

  it("an Arm and a modulator on opposite sides don't resonate", () => {
    const s = board();
    place(s, "noise", O);
    place(s, "blade", E);
    place(s, "flywheel", W);
    expect(rateAt(s, O).instances).toEqual([]);
  });

  it("two touching Arms, or an Arm beside an oscillator, don't resonate", () => {
    // Roadie Lv 2 (1.5 h): 2 Arms and the Guard Plate.
    const s = board({ roadie: 1.5 });
    place(s, "noise", O);
    place(s, "blade", E);
    place(s, "guardPlate", NE);
    place(s, "sine", { q: 0, r: 1 });
    expect(rateAt(s, O).instances).toEqual([]);
  });

  it("a Guard Plate is an Arm, and a Reverb isn't a modulator", () => {
    const s = board({ roadie: 1.5 });
    place(s, "noise", O);
    place(s, "guardPlate", E);
    place(s, "reverb", NE);
    expect(rateAt(s, O).instances).toEqual([]);
    place(s, "flywheel", { q: 0, r: 1 });
    expect(partnersOf(rateAt(s, O))).toEqual(["flywheel@0,1 guardPlate@1,0"]);
  });

  it("the Striker and the Pulse are Arms: each partners a modulator by category", () => {
    // Roadie Lv 4 (5 h): the Striker and the Pulse have arrived.
    for (const arm of ["striker", "pulse"] as const) {
      const s = board({ roadie: 5 });
      place(s, "noise", O);
      place(s, arm, E);
      place(s, "flywheel", NE);
      const noise = rateAt(s, O);
      expect(partnersOf(noise)).toEqual([`flywheel@1,-1 ${arm}@1,0`]);
      expect(noise.resonance.toNumber()).toBe(4);
    }
  });
});

import { describe, expect, it } from "vitest";
import { fresh, ownCells } from "./fixtures";
import { autoBuy, costOf } from "./console";
import { computeBoardRates } from "./rates";
import { add, D, div, mul } from "./num";
import { SCHIST_CELL } from "./map";
import type { Cell } from "./hex";
import type { GameState, ModuleType } from "./types";

// The stacking cap (chunk 07; mechanics-sketch.md, Rates): auto-buy
// raises every channel and bus about one level each time ν grows by one
// cost step, so no oscillator may gain more ν per level of every fader
// than a level costs, or ν outgrows the costs and runs away. The worst
// layout puts every lift on one oscillator: a Guard Plate shielding it, a
// Filter relieving it, a Reverb's field, and a modulator in that field
// patched into it.

const HOUR = 3600;
const O = { q: 0, r: 0 };
const E = { q: 1, r: 0 };
const NE = { q: 1, r: -1 };
const SE = { q: 0, r: 1 };
const SHALE = { q: -1, r: 1 };

const same = (a: Cell, b: Cell) => a.q === b.q && a.r === b.r;

// Every class open far enough for the Guard Plate (Roadie Lv 2), the
// Filter (Mixer Lv 4) and the Reverb, with both Tapers at their cap: the
// cheapest cost growth a player can reach (1.30).
function stacked(): GameState {
  const s = fresh();
  ownCells(s, [SHALE, SCHIST_CELL, { q: 0, r: -1 }]);
  s.game.openClasses.push("roadie", "mixer");
  s.records.classCredit.roadie = 1.5 * HOUR;
  s.records.classCredit.mixer = 5 * HOUR;
  s.game.console.master = { channelTaper: 10, busTaper: 10 };
  s.game.console.shown = { console: true, buses: true };
  // The Sine at the centre borders the two Basalts (−1,0) and Flint's
  // ring; the Guard Plate on (0,1) borders ring-2 walls, so it shields it;
  // the Filter on Shale faces N onto the `Pressure ×2` Basalt it borders;
  // the Reverb on (1,−1) fields the Sine and the Flywheel on (1,0), whose
  // Patch runs into the Sine.
  s.game.board.placements = [
    { cell: O, module: "sine" },
    { cell: SE, module: "guardPlate" },
    { cell: SHALE, module: "filter", facing: 5 },
    { cell: NE, module: "reverb" },
    { cell: E, module: "flywheel", facing: 0 },
  ];
  s.game.board.cables = [{ type: "patch", source: E, target: O }];
  return s;
}

function recompute(s: GameState): void {
  s.game.rates = computeBoardRates(s.game.board, s.records.classCredit.producer ?? 0, s.game.console);
}

const sine = (s: GameState) => s.game.rates.oscillators.find((o) => same(o.cell, O))!;

// Every ν fader the layout rides at `level`.
function atLevel(s: GameState, level: number): void {
  const types: ModuleType[] = ["sine", "guardPlate", "filter", "reverb", "flywheel"];
  for (const t of types) s.game.console.channels[t] = level;
  s.game.console.buses = { oscillator: level, modulator: level, effect: level, arm: level };
  recompute(s);
}

describe("the stacking cap", () => {
  it("an oscillator shielded, relieved and in a field takes its strongest lift alone, never a product", () => {
    const s = stacked();
    s.game.console.channels = { guardPlate: 2, filter: 1, reverb: 3 };
    recompute(s);
    // Shielding ×1.21, relief ×1.1, the field 1 + 0.2 × 1.331 = ×1.2662.
    expect(sine(s).lift.toNumber()).toBeCloseTo(1.2662, 12);
    expect(sine(s).liftFrom).toBe("reverb");
    expect(sine(s).liftsOffered).toBe(3);
    s.game.console.channels.guardPlate = 3;
    recompute(s);
    expect(sine(s).lift.toNumber()).toBeCloseTo(1.331, 12);
    expect(sine(s).liftFrom).toBe("guardPlate");
  });

  it("the worst-stacked oscillator gains less ν per level of every fader than a level costs", () => {
    const s = stacked();
    // A level's cost growth at the Tapers' cap, read from the console.
    const fader = { kind: "channel", type: "sine" } as const;
    atLevel(s, 40);
    const cost40 = costOf(s, fader).toNumber();
    s.game.console.channels.sine = 41;
    const costGrowth = costOf(s, fader).toNumber() / cost40;
    expect(costGrowth).toBeCloseTo(1.3, 9);
    atLevel(s, 60);
    const before = sine(s).rate;
    atLevel(s, 61);
    const perStep = div(sine(s).rate, before).toNumber();
    expect(perStep).toBeGreaterThan(1);
    expect(perStep).toBeLessThan(costGrowth);
  });

  it("under auto-buy, an hour's ν buys fewer levels each visit, never more", () => {
    const s = stacked();
    atLevel(s, 0);
    s.game.nous = D(0);
    // An hour of ν between upgrade-mode visits, each spent by auto-buy:
    // the levels each visit buys, over 120 visits. With ν outgrowing the
    // costs they would climb visit on visit (before the cap the Sine's
    // channel passed level 80 within 10 visits); under it they fall.
    const bought: number[] = [];
    // A runaway stops the run early, at level 250.
    for (let visit = 0; visit < 120 && s.game.console.channels.sine! < 250; visit++) {
      s.game.nous = add(s.game.nous, mul(s.game.rates.total, HOUR));
      const levels = autoBuy(s);
      if (levels > 0) recompute(s);
      bought.push(levels);
    }
    const sum = (from: number, to: number) => bought.slice(from, to).reduce((a, b) => a + b, 0);
    expect(bought).toHaveLength(120);
    expect(sum(100, 120)).toBeGreaterThan(0);
    expect(sum(100, 120)).toBeLessThan(sum(20, 40));
    expect(s.game.console.channels.sine).toBeLessThan(250);
  });
});

// The worst Record stack (spec chunk 08, issue #103): a Supersaw closed
// through a Sync, beside a Chorus, fed by a Sequencer and a Clock, in a
// Reverb's field. Every Record type rides geometry, the charge log or the
// one strongest lift, so it still grows slower per level than a level
// costs.
describe("the stacking cap with the worst Record stack", () => {
  const SUPERSAW = { q: -2, r: 2 };
  const LINE: Cell[] = [O, NE, { q: 2, r: -2 }];

  // Ring 4 owned on the Record arc, every class open far enough for each
  // type, both Tapers at their cap. The Sync from (−2,2) to O leaves it NE,
  // so the line O, (1,−1), (2,−2) closes it. The Sequencer on (−2,3)
  // faces NW through it; the Clock on (−1,3) charges both Sync ends; the
  // Reverb on (−1,2) fields the Supersaw, the Sequencer and the Clock;
  // the Chorus on (−3,2) borders it.
  function record(): GameState {
    const s = fresh();
    const cells: Cell[] = [];
    for (let q = -4; q <= 4; q++) for (let r = -4; r <= 4; r++) if (Math.abs(q + r) <= 4) cells.push({ q, r });
    ownCells(s, cells);
    s.game.board.arc = "record";
    s.game.openClasses.push("roadie", "mixer");
    s.game.console.master = { channelTaper: 10, busTaper: 10 };
    s.game.console.shown = { console: true, buses: true };
    s.game.board.placements = [
      { cell: SUPERSAW, module: "supersaw" },
      { cell: LINE[0]!, module: "sine" },
      { cell: LINE[1]!, module: "triangle" },
      { cell: LINE[2]!, module: "saw" },
      { cell: { q: -3, r: 2 }, module: "chorus" },
      { cell: { q: -2, r: 3 }, module: "sequencer", facing: 5 },
      { cell: { q: -1, r: 3 }, module: "clock" },
      { cell: { q: -1, r: 2 }, module: "reverb" },
    ];
    s.game.board.cables = [{ type: "sync", source: SUPERSAW, target: O }];
    return s;
  }

  const supersaw = (s: GameState) => s.game.rates.oscillators.find((o) => same(o.cell, SUPERSAW))!;

  function atRecordLevel(s: GameState, level: number): void {
    const types: ModuleType[] = ["supersaw", "sine", "triangle", "saw", "chorus", "sequencer", "clock", "reverb"];
    for (const t of types) s.game.console.channels[t] = level;
    s.game.console.buses = { oscillator: level, modulator: level, effect: level, arm: level };
    recompute(s);
  }

  it("closes through the Sync, takes the Sequencer's and the Clock's charge, and one lift", () => {
    const s = record();
    recompute(s);
    expect(supersaw(s).instances).toHaveLength(1);
    expect(supersaw(s).chargeReceived.toNumber()).toBeCloseTo(4 * 1.2 + 10 * 1.2, 9);
    expect(supersaw(s).liftFrom).toBe("reverb");
    expect(supersaw(s).liftsOffered).toBe(1);
  });

  it("gains less ν per level of every fader than a level costs", () => {
    const s = record();
    const fader = { kind: "channel", type: "supersaw" } as const;
    atRecordLevel(s, 40);
    const cost40 = costOf(s, fader).toNumber();
    s.game.console.channels.supersaw = 41;
    const costGrowth = costOf(s, fader).toNumber() / cost40;
    expect(costGrowth).toBeCloseTo(1.3, 9);
    atRecordLevel(s, 60);
    const before = supersaw(s).rate;
    atRecordLevel(s, 61);
    const perStep = div(supersaw(s).rate, before).toNumber();
    expect(perStep).toBeGreaterThan(1);
    expect(perStep).toBeLessThan(costGrowth);
  });
});

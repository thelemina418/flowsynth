import { describe, expect, it } from "vitest";
import { advanceIn, applyIn, begin, fresh, giveOscillators, ownCells } from "./fixtures";
import { grantsOf } from "./levels";
import { channelFaders } from "./console";
import { div } from "./num";
import { computeBoardRates } from "./rates";
import type { Cell } from "./hex";
import type { GameState, ModuleType, OscillatorRate } from "./types";

// The breather oscillators beyond the Release (spec chunk 08, issue #94):
// the Drone and the Pad, each with a resonance pattern that counts only in
// breathers. Its partners are breather oscillators (Release, Drone, Pad).

// The board around (0,0), every cell owned, so each layout puts the same
// module on the same cell and only its partners change.
const AROUND: Cell[] = [
  { q: 0, r: 0 },
  { q: 1, r: -1 },
  { q: 1, r: 0 },
  { q: 0, r: 1 },
  { q: -1, r: 1 },
  { q: -1, r: 0 },
  { q: 0, r: -1 },
];
const CENTRE = AROUND[0]!;
// The six neighbours of (0,0), by DIRECTIONS index.
const SIDE = AROUND.slice(1);

function layout(centre: ModuleType, sides: Partial<Record<number, ModuleType>>): GameState {
  const s = fresh();
  giveOscillators(s, { arrive: ["drone", "pad"], allowance: 7 });
  ownCells(s, AROUND);
  const placed = applyIn(s, { type: "placeModule", module: centre, cell: CENTRE });
  if (!placed.ok) throw new Error(placed.reason);
  for (const [index, module] of Object.entries(sides)) {
    const result = applyIn(s, { type: "placeModule", module: module!, cell: SIDE[Number(index)]! });
    if (!result.ok) throw new Error(result.reason);
  }
  return s;
}

const at = (s: GameState, cell: Cell): OscillatorRate => s.game.rates.oscillators.find((o) => o.cell.q === cell.q && o.cell.r === cell.r)!;

describe("arrival", () => {
  it("the Drone arrives with Engineer Lv 8's grant and the Pad with Lv 9's", () => {
    const s = fresh();
    giveOscillators(s, { arrive: ["drone"] });
    expect(grantsOf(s).arrived).toContain("drone");
    expect(grantsOf(s).arrived).not.toContain("pad");
    giveOscillators(s, { arrive: ["pad"] });
    expect(grantsOf(s).arrived).toContain("pad");
  });
});

describe("the Drone", () => {
  it("between two Releases reads ×1 in flow and ×(1 + 5) in breathers", () => {
    const between = layout("drone", { 0: "release", 3: "release" });
    const drone = at(between, CENTRE);
    expect(drone.instances).toHaveLength(1);
    expect(drone.resonance.toNumber()).toBe(1);
    expect(drone.breatherResonance.toNumber()).toBe(6);
  });

  it("breatherTotal counts its resonance and total doesn't", () => {
    // The same two Releases on touching sides: no opposite pair.
    const between = layout("drone", { 0: "release", 3: "release" });
    const beside = layout("drone", { 0: "release", 1: "release" });
    expect(at(between, CENTRE).rate.eq(at(beside, CENTRE).rate)).toBe(true);
    expect(div(at(between, CENTRE).breatherRate, at(beside, CENTRE).breatherRate).toNumber()).toBeCloseTo(6, 12);
    // A Release makes nothing in flow wherever it sits.
    expect(between.game.rates.total.eq(beside.game.rates.total)).toBe(true);
    expect(between.game.rates.breatherTotal.gt(beside.game.rates.breatherTotal)).toBe(true);
  });

  it("makes 1 ν/s in flow and 4 in breathers before its factors", () => {
    const s = layout("drone", {});
    const drone = at(s, CENTRE);
    expect(div(drone.breatherRate, drone.rate).toNumber()).toBeCloseTo(4, 12);
  });

  it("sees a Drone or a Pad as a breather partner, and a Sine as none", () => {
    expect(at(layout("drone", { 0: "drone", 3: "pad" }), CENTRE).breatherResonance.toNumber()).toBe(6);
    expect(at(layout("drone", { 0: "release", 3: "sine" }), CENTRE).breatherResonance.toNumber()).toBe(1);
  });
});

describe("beside a Chorus (issue #98)", () => {
  it("a Drone counts the Chorus's cell as a Drone, a breather oscillator", () => {
    const s = fresh();
    s.records.classCredit.engineer = 23 * 3600;
    s.records.classCredit.mixer = 23 * 3600;
    s.game.openClasses.push("mixer");
    ownCells(s, AROUND);
    for (const [module, cell] of [["drone", CENTRE], ["release", SIDE[0]!], ["chorus", SIDE[3]!]] as const) {
      const placed = applyIn(s, { type: "placeModule", module, cell });
      if (!placed.ok) throw new Error(placed.reason);
    }
    expect(at(s, CENTRE).resonance.toNumber()).toBe(1);
    expect(at(s, CENTRE).breatherResonance.toNumber()).toBe(6);
  });
});

describe("the Pad", () => {
  it("resonates only with 3 or more breather-oscillator sides, and only in breathers", () => {
    const two = layout("pad", { 0: "release", 2: "release", 4: "sine", 5: "sine" });
    expect(at(two, CENTRE).breatherResonance.toNumber()).toBe(1);
    const three = layout("pad", { 0: "release", 2: "release", 4: "drone", 5: "sine" });
    const pad = at(three, CENTRE);
    expect(pad.instances).toHaveLength(1);
    expect(pad.resonance.toNumber()).toBe(1);
    expect(pad.breatherResonance.toNumber()).toBe(7);
    expect(pad.rate.toNumber()).toBe(0);
    // Five sides is still one instance: a threshold.
    const five = layout("pad", { 0: "release", 1: "release", 2: "release", 3: "drone", 4: "drone" });
    expect(at(five, CENTRE).breatherResonance.toNumber()).toBe(7);
  });
});

describe("a breather oscillator's fader", () => {
  it("raises its breather ν only", () => {
    const s = layout("drone", { 0: "release", 3: "release" });
    expect(channelFaders(s).some((f) => f.kind === "channel" && f.type === "drone")).toBe(true);
    const before = at(s, CENTRE);
    s.game.console.channels.drone = 5;
    s.game.rates = computeBoardRates(s.game.board, s.records.classCredit.producer ?? 0, s.game.console);
    const after = at(s, CENTRE);
    expect(after.rate.eq(before.rate)).toBe(true);
    expect(after.breatherRate.gt(before.breatherRate)).toBe(true);
  });
});

describe("the breather result", () => {
  it("pays out the breather resonance", () => {
    const s = layout("drone", { 0: "release", 3: "release" });
    begin(s, 1500, 0);
    advanceIn(s, 1500, "flow");
    applyIn(s, { type: "endSession", now: 1_000 });
    applyIn(s, { type: "dismissSummary" });
    const nous = s.game.nous;
    const total = s.game.rates.breatherTotal;
    applyIn(s, { type: "takeBreather", now: 0 });
    advanceIn(s, 300, "breather");
    const paid = s.game.breather.result!.nous;
    expect(paid.toNumber()).toBeCloseTo(total.mul(300).toNumber(), 6);
    expect(s.game.nous.sub(nous).toNumber()).toBeCloseTo(paid.toNumber(), 6);
    // The Drone's share is its resonating breather rate, ×2.
    const drone = at(s, CENTRE);
    expect(drone.breatherResonance.toNumber()).toBe(6);
  });
});

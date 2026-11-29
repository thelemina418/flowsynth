import { describe, expect, it } from "vitest";
import type { Action } from "./apply";
import { applyIn, fresh, ownCells } from "./fixtures";
import { cellsWithin, type Cell } from "./hex";
import { grantsOf } from "./levels";
import { channelFaders } from "./console";
import { entriesOf, revealEntries } from "./encyclopedia";
import { deserialize, serialize } from "./save";
import type { GameState, HabitClass, ModuleType, OscillatorRate } from "./types";

// The Supersaw (spec chunk 08, issue #95), through the GameState seam: it
// resonates at the end of a straight line of 4 oscillators, itself
// included, and a Sync from it may stand in for the line's first step.

const HOUR = 3600;
const c = (q: number, r: number): Cell => ({ q, r });
const O = c(0, 0);
// The line running NE from O: (1,−1), (2,−2), and on the Record arc (3,−3).
const NE1 = c(1, -1);
const NE2 = c(2, -2);
const NE3 = c(3, -3);

const key = (h: Cell) => `${h.q},${h.r}`;

function must(s: GameState, action: Action): void {
  const done = applyIn(s, action);
  if (!done.ok) throw new Error(`fixture ${action.type} failed: ${done.reason}`);
}

function place(s: GameState, module: ModuleType, cell: Cell): void {
  must(s, { type: "placeModule", module, cell });
}

function rateAt(s: GameState, cell: Cell): OscillatorRate {
  const rate = s.game.rates.oscillators.find((o) => o.cell.q === cell.q && o.cell.r === cell.r);
  if (!rate) throw new Error(`no oscillator rate at ${key(cell)}`);
  return rate;
}

const partnersOf = (rate: OscillatorRate) => rate.instances.map((i) => i.partners.map((p) => key(p.cell)).sort().join(" "));

// Cells out to ring 3 owned (Demo's arc reaches it), every class open: Engineer Lv 10 (38 h, the
// Supersaw) and Producer Lv 8 (23 h, the Sync).
function board(hours: Partial<Record<HabitClass, number>> = {}): GameState {
  const s = fresh();
  for (const [habitClass, h] of Object.entries({ engineer: 38, producer: 23, ...hours })) s.records.classCredit[habitClass as HabitClass] = h * HOUR;
  ownCells(s, cellsWithin(3));
  s.game.openClasses.push("roadie", "mixer");
  s.game.board.arc = "demo";
  for (const p of [...s.game.board.placements]) must(s, { type: "removeModule", cell: p.cell });
  return s;
}

describe("the Supersaw arrives alongside Engineer Lv 10's Oscillator", () => {
  it("arrives at 38 h, moving no grant", () => {
    const credited = (h: number) => {
      const s = fresh();
      s.records.classCredit.engineer = h * HOUR;
      return grantsOf(s);
    };
    const hours = [37.99, 38];
    expect(hours.map((h) => credited(h).arrived.includes("supersaw"))).toEqual([false, true]);
    // Lv 10's own grant is still +1 Oscillator.
    expect(credited(38).allowance.oscillator).toBe(credited(37.99).allowance.oscillator + 1);
    expect(credited(38).allowance.modulator).toBe(credited(37.99).allowance.modulator);
  });

  it("is refused before it arrives", () => {
    const s = board({ engineer: 37.99 });
    expect(applyIn(s, { type: "placeModule", module: "supersaw", cell: O }).ok).toBe(false);
  });

  it("has an Encyclopedia entry with one effect line, its Sync clause folded into the pattern", () => {
    const s = board();
    revealEntries(s);
    expect(entriesOf(s).find((e) => e.id === "supersaw")!.lines).toEqual([
      "Base · 8 ν/s",
      "Pattern · oscillators on the next three cells in one direction · a Sync from it may stand in for the first step",
      "R · 4",
      "Engineer Lv 10",
    ]);
  });

  it("brings its channel fader", () => {
    const types = channelFaders(board()).map((f) => (f.kind === "channel" ? f.type : null));
    expect(types).toContain("supersaw");
  });
});

describe("the Supersaw ends a straight line of 4 oscillators", () => {
  it("resonates at the line's end: ×5, 40 ν/s", () => {
    const s = board();
    place(s, "supersaw", O);
    place(s, "sine", NE1);
    place(s, "triangle", NE2);
    place(s, "release", NE3);
    expect(partnersOf(rateAt(s, O))).toEqual([`${key(NE1)} ${key(NE2)} ${key(NE3)}`]);
    expect(rateAt(s, O).rate.toNumber()).toBeCloseTo(40, 9);
  });

  it("doesn't resonate with a line of 3", () => {
    const s = board();
    place(s, "supersaw", O);
    place(s, "sine", NE1);
    place(s, "triangle", NE2);
    expect(rateAt(s, O).instances).toEqual([]);
    expect(rateAt(s, O).rate.toNumber()).toBeCloseTo(8, 9);
  });

  it("doesn't resonate when the line bends", () => {
    const s = board();
    place(s, "supersaw", O);
    place(s, "sine", NE1);
    place(s, "triangle", NE2);
    place(s, "release", c(3, -2));
    expect(rateAt(s, O).instances).toEqual([]);
  });

  it("doesn't resonate in the line's middle", () => {
    const s = board();
    place(s, "sine", c(-1, 1));
    place(s, "supersaw", O);
    place(s, "triangle", NE1);
    place(s, "release", NE2);
    expect(rateAt(s, O).instances).toEqual([]);
  });
});

describe("a Sync stands in for the line's first step", () => {
  // The Supersaw at (−2,2), two cells SW of O: a Sync to O lands the
  // first step on O, and the line runs on NE from O on the real board.
  const FROM = c(-2, 2);

  function synced(): GameState {
    const s = board();
    place(s, "supersaw", FROM);
    place(s, "sine", O);
    place(s, "triangle", NE1);
    place(s, "release", NE2);
    return s;
  }

  it("closes the line through the cord", () => {
    const s = synced();
    expect(rateAt(s, FROM).instances).toEqual([]);
    must(s, { type: "patchCable", cable: "sync", source: FROM, target: O });
    expect(partnersOf(rateAt(s, FROM))).toEqual([`${key(O)} ${key(NE1)} ${key(NE2)}`]);
    // Every partner past the cord names it.
    expect(rateAt(s, FROM).instances[0]!.partners.map((p) => p.via)).toEqual([FROM, FROM, FROM]);
    expect(rateAt(s, FROM).rate.toNumber()).toBeCloseTo(40, 9);
  });

  it("round-trips through the save", () => {
    const s = synced();
    must(s, { type: "patchCable", cable: "sync", source: FROM, target: O });
    const loaded = deserialize(serialize(s, 1_000)).state!;
    expect(partnersOf(rateAt(loaded, FROM))).toEqual(partnersOf(rateAt(s, FROM)));
  });
});

describe("the Supersaw's Encyclopedia entry", () => {
  it("is revealed when it arrives", () => {
    const s = fresh();
    s.records.classCredit.engineer = 37.99 * HOUR;
    revealEntries(s);
    expect(entriesOf(s).some((e) => e.id === "supersaw")).toBe(false);
    s.records.classCredit.engineer = 38 * HOUR;
    revealEntries(s);
    expect(entriesOf(s).some((e) => e.id === "supersaw")).toBe(true);
  });
});

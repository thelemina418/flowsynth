import { describe, expect, it } from "vitest";
import type { Action } from "./apply";
import { channelFaders } from "./console";
import { entriesOf, revealEntries } from "./encyclopedia";
import { applyIn, fresh, ownCells } from "./fixtures";
import { cellsWithin, type Cell } from "./hex";
import { grantsOf } from "./levels";
import { deserialize, serialize } from "./save";
import type { GameState, HabitClass, ModulatorRate, ModuleType, OscillatorRate } from "./types";

// Unison and the Clock (spec chunk 08, issue #103), through the GameState
// seam: the two capstones that read Syncs, arriving with the Corundum
// burst. Unison resonates once per distinct oscillator type among its
// neighbours and its Sync partner; the Clock delivers its full output to
// every oscillator that is either end of a Sync anywhere on the board.

const HOUR = 3600;
const c = (q: number, r: number): Cell => ({ q, r });
const O = c(0, 0);
const NE = c(1, -1);
const E = c(1, 0);
const SE = c(0, 1);
const SW = c(-1, 1);
const W = c(-1, 0);
const NW = c(0, -1);
const CORUNDUM = c(4, 0);

const key = (h: Cell) => `${h.q},${h.r}`;
const same = (a: Cell, b: Cell) => a.q === b.q && a.r === b.r;

function must(s: GameState, action: Action): void {
  const done = applyIn(s, action);
  if (!done.ok) throw new Error(`fixture ${action.type} failed: ${done.reason}`);
}

function place(s: GameState, module: ModuleType, cell: Cell): void {
  must(s, { type: "placeModule", module, cell });
}

function sync(s: GameState, source: Cell, target: Cell): void {
  must(s, { type: "patchCable", cable: "sync", source, target });
}

function rateAt(s: GameState, cell: Cell): OscillatorRate {
  const rate = s.game.rates.oscillators.find((o) => same(o.cell, cell));
  if (!rate) throw new Error(`no oscillator rate at ${key(cell)}`);
  return rate;
}

function clockAt(s: GameState, cell: Cell): ModulatorRate {
  const rate = s.game.rates.modulators.find((m) => same(m.cell, cell));
  if (!rate) throw new Error(`no modulator rate at ${key(cell)}`);
  return rate;
}

// The type each instance resonates with, sorted.
const typesOf = (rate: OscillatorRate) => rate.instances.map((i) => [...new Set(i.partners.map((p) => p.module))].join(" ")).sort();

// Cells out to ring 3 owned and the Demo arc, every class open, Engineer
// and Producer well up their ladders (Sync allowance 2), an empty board,
// and the first Corundum open (the burst).
function board(hours: Partial<Record<HabitClass, number>> = {}, burst = true): GameState {
  const s = fresh();
  for (const [habitClass, h] of Object.entries({ engineer: 60, producer: 60, mixer: 60, ...hours })) s.records.classCredit[habitClass as HabitClass] = h * HOUR;
  ownCells(s, cellsWithin(3));
  if (burst) ownCells(s, [CORUNDUM]);
  s.game.openClasses.push("roadie", "mixer");
  s.game.board.arc = "demo";
  for (const p of [...s.game.board.placements]) must(s, { type: "removeModule", cell: p.cell });
  return s;
}

describe("Unison and the Clock arrive with the burst", () => {
  it("arrive only with the first Corundum open", () => {
    const before = grantsOf(board({}, false));
    expect(before.arrived).not.toContain("unison");
    expect(before.arrived).not.toContain("clock");
    const after = grantsOf(board());
    expect(after.arrived.slice(-4)).toEqual(["unison", "clock", "looper", "ram"]);
  });

  it("are refused before it", () => {
    const s = board({}, false);
    expect(applyIn(s, { type: "placeModule", module: "unison", cell: O }).ok).toBe(false);
    expect(applyIn(s, { type: "placeModule", module: "clock", cell: O }).ok).toBe(false);
  });

  it("bring their channel faders", () => {
    const types = channelFaders(board()).map((f) => (f.kind === "channel" ? f.type : null));
    expect(types).toEqual(expect.arrayContaining(["unison", "clock"]));
  });

  it("reveal their Encyclopedia entries with the burst", () => {
    const s = board({}, false);
    revealEntries(s);
    expect(entriesOf(s).some((e) => e.id === "unison" || e.id === "clock")).toBe(false);
    ownCells(s, [CORUNDUM]);
    revealEntries(s);
    const ids = entriesOf(s).map((e) => e.id);
    expect(ids).toEqual(expect.arrayContaining(["unison", "clock"]));
    expect(entriesOf(s).find((e) => e.id === "unison")!.lines).toEqual([
      "Oscillator · base 20 ν/s",
      "Resonates once per distinct oscillator type beside it or joined to it by a Sync · ×3 for the first, half as much again for each next",
      "Arrives with the first Corundum",
    ]);
  });
});

describe("Unison resonates once per distinct oscillator type beside it", () => {
  it("alone: base 20", () => {
    const s = board();
    place(s, "unison", O);
    expect(rateAt(s, O).instances).toEqual([]);
    expect(rateAt(s, O).rate.toNumber()).toBeCloseTo(20, 9);
  });

  it("one type: ×3, however many of it", () => {
    const s = board();
    place(s, "unison", O);
    place(s, "sine", NE);
    place(s, "sine", SW);
    expect(typesOf(rateAt(s, O))).toEqual(["sine"]);
    expect(rateAt(s, O).rate.toNumber()).toBeCloseTo(60, 9);
  });

  it("three types: 1 + 2 + 1 + 0.5, 90 ν/s", () => {
    const s = board();
    place(s, "unison", O);
    place(s, "sine", NE);
    place(s, "sine", E);
    place(s, "triangle", SE);
    place(s, "release", W);
    expect(typesOf(rateAt(s, O))).toEqual(["release", "sine", "triangle"]);
    expect(rateAt(s, O).rate.toNumber()).toBeCloseTo(90, 9);
  });

  it("counts oscillators only", () => {
    const s = board();
    place(s, "unison", O);
    place(s, "flywheel", NE);
    place(s, "reverb", SW);
    expect(rateAt(s, O).instances).toEqual([]);
  });

  it("counts a Chorus beside it as one of its own type", () => {
    const s = board();
    place(s, "unison", O);
    place(s, "sine", NE);
    place(s, "chorus", SW);
    expect(typesOf(rateAt(s, O))).toEqual(["sine", "unison"]);
    // A real Unison beside it is that same type: no more.
    place(s, "unison", W);
    expect(typesOf(rateAt(s, O))).toEqual(["sine", "unison"]);
  });
});

describe("Unison counts its Sync partners", () => {
  // The Sync from O to (−2,2) leaves O to the SW, so its far end stands
  // in for the real neighbour SW of O.
  const FAR = c(-2, 2);

  it("adds the far end's type", () => {
    const s = board();
    place(s, "unison", O);
    place(s, "sine", NE);
    place(s, "saw", FAR);
    expect(typesOf(rateAt(s, O))).toEqual(["sine"]);
    sync(s, O, FAR);
    expect(typesOf(rateAt(s, O))).toEqual(["saw", "sine"]);
    const saw = rateAt(s, O).instances.find((i) => i.partners[0]!.module === "saw")!;
    expect(saw.partners).toEqual([{ cell: FAR, module: "saw", via: O }]);
    expect(rateAt(s, O).rate.toNumber()).toBeCloseTo(80, 9);
  });

  it("beside the real neighbour the cord leaves through, which still counts", () => {
    const s = board();
    place(s, "unison", O);
    place(s, "square", SW);
    place(s, "saw", FAR);
    sync(s, O, FAR);
    expect(typesOf(rateAt(s, O))).toEqual(["saw", "square"]);
  });

  it("counts a Sync that ends on it, as well as one from it", () => {
    const s = board();
    place(s, "unison", O);
    place(s, "saw", FAR);
    place(s, "triangle", NE);
    place(s, "square", c(2, -2));
    sync(s, FAR, O);
    expect(typesOf(rateAt(s, O))).toEqual(["saw", "triangle"]);
    const saw = rateAt(s, O).instances.find((i) => i.partners[0]!.module === "saw")!;
    expect(saw.partners).toEqual([{ cell: FAR, module: "saw", via: FAR }]);
    sync(s, O, c(2, -2));
    expect(typesOf(rateAt(s, O))).toEqual(["saw", "square", "triangle"]);
  });

  it("a partner of the same type adds nothing", () => {
    const s = board();
    place(s, "unison", O);
    place(s, "sine", NE);
    place(s, "sine", FAR);
    sync(s, O, FAR);
    expect(typesOf(rateAt(s, O))).toEqual(["sine"]);
  });

  it("round-trips through the save", () => {
    const s = board();
    place(s, "unison", O);
    place(s, "sine", NE);
    place(s, "saw", FAR);
    sync(s, O, FAR);
    const loaded = deserialize(serialize(s, 1_000)).state!;
    expect(typesOf(rateAt(loaded, O))).toEqual(["saw", "sine"]);
  });
});

describe("the Clock reaches every Sync end on the board", () => {
  it("with no Sync, delivers nowhere", () => {
    const s = board();
    place(s, "clock", O);
    place(s, "sine", NE);
    expect(clockAt(s, O).output.toNumber()).toBeCloseTo(10, 9);
    expect(clockAt(s, O).deliveries).toEqual([]);
    expect(rateAt(s, NE).chargeReceived.toNumber()).toBe(0);
  });

  it("delivers its full output to both ends of every Sync, and nothing else", () => {
    const s = board();
    place(s, "clock", O);
    // Two Syncs far from the Clock, and an oscillator beside it.
    place(s, "sine", NE);
    place(s, "triangle", c(-3, 0));
    place(s, "saw", c(-3, 2));
    place(s, "square", c(3, -3));
    place(s, "release", c(3, -1));
    sync(s, c(-3, 0), c(-3, 2));
    sync(s, c(3, -3), c(3, -1));
    const cells = clockAt(s, O).deliveries.map((d) => key(d.cell)).sort();
    expect(cells).toEqual(["-3,0", "-3,2", "3,-1", "3,-3"]);
    for (const end of [c(-3, 0), c(-3, 2), c(3, -3), c(3, -1)]) expect(rateAt(s, end).chargeReceived.toNumber()).toBeCloseTo(10, 9);
    expect(rateAt(s, NE).chargeReceived.toNumber()).toBe(0);
  });

  it("feeds an oscillator that ends two Syncs once", () => {
    const s = board();
    place(s, "clock", O);
    place(s, "triangle", c(-3, 0));
    place(s, "saw", c(-3, 2));
    place(s, "square", c(-1, 2));
    sync(s, c(-3, 0), c(-3, 2));
    sync(s, c(-1, 2), c(-3, 2));
    expect(clockAt(s, O).deliveries.map((d) => key(d.cell)).sort()).toEqual(["-1,2", "-3,0", "-3,2"]);
    expect(rateAt(s, c(-3, 2)).chargeReceived.toNumber()).toBeCloseTo(10, 9);
  });

  it("skips a Sync end that holds no oscillator", () => {
    const s = board();
    place(s, "clock", O);
    place(s, "triangle", c(-3, 0));
    place(s, "saw", c(-3, 2));
    sync(s, c(-3, 0), c(-3, 2));
    must(s, { type: "removeModule", cell: c(-3, 2) });
    expect(clockAt(s, O).deliveries.map((d) => key(d.cell))).toEqual(["-3,0"]);
  });

  it("patched, delivers down its cable instead", () => {
    const s = board();
    place(s, "clock", O);
    place(s, "sine", NE);
    place(s, "triangle", c(-3, 0));
    place(s, "saw", c(-3, 2));
    sync(s, c(-3, 0), c(-3, 2));
    must(s, { type: "patchCable", cable: "patch", source: O, target: NE });
    expect(clockAt(s, O).deliveries.map((d) => key(d.cell))).toEqual([key(NE)]);
    expect(rateAt(s, c(-3, 0)).chargeReceived.toNumber()).toBe(0);
  });

  it("ignores its neighbours", () => {
    const s = board();
    place(s, "clock", O);
    for (const cell of [NE, E, SE, SW, W, NW]) place(s, "sine", cell);
    expect(clockAt(s, O).deliveries).toEqual([]);
  });
});

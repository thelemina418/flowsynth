import { describe, expect, it } from "vitest";
import { advanceIn, applyIn, begin, fresh, giveHabit, ownCells, woundWall } from "./fixtures";
import { neighbours, type Cell } from "./hex";
import { SCHIST_CELL } from "./map";
import { D } from "./num";
import { cloneState } from "./state";
import type { Action } from "./apply";
import type { GameState, ModuleType } from "./types";

// Chunk 07's guardrails (spec 07, Guardrails; Testing Decisions), through
// the GameState seam: nothing produces in upgrade mode, the whole Demo kit
// on the board included; and no module buys cells, so no action of this
// chunk adds an open cell, only a conquest does.

const HOUR = 3600;
const O: Cell = { q: 0, r: 0 };
const NE: Cell = { q: 1, r: -1 };
const E: Cell = { q: 1, r: 0 };
const SE: Cell = { q: 0, r: 1 };
const SW: Cell = { q: -1, r: 1 };
const W: Cell = { q: -1, r: 0 };
const N: Cell = { q: 0, r: -1 };
// Ring-2 walls beside ring 1 (not (2,−2), which borders the `No cables`
// Gneiss, issue #84).
const NE_WALL: Cell = { q: 2, r: 0 };

function must(s: GameState, action: Action): void {
  const done = applyIn(s, action);
  if (!done.ok) throw new Error(`fixture ${action.type} failed: ${done.reason}`);
}

function place(s: GameState, module: ModuleType, cell: Cell, facing = 0): void {
  must(s, { type: "placeModule", module, cell });
  for (let i = 0; i < facing; i++) must(s, { type: "rotateModule", cell, turn: "clockwise" });
}

// Demo begun, every class open and far up its ladder (every Demo type and
// cable type arrived), ring 1 and the marked Schist owned, and the board
// empty.
function demoKit(): GameState {
  const s = fresh();
  ownCells(s, [...neighbours(O), SCHIST_CELL]);
  s.game.openClasses = ["engineer", "producer", "mixer", "roadie"];
  s.game.board.arc = "demo";
  s.game.prestiges = 1;
  for (const habitClass of ["engineer", "producer", "mixer", "roadie"] as const) s.records.classCredit[habitClass] = 12 * HOUR;
  return s;
}

// Every Demo kind on one board: a Mult and an Inverter, the Striker, Maul
// and Pulse, a Reverb, a Delay and a Filter, with walls worn so a tick
// would move them, and ν in hand.
function fullKit(): GameState {
  const s = demoKit();
  place(s, "flywheel", O);
  place(s, "flywheel", NE);
  place(s, "striker", E, 1);
  place(s, "maul", SE, 2);
  place(s, "pulse", SW);
  place(s, "reverb", W);
  place(s, "filter", N, 5);
  place(s, "delay", SCHIST_CELL, 1);
  must(s, { type: "patchCable", cable: "mult", source: O, target: E, second: SE });
  must(s, { type: "patchCable", cable: "inverter", source: NE, target: NE_WALL });
  woundWall(s, NE_WALL, 100);
  s.game.nous = D(12345);
  s.game.eraNous = D(12345);
  return s;
}

describe("nothing produces in upgrade mode, the Demo kit on the board", () => {
  it("advance in upgrade mode changes nothing with Effects, a Mult, an Inverter and the new Arms placed", () => {
    const s = fullKit();
    // The kit is live: the Inverter's wall and the Arms' walls take damage.
    expect(s.game.rates.walls.length).toBeGreaterThan(1);
    expect(s.game.rates.effects.map((e) => e.role).sort()).toEqual(["echo", "field", "filter"]);
    const before = cloneState(s);
    advanceIn(s, 10_000, "upgrade");
    expect(s).toEqual(before);
  });
});

describe("no action of this chunk adds an open cell", () => {
  it("placing, turning, patching, re-aiming, unplugging, Auto, faders and prestige leave the owned cells; a conquest adds one", () => {
    const s = fullKit();
    const owned = cloneState(s).game.board.open;
    const actions: Action[] = [
      { type: "rotateModule", cell: N, turn: "clockwise" },
      { type: "repatchCable", source: O, target: SW, leg: 1 },
      { type: "unplugCable", source: NE },
      { type: "removeModule", cell: SCHIST_CELL },
      { type: "placeModule", module: "delay", cell: SCHIST_CELL },
      { type: "buyFader", fader: { kind: "channel", type: "reverb" } },
      { type: "setAutoBuy", on: true },
    ];
    for (const action of actions) {
      must(s, action);
      expect(s.game.board.open, action.type).toEqual(owned);
    }
    s.game.eraNous = D(1e6);
    must(s, { type: "prestige" });
    expect(s.game.board.open).toEqual(owned);
    // Only a conquest adds one: the Inverter's wall falls in flow.
    must(s, { type: "patchCable", cable: "inverter", source: NE, target: NE_WALL });
    woundWall(s, NE_WALL, 1);
    giveHabit(s);
    expect(begin(s).ok).toBe(true);
    advanceIn(s, 60, "flow");
    expect(s.game.board.open).toEqual([...owned, NE_WALL]);
  });
});

// Chunk 08's guardrails (spec 08, Testing Decisions; issue #104): the same
// two, with the whole Record kit on the board. Ring 4 is lit on the Record
// arc, a Corundum is owned (the burst: the four capstones arrive), and
// every class is far up its ladder.
const CORUNDUM: Cell = { q: 4, r: 0 };
const FACED_CORUNDUM: Cell = { q: 0, r: 4 };
const RAM_CORUNDUM: Cell = { q: -4, r: 4 };
// The ring-1 Shale is left standing, the conquest the second test makes.
const SHALE: Cell = { q: -1, r: 1 };

function recordKit(): GameState {
  const s = fresh();
  const cells: Cell[] = [];
  for (let q = -3; q <= 3; q++) for (let r = -3; r <= 3; r++) if (Math.abs(q + r) <= 3 && !(q === SHALE.q && r === SHALE.r)) cells.push({ q, r });
  ownCells(s, [...cells, CORUNDUM]);
  s.game.openClasses = ["engineer", "producer", "mixer", "roadie"];
  s.game.board.arc = "record";
  s.game.prestiges = 3;
  for (const habitClass of ["engineer", "producer", "mixer", "roadie"] as const) s.records.classCredit[habitClass] = 200 * HOUR;
  // A Supersaw closed through a Sync, beside a Chorus, fed by a Sequencer
  // and a Clock, in a Reverb's field (the stacking cap's worst stack).
  place(s, "supersaw", { q: -2, r: 2 });
  place(s, "sine", O);
  place(s, "triangle", NE);
  place(s, "saw", { q: 2, r: -2 });
  must(s, { type: "patchCable", cable: "sync", source: { q: -2, r: 2 }, target: O });
  place(s, "chorus", { q: -3, r: 2 });
  place(s, "sequencer", { q: -2, r: 3 }, 5);
  place(s, "clock", { q: -1, r: 3 });
  place(s, "reverb", { q: -1, r: 2 });
  // The breather oscillators, the other capstones and the Lance.
  place(s, "release", { q: 3, r: -1 });
  place(s, "drone", { q: 3, r: 0 });
  place(s, "pad", { q: 2, r: 1 });
  place(s, "unison", SE);
  place(s, "flywheel", { q: 1, r: 2 });
  place(s, "lance", { q: 0, r: 3 }, 2);
  place(s, "flywheel", { q: -3, r: 3 });
  must(s, { type: "removeModule", cell: { q: -3, r: 3 } });
  place(s, "ram", { q: -3, r: 3 }, 3);
  place(s, "looper", { q: 1, r: 1 });
  must(s, { type: "patchCable", cable: "patch", source: { q: 1, r: 2 }, target: { q: 0, r: 3 } });
  place(s, "flywheel", { q: -2, r: 1 });
  must(s, { type: "patchCable", cable: "patch", source: { q: -2, r: 1 }, target: { q: -3, r: 3 } });
  woundWall(s, FACED_CORUNDUM, 1e9);
  woundWall(s, RAM_CORUNDUM, 1e9);
  s.game.nous = D(1e12);
  s.game.eraNous = D(1e12);
  return s;
}

describe("nothing produces in upgrade mode, the Record kit on the board", () => {
  it("advance in upgrade mode changes nothing with a Sync, the breather and third-tier types and the capstones placed", () => {
    const s = recordKit();
    const types = new Set(s.game.board.placements.map((p) => p.module));
    for (const t of ["supersaw", "sequencer", "lance", "chorus", "drone", "pad", "unison", "clock", "ram", "looper"] as const) expect(types.has(t), t).toBe(true);
    // The kit is live: the Sync closes the Supersaw, the Lance and the Ram
    // strike their Corundums, and the Looper copies.
    expect(s.game.rates.oscillators.find((o) => o.module === "supersaw")!.instances).toHaveLength(1);
    expect(s.game.rates.walls.map((w) => `${w.cell.q},${w.cell.r}`)).toEqual(expect.arrayContaining(["0,4", "-4,4"]));
    expect(s.game.rates.effects.map((e) => e.role).sort()).toEqual(["chorus", "field", "loop"]);
    const before = cloneState(s);
    advanceIn(s, 10_000, "upgrade");
    expect(s).toEqual(before);
  });
});

describe("no action of Record adds an open cell", () => {
  it("unplugging and patching a Sync, turning a Lance, lifting and placing a capstone, faders, Auto and prestige leave the owned cells; a conquest adds one", () => {
    const s = recordKit();
    const owned = cloneState(s).game.board.open;
    const actions: Action[] = [
      { type: "rotateModule", cell: { q: 0, r: 3 }, turn: "clockwise" },
      { type: "rotateModule", cell: { q: 0, r: 3 }, turn: "counterclockwise" },
      { type: "unplugCable", source: { q: -2, r: 2 } },
      { type: "patchCable", cable: "sync", source: { q: -2, r: 2 }, target: O },
      { type: "removeModule", cell: { q: 1, r: 1 } },
      { type: "placeModule", module: "looper", cell: { q: 1, r: 1 } },
      { type: "buyFader", fader: { kind: "channel", type: "supersaw" } },
      { type: "setAutoBuy", on: true },
    ];
    for (const action of actions) {
      must(s, action);
      expect(s.game.board.open, action.type).toEqual(owned);
    }
    s.game.eraNous = D(1e30);
    must(s, { type: "prestige" });
    expect(s.game.board.open).toEqual(owned);
    // Only a conquest adds one: a Patch re-aimed into the Shale fells it in flow.
    // The Sync's line runs over the Shale, so it comes out first.
    must(s, { type: "unplugCable", source: { q: -2, r: 2 } });
    must(s, { type: "unplugCable", source: { q: -2, r: 1 } });
    must(s, { type: "patchCable", cable: "patch", source: { q: -2, r: 1 }, target: SHALE });
    woundWall(s, SHALE, 1);
    giveHabit(s);
    expect(begin(s).ok).toBe(true);
    advanceIn(s, 60, "flow");
    expect(s.game.board.open).toEqual([...owned, SHALE]);
  });
});

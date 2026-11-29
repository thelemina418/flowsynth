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

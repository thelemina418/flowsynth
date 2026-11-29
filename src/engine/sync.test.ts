import { describe, expect, it } from "vitest";
import { apply, type Action } from "./apply";
import { applyIn, fresh, ownCells } from "./fixtures";
import { cellsWithin, type Cell } from "./hex";
import { grantsOf } from "./levels";
import { deserialize, serialize } from "./save";
import { cloneState } from "./state";
import type { GameState, HabitClass, ModuleType, OscillatorRate } from "./types";

// Sync cables (spec chunk 08, issue #93), through the GameState seam: a
// cord from one oscillator to another that, for the source's own pattern
// only, makes the far oscillator its neighbour in the direction the
// Sync's line leaves it. It carries no charge and has its own allowance.

const HOUR = 3600;
const c = (q: number, r: number): Cell => ({ q, r });
const O = c(0, 0);
const NE = c(1, -1);
const SW = c(-1, 1);
// Two steps south-west of O: the Sync's line leaves O through SW.
const FAR = c(-2, 2);

const key = (h: Cell) => `${h.q},${h.r}`;
const partnersOf = (rate: OscillatorRate) => rate.instances.map((i) => i.partners.map((p) => `${p.module}@${key(p.cell)}`).sort().join(" ")).sort();

function must(s: GameState, action: Action): void {
  const done = applyIn(s, action);
  if (!done.ok) throw new Error(`fixture ${action.type} failed: ${done.reason}`);
}

function place(s: GameState, module: ModuleType, cell: Cell): void {
  must(s, { type: "placeModule", module, cell });
}

const sync = (source: Cell, target: Cell): Action => ({ type: "patchCable", cable: "sync", source, target });

function rateAt(s: GameState, cell: Cell): OscillatorRate {
  const rate = s.game.rates.oscillators.find((o) => o.cell.q === cell.q && o.cell.r === cell.r);
  if (!rate) throw new Error(`no oscillator rate at ${key(cell)}`);
  return rate;
}

function refusal(s: GameState, action: Action): string | undefined {
  const before = cloneState(s);
  const done = apply(s, action);
  expect(done.ok).toBe(false);
  expect(done.state).toBe(s);
  expect(s).toEqual(before);
  return done.reason;
}

// The Sketch board owned, Mixer and Roadie open: Engineer Lv 8 (23 h, 7
// oscillators, Formant arrived) and Producer Lv 8 (23 h, the Sync).
function board(hours: Partial<Record<HabitClass, number>> = {}): GameState {
  const s = fresh();
  for (const [habitClass, h] of Object.entries({ engineer: 23, producer: 23, ...hours })) s.records.classCredit[habitClass as HabitClass] = h * HOUR;
  ownCells(s, cellsWithin(2));
  s.game.openClasses.push("roadie", "mixer");
  return s;
}

// A Sine at O with one Triangle beside it (NE) and the other across a gap
// (FAR, beyond the empty SW).
function gapped(): GameState {
  const s = board();
  place(s, "sine", O);
  place(s, "triangle", NE);
  place(s, "triangle", FAR);
  return s;
}

describe("Sync arrives alongside Producer Lv 8, with +1 alongside Lv 10", () => {
  it("brings 1 Sync at 23 h and a 2nd at 38 h, moving no grant", () => {
    const credited = (h: number) => {
      const s = fresh();
      s.records.classCredit.producer = h * HOUR;
      return grantsOf(s);
    };
    const hours = [22.99, 23, 37.99, 38];
    expect(hours.map((h) => credited(h).arrivedCables.includes("sync"))).toEqual([false, true, true, true]);
    expect(hours.map((h) => credited(h).syncAllowance)).toEqual([0, 1, 1, 2]);
    expect(hours.map((h) => credited(h).cableAllowance)).toEqual([4, 4, 5, 5]);
    expect(hours.map((h) => credited(h).allowance.modulator)).toEqual([4, 5, 5, 6]);
  });

  it("is refused before it arrives", () => {
    const s = board({ producer: 22.99 });
    place(s, "sine", O);
    place(s, "triangle", FAR);
    expect(refusal(s, sync(O, FAR))).toBe("Sync hasn't arrived yet.");
  });
});

describe("a Sync closes a pattern across a gap", () => {
  it("makes the far Triangle the Sine's SW neighbour, so the Sine resonates", () => {
    const s = gapped();
    expect(rateAt(s, O).instances).toEqual([]);
    must(s, sync(O, FAR));
    expect(partnersOf(rateAt(s, O))).toEqual(["triangle@-2,2 triangle@1,-1"]);
    // The partner names the cord it went through.
    const far = rateAt(s, O).instances[0]!.partners.find((p) => p.cell.q === FAR.q && p.cell.r === FAR.r);
    expect(far).toEqual({ cell: FAR, module: "triangle", via: O });
  });

  it("bends only the source's own pattern: the Triangles still see the real board", () => {
    const plain = gapped();
    place(plain, "saw", c(0, -1));
    const synced = cloneState(plain);
    must(synced, sync(O, FAR));
    for (const cell of [NE, FAR, c(0, -1)]) expect(rateAt(synced, cell).instances).toEqual(rateAt(plain, cell).instances);
    // The Triangle beside the source does resonate, off the real board.
    expect(rateAt(synced, NE).instances.length).toBeGreaterThan(0);
  });

  it("raises the board's ν/s", () => {
    const s = gapped();
    const before = s.game.rates.total;
    must(s, sync(O, FAR));
    expect(s.game.rates.total.gt(before)).toBe(true);
  });

  it("the direction is that of the first cell on the line, ties in direction order", () => {
    // From O to (2,-1) the line runs between NE (1,-1) and SE (1,0): the
    // tie goes to NE, direction 0. A Sine there pairs with a Triangle SW.
    const s = board();
    place(s, "sine", O);
    place(s, "triangle", SW);
    place(s, "triangle", c(2, -1));
    must(s, sync(O, c(2, -1)));
    expect(partnersOf(rateAt(s, O))).toEqual(["triangle@-1,1 triangle@2,-1"]);
  });
});

describe("what a Sync never does", () => {
  it("carries no charge", () => {
    const s = gapped();
    must(s, sync(O, FAR));
    expect(s.game.rates.oscillators.every((o) => o.chargeReceived.eq(0))).toBe(true);
    expect(s.game.rates.modulators).toEqual([]);
  });

  it("doesn't satisfy a Formant's `cabled`", () => {
    const s = board();
    place(s, "formant", O);
    place(s, "reverb", c(1, 0));
    place(s, "sine", FAR);
    must(s, sync(FAR, O));
    expect(rateAt(s, O).instances).toEqual([]);
  });

  it("doesn't count against the cable allowance", () => {
    // Producer Lv 8: 4 cables and 1 Sync.
    const s = gapped();
    const flywheels: [Cell, Cell][] = [[c(2, -2), c(2, -1)], [c(1, 1), c(2, 0)], [c(0, -2), c(1, -2)], [c(-2, 0), c(-1, -1)]];
    for (const [source, target] of flywheels) {
      place(s, "flywheel", source);
      must(s, { type: "patchCable", cable: "patch", source, target });
    }
    must(s, sync(O, FAR));
    expect(s.game.board.cables).toHaveLength(5);
  });
});

describe("a Sync's refusals leave the state deep-equal", () => {
  it("between two oscillators that already touch", () => {
    expect(refusal(gapped(), sync(O, NE))).toBe("Those two already touch.");
  });

  it("with an end on a non-oscillator", () => {
    const s = gapped();
    place(s, "flywheel", c(2, -2));
    expect(refusal(s, sync(O, c(2, -2)))).toBe("A Sync joins two oscillators.");
    expect(refusal(s, sync(O, c(0, 2)))).toBe("A Sync joins two oscillators.");
    expect(refusal(s, sync(c(2, -2), FAR))).toBe("A Sync joins two oscillators.");
  });

  it("over length 3", () => {
    const s = gapped();
    place(s, "sine", c(2, -2));
    expect(refusal(s, sync(FAR, c(2, -2)))).toBe("That cable is longer than 3.");
  });

  it("crossing another cable", () => {
    const s = gapped();
    place(s, "flywheel", c(-2, 1));
    must(s, { type: "patchCable", cable: "patch", source: c(-2, 1), target: c(0, 1) });
    expect(refusal(s, sync(O, FAR))).toBe("That cable would cross another.");
  });

  it("over the Sync allowance, and a second from one source", () => {
    const s = gapped();
    place(s, "sine", c(2, -2));
    place(s, "triangle", c(2, 0));
    must(s, sync(O, FAR));
    expect(refusal(s, sync(c(2, -2), c(2, 0)))).toBe("Sync allowance is full.");
    expect(refusal(s, sync(O, c(2, 0)))).toBe("That oscillator already has a Sync.");
  });

  it("re-aimed onto a touching oscillator or a non-oscillator", () => {
    const s = gapped();
    place(s, "flywheel", c(0, 2));
    must(s, sync(O, FAR));
    expect(refusal(s, { type: "repatchCable", source: O, target: NE })).toBe("Those two already touch.");
    expect(refusal(s, { type: "repatchCable", source: O, target: c(0, 2) })).toBe("A Sync joins two oscillators.");
  });

  it("a modulator's cable from an oscillator stays refused as before", () => {
    expect(refusal(gapped(), { type: "patchCable", cable: "patch", source: O, target: FAR })).toBe("Only a modulator has a jack.");
  });
});

describe("moving its ends", () => {
  it("moving or removing the source unplugs it", () => {
    const moved = gapped();
    must(moved, sync(O, FAR));
    must(moved, { type: "moveModule", from: O, to: c(0, 1) });
    expect(moved.game.board.cables).toEqual([]);
    const removed = gapped();
    must(removed, sync(O, FAR));
    must(removed, { type: "removeModule", cell: O });
    expect(removed.game.board.cables).toEqual([]);
  });

  it("emptying the far cell leaves the Sync in place, doing nothing", () => {
    const s = gapped();
    must(s, sync(O, FAR));
    must(s, { type: "removeModule", cell: FAR });
    expect(s.game.board.cables).toEqual([{ type: "sync", source: O, target: FAR }]);
    expect(rateAt(s, O).instances).toEqual([]);
  });
});

function reload(s: GameState): GameState {
  const loaded = deserialize(serialize(s, 1_000));
  expect(loaded.error).toBeUndefined();
  return loaded.state!;
}

describe("saved Syncs", () => {
  it("round-trip", () => {
    const s = gapped();
    must(s, sync(O, FAR));
    expect(reload(s)).toEqual(s);
  });

  const corrupt: [string, (s: GameState) => void][] = [
    ["touching", (s) => s.game.board.cables.push({ type: "sync", source: O, target: NE })],
    ["onto a non-oscillator", (s) => s.game.board.cables.push({ type: "sync", source: O, target: c(0, 2) })],
    ["from a non-oscillator", (s) => s.game.board.cables.push({ type: "sync", source: c(0, 2), target: FAR })],
    ["too long", (s) => {
      s.game.board.placements.push({ cell: c(2, -2), module: "sine" });
      s.game.board.cables.push({ type: "sync", source: FAR, target: c(2, -2) });
    }],
    ["over its allowance", (s) => {
      s.game.board.placements.push({ cell: c(2, -2), module: "sine" }, { cell: c(2, 0), module: "triangle" });
      s.game.board.cables.push({ type: "sync", source: O, target: FAR }, { type: "sync", source: c(2, -2), target: c(2, 0) });
    }],
    ["not yet arrived", (s) => {
      s.records.classCredit.producer = 22 * HOUR;
      s.game.board.cables.push({ type: "sync", source: O, target: FAR });
    }],
  ];
  for (const [name, corrupting] of corrupt) {
    it(`a Sync ${name} is dropped on load`, () => {
      const s = gapped();
      corrupting(s);
      // Read in saved order: over the allowance, the first Sync stays.
      const kept = name === "over its allowance" ? [{ type: "sync", source: O, target: FAR }] : [];
      expect(reload(s).game.board.cables).toEqual(kept);
    });
  }

  it("a Sync whose far cell has emptied is dropped on load", () => {
    const s = gapped();
    must(s, sync(O, FAR));
    must(s, { type: "removeModule", cell: FAR });
    expect(reload(s).game.board.cables).toEqual([]);
  });
});

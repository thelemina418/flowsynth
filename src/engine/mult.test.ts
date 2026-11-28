import { describe, expect, it } from "vitest";
import { apply, type Action } from "./apply";
import { applyIn, fresh, giveOscillators, openRoadie, ownCells } from "./fixtures";
import { cellsWithin, type Cell } from "./hex";
import { SCHIST_CELL } from "./map";
import { deserialize, serialize } from "./save";
import { cloneState } from "./state";
import type { GameState, ModuleType } from "./types";

// The Mult (spec chunk 07, issue #71), through the GameState seam: one
// modulator's jack to two targets, each leg carrying 0.6 × its output and
// delivered like a Patch, in place of the reach, for one cable allowance.

const HOUR = 3600;
const O = { q: 0, r: 0 };
const NE = { q: 1, r: -1 };
const SE = { q: 1, r: 0 };
const S = { q: 0, r: 1 };
const W = { q: -1, r: 0 };
const SHALE = { q: -1, r: 1 };
const N = 5;

function must(s: GameState, action: Action): void {
  const done = applyIn(s, action);
  if (!done.ok) throw new Error(`fixture ${action.type} failed: ${done.reason}`);
}

function place(s: GameState, module: ModuleType, cell: Cell): void {
  must(s, { type: "placeModule", module, cell });
}

function mult(s: GameState, source: Cell, target: Cell, second: Cell) {
  return applyIn(s, { type: "patchCable", cable: "mult", source, target, second });
}

function refusal(s: GameState, action: Action): string | undefined {
  const before = cloneState(s);
  const done = apply(s, action);
  expect(done.ok).toBe(false);
  expect(done.state).toBe(s);
  expect(s).toEqual(before);
  return done.reason;
}

const at = <T extends { cell: Cell }>(list: T[], cell: Cell): T => list.find((x) => x.cell.q === cell.q && x.cell.r === cell.r)!;

// Producer Lv 6 (12 h): the Mult has arrived, and a Flywheel's output is
// 1 + 0.1 × 12 = 2.2 charge/s, so each leg carries 1.32.
function multBoard(): GameState {
  const s = fresh();
  s.records.classCredit.producer = 12 * HOUR;
  return s;
}

describe("a Mult splits its modulator's output 0.6 / 0.6", () => {
  it("each leg charges an oscillator with 0.6 × output, and the reach goes quiet", () => {
    const s = multBoard();
    giveOscillators(s, { allowance: 3 });
    place(s, "flywheel", O);
    place(s, "triangle", NE);
    place(s, "triangle", S);
    place(s, "sine", SE);
    expect(at(s.game.rates.oscillators, NE).chargeReceived.toNumber()).toBeCloseTo(2.2, 12);
    expect(mult(s, O, S, SE).ok).toBe(true);
    expect(s.game.board.cables).toEqual([{ type: "mult", source: O, target: S, second: SE }]);
    expect(at(s.game.rates.oscillators, S).chargeReceived.toNumber()).toBeCloseTo(1.32, 12);
    expect(at(s.game.rates.oscillators, SE).chargeReceived.toNumber()).toBeCloseTo(1.32, 12);
    expect(at(s.game.rates.oscillators, NE).chargeReceived.toNumber()).toBe(0);
    expect(s.game.rates.modulators[0]!.deliveries).toEqual([
      { cell: S, holds: "triangle" },
      { cell: SE, holds: "sine" },
    ]);
  });

  it("a leg into a wall deals 0.6 × output at 1:1, and a leg into a striking Arm charges it", () => {
    const s = multBoard();
    openRoadie(s);
    place(s, "flywheel", O);
    place(s, "blade", NE);
    for (let i = 0; i < N; i++) must(s, { type: "rotateModule", cell: NE, turn: "clockwise" });
    // Shale (−1,1) is open after openRoadie; Basalt (−1,0) is a wall.
    expect(mult(s, O, W, NE).ok).toBe(true);
    expect(at(s.game.rates.walls, W).damage.toNumber()).toBeCloseTo(1.32, 12);
    const blade = at(s.game.rates.arms, NE);
    expect(blade.role === "strike" && blade.chargeReceived.toNumber()).toBeCloseTo(1.32, 12);
    // A Blade deals 10 × charge to the Schist (1,−2) it faces.
    expect(at(s.game.rates.walls, { q: 1, r: -2 }).damage.toNumber()).toBeCloseTo(13.2, 12);
  });

  it("both legs on one cell is refused: it can't fake a 120% Patch", () => {
    const s = multBoard();
    place(s, "flywheel", O);
    expect(refusal(s, { type: "patchCable", cable: "mult", source: O, target: SHALE, second: SHALE })).toBe("A Mult's legs can't end on one cell.");
  });
});

describe("a Mult from a modulator in a Reverb's field", () => {
  it("the lift lands before the split: each leg carries 0.6 × the lifted output, to an oscillator and to a wall", () => {
    const s = multBoard();
    // Mixer open (the marked Schist owned) at Lv 0: a Reverb lifts ×1.2.
    ownCells(s, [SHALE, SCHIST_CELL]);
    s.game.openClasses.push("mixer");
    giveOscillators(s, { allowance: 1 });
    place(s, "flywheel", O);
    place(s, "triangle", S);
    // The Reverb on (1,−1) borders the Flywheel, not the Triangle or Basalt.
    place(s, "reverb", NE);
    expect(s.game.rates.modulators[0]!.output.toNumber()).toBeCloseTo(2.2 * 1.2, 12);
    expect(mult(s, O, S, W).ok).toBe(true);
    // 0.6 × 1.2 × 2.2 = 1.584 on each leg.
    expect(at(s.game.rates.oscillators, S).chargeReceived.toNumber()).toBeCloseTo(1.584, 12);
    expect(at(s.game.rates.walls, W).damage.toNumber()).toBeCloseTo(1.584, 12);
  });
});

describe("a Mult in a save", () => {
  function saved(s: GameState, cables: unknown[]): string {
    const file = JSON.parse(serialize(s, 1_000));
    file.state.game.board.cables = cables;
    return JSON.stringify(file);
  }

  it("round-trips exactly, with its rates", () => {
    const s = patchboard([O, W]);
    expect(mult(s, O, S, SE).ok).toBe(true);
    expect(applyIn(s, { type: "patchCable", cable: "patch", source: W, target: { q: -2, r: 1 } }).ok).toBe(true);
    const loaded = deserialize(serialize(s, 1_000));
    expect(loaded.error).toBeUndefined();
    expect(loaded.state).toEqual(s);
  });

  it("drops a Mult with a missing, malformed, dark, doubled or crossing second leg, or one not yet arrived, without failing the load", () => {
    const s = patchboard([O, W, NE]);
    expect(applyIn(s, { type: "patchCable", cable: "patch", source: W, target: SE }).ok).toBe(true);
    const loaded = deserialize(saved(s, [
      { type: "patch", source: W, target: SE },
      { type: "mult", source: O, target: S },
      { type: "mult", source: O, target: S, second: { q: 1 } },
      { type: "mult", source: O, target: S, second: "SE" },
      { type: "mult", source: O, target: { q: -2, r: 2 }, second: { q: -3, r: 3 } },
      { type: "mult", source: O, target: S, second: S },
      { type: "mult", source: NE, target: { q: 2, r: -1 }, second: SHALE },
    ]));
    expect(loaded.error).toBeUndefined();
    expect(loaded.state).toEqual(s);

    const early = patchboard([O]);
    early.records.classCredit.producer = 8 * HOUR;
    const read = deserialize(saved(early, [{ type: "mult", source: O, target: S, second: SE }]));
    expect(read.error).toBeUndefined();
    expect(read.state!.game.board.cables).toEqual([]);
  });

  it("a saved Patch carrying a stray second leg loads as a plain Patch", () => {
    const s = patchboard([O]);
    expect(applyIn(s, { type: "patchCable", cable: "patch", source: O, target: S }).ok).toBe(true);
    const loaded = deserialize(saved(s, [{ type: "patch", source: O, target: S, second: SE }]));
    expect(loaded.state).toEqual(s);
  });
});

// Every cell within ring 2 owned, Producer Lv 6, and a Flywheel on each
// of `sources`.
function patchboard(sources: Cell[]): GameState {
  const s = multBoard();
  ownCells(s, cellsWithin(2));
  // The marked Schist's conquest opens Mixer (issue #68).
  s.game.openClasses.push("mixer");
  for (const source of sources) place(s, "flywheel", source);
  return s;
}

describe("each leg obeys the cable rules", () => {
  it("a leg over length 3, into a dark cell or into an `Only Arm damage` wall is refused, deep-equal", () => {
    const from = { q: -2, r: 0 };
    const s = patchboard([from]);
    expect(refusal(s, { type: "patchCable", cable: "mult", source: from, target: W, second: { q: -3, r: 0 } })).toBe("That cell is dark.");
    s.game.board.arc = "demo";
    ownCells(s, [{ q: 2, r: 0 }]);
    expect(refusal(s, { type: "patchCable", cable: "mult", source: from, target: { q: 2, r: 0 }, second: W })).toBe("That cable is longer than 3.");
    const flint = patchboard([NE]);
    flint.game.board.open = flint.game.board.open.filter((c) => !(c.q === 0 && c.r === -2));
    expect(refusal(flint, { type: "patchCable", cable: "mult", source: NE, target: O, second: { q: 0, r: -2 } })).toBe("Only Arm damage.");
  });

  it("a leg crossing another cable is refused, deep-equal; the two legs never cross each other", () => {
    const s = patchboard([W, NE]);
    expect(applyIn(s, { type: "patchCable", cable: "patch", source: W, target: SE }).ok).toBe(true);
    expect(refusal(s, { type: "patchCable", cable: "mult", source: NE, target: { q: 2, r: -1 }, second: SHALE })).toBe("That cable would cross another.");
    // Legs out along one line from the jack share it and still go in.
    const line = patchboard([W]);
    expect(mult(line, W, O, SE).ok).toBe(true);
  });

  it("a Mult with no second leg, or before it has arrived, is refused", () => {
    const s = patchboard([O]);
    expect(refusal(s, { type: "patchCable", cable: "mult", source: O, target: S })).toBe("A Mult runs to two cells.");
    s.records.classCredit.producer = 11 * HOUR;
    expect(refusal(s, { type: "patchCable", cable: "mult", source: O, target: S, second: SE })).toBe("Mult hasn't arrived yet.");
  });

  it("a Mult uses one cable allowance", () => {
    // Producer Lv 6: 3 cables.
    const s = patchboard([O, W, { q: 2, r: -2 }]);
    expect(mult(s, O, S, SE).ok).toBe(true);
    expect(applyIn(s, { type: "patchCable", cable: "patch", source: W, target: { q: -2, r: 1 } }).ok).toBe(true);
    expect(applyIn(s, { type: "patchCable", cable: "patch", source: { q: 2, r: -2 }, target: { q: 2, r: -1 } }).ok).toBe(true);
    expect(s.game.board.cables).toHaveLength(3);
  });
});

describe("re-aiming and unplugging a Mult", () => {
  it("re-aiming leg 1 leaves leg 0, and moves its charge", () => {
    const s = patchboard([O]);
    giveOscillators(s, { allowance: 3 });
    place(s, "triangle", S);
    place(s, "triangle", SE);
    place(s, "sine", NE);
    expect(mult(s, O, S, SE).ok).toBe(true);
    expect(applyIn(s, { type: "repatchCable", source: O, target: NE, leg: 1 }).ok).toBe(true);
    expect(s.game.board.cables).toEqual([{ type: "mult", source: O, target: S, second: NE }]);
    expect(at(s.game.rates.oscillators, SE).chargeReceived.toNumber()).toBe(0);
    expect(at(s.game.rates.oscillators, NE).chargeReceived.toNumber()).toBeCloseTo(1.32, 12);
    expect(applyIn(s, { type: "repatchCable", source: O, target: SE }).ok).toBe(true);
    expect(s.game.board.cables).toEqual([{ type: "mult", source: O, target: SE, second: NE }]);
  });

  it("a re-aim onto the other leg's cell, or a leg 1 on a Patch, is refused", () => {
    const s = patchboard([O, W]);
    expect(mult(s, O, S, SE).ok).toBe(true);
    expect(refusal(s, { type: "repatchCable", source: O, target: S, leg: 1 })).toBe("A Mult's legs can't end on one cell.");
    expect(applyIn(s, { type: "patchCable", cable: "patch", source: W, target: { q: -2, r: 1 } }).ok).toBe(true);
    expect(refusal(s, { type: "repatchCable", source: W, target: { q: -2, r: 0 }, leg: 1 })).toBe("A Patch has one leg.");
  });

  it("unplugging removes both legs, and the reach returns", () => {
    const s = patchboard([O]);
    place(s, "triangle", NE);
    expect(mult(s, O, S, SE).ok).toBe(true);
    expect(applyIn(s, { type: "unplugCable", source: O }).ok).toBe(true);
    expect(s.game.board.cables).toEqual([]);
    expect(at(s.game.rates.oscillators, NE).chargeReceived.toNumber()).toBeCloseTo(2.2, 12);
  });
});

import { describe, expect, it } from "vitest";
import { apply, type Action } from "./apply";
import { applyIn, fresh, openRoadie, ownCells } from "./fixtures";
import type { Cell } from "./hex";
import { grantsOf } from "./levels";
import { deserialize, serialize } from "./save";
import { cloneState } from "./state";
import type { GameState, ModuleType } from "./types";

// The Inverter (spec chunk 07, issue #72), through the GameState seam: a
// modulator's jack to a wall, dealing 5 × its output as damage in place of
// its reach, and nothing else, for one cable allowance.

const HOUR = 3600;
const O = { q: 0, r: 0 };
const NE = { q: 1, r: -1 };
const S = { q: 0, r: 1 };
const SE = { q: 1, r: 0 };
const SHALE = { q: -1, r: 1 };
const BASALT = { q: 0, r: -1 };
// Flint (0,−2) carries `Only Arm damage`.
const FLINT = { q: 0, r: -2 };

function must(s: GameState, action: Action): void {
  const done = applyIn(s, action);
  if (!done.ok) throw new Error(`fixture ${action.type} failed: ${done.reason}`);
}

function place(s: GameState, module: ModuleType, cell: Cell): void {
  must(s, { type: "placeModule", module, cell });
}

function invert(s: GameState, source: Cell, target: Cell) {
  return applyIn(s, { type: "patchCable", cable: "inverter", source, target });
}

function refusal(s: GameState, action: Action): string | undefined {
  const before = cloneState(s);
  const done = apply(s, action);
  expect(done.ok).toBe(false);
  expect(done.state).toBe(s);
  expect(s).toEqual(before);
  return done.reason;
}

const at = <T extends { cell: Cell }>(list: T[], cell: Cell): T | undefined => list.find((x) => x.cell.q === cell.q && x.cell.r === cell.r);

// Producer Lv 7 (17 h): the Inverter has arrived, and a Flywheel's output
// is 1 + 0.1 × 17 = 2.7 charge/s, so an Inverter deals 13.5 damage/s.
function inverterBoard(): GameState {
  const s = fresh();
  s.records.classCredit.producer = 17 * HOUR;
  return s;
}

describe("the Inverter arrives alongside Producer Lv 7", () => {
  it("arrives at 17 h with Lv 7's cable, moving no grant", () => {
    const credited = (h: number) => {
      const s = fresh();
      s.records.classCredit.producer = h * HOUR;
      return grantsOf(s);
    };
    const hours = [12, 16.99, 17, 23];
    expect(hours.map((h) => credited(h).arrivedCables)).toEqual([
      ["patch", "mult"],
      ["patch", "mult"],
      ["patch", "mult", "inverter"],
      ["patch", "mult", "inverter"],
    ]);
    expect(hours.map((h) => credited(h).cableAllowance)).toEqual([3, 3, 4, 4]);
    expect(hours.map((h) => credited(h).allowance.modulator)).toEqual([4, 4, 4, 5]);
  });

  it("is refused before it arrives", () => {
    const s = fresh();
    s.records.classCredit.producer = 16.99 * HOUR;
    place(s, "flywheel", O);
    expect(refusal(s, { type: "patchCable", cable: "inverter", source: O, target: SHALE })).toBe("Inverter hasn't arrived yet.");
  });
});

describe("an Inverter turns a modulator's output against a wall", () => {
  it("into Shale it deals 5 × output, and delivers nothing else", () => {
    const s = inverterBoard();
    place(s, "flywheel", O);
    place(s, "triangle", NE);
    expect(at(s.game.rates.oscillators, NE)!.chargeReceived.toNumber()).toBeCloseTo(2.7, 12);
    expect(invert(s, O, SHALE).ok).toBe(true);
    expect(s.game.board.cables).toEqual([{ type: "inverter", source: O, target: SHALE }]);
    expect(at(s.game.rates.walls, SHALE)!.damage.toNumber()).toBeCloseTo(13.5, 12);
    expect(at(s.game.rates.oscillators, NE)!.chargeReceived.toNumber()).toBe(0);
    expect(s.game.rates.modulators[0]!.deliveries).toEqual([{ cell: SHALE, holds: "wall" }]);
  });

  it("a Patch into the same wall deals output at 1:1, a fifth of it", () => {
    const s = inverterBoard();
    place(s, "flywheel", O);
    must(s, { type: "patchCable", cable: "patch", source: O, target: SHALE });
    expect(at(s.game.rates.walls, SHALE)!.damage.toNumber()).toBeCloseTo(2.7, 12);
  });

  it("is refused onto an open cell, an oscillator, and an Only Arm damage wall", () => {
    const s = inverterBoard();
    openRoadie(s);
    place(s, "flywheel", O);
    place(s, "triangle", NE);
    expect(refusal(s, { type: "patchCable", cable: "inverter", source: O, target: SHALE })).toBe("An Inverter ends on a wall.");
    expect(refusal(s, { type: "patchCable", cable: "inverter", source: O, target: NE })).toBe("An Inverter ends on a wall.");
    expect(refusal(s, { type: "patchCable", cable: "inverter", source: O, target: FLINT })).toBe("Only Arm damage.");
  });

  it("re-aiming it off the wall is refused, and onto another wall moves the damage", () => {
    const s = inverterBoard();
    place(s, "flywheel", O);
    expect(invert(s, O, SHALE).ok).toBe(true);
    expect(refusal(s, { type: "repatchCable", source: O, target: S })).toBe("An Inverter ends on a wall.");
    expect(applyIn(s, { type: "repatchCable", source: O, target: BASALT }).ok).toBe(true);
    expect(at(s.game.rates.walls, BASALT)!.damage.toNumber()).toBeCloseTo(13.5, 12);
    expect(at(s.game.rates.walls, SHALE)).toBeUndefined();
  });

  it("uses one cable allowance and obeys length and crossing", () => {
    // Producer Lv 7: 4 cables. Basalt (−1,0) owned; Shale (−1,1) still a
    // wall; ring 3 lit in Demo.
    const s = inverterBoard();
    s.game.board.arc = "demo";
    const W = { q: -1, r: 0 };
    ownCells(s, [W]);
    place(s, "flywheel", SE);
    place(s, "flywheel", NE);
    place(s, "flywheel", W);
    place(s, "flywheel", O);
    // Gneiss (−2,−1) is 4 from (1,0).
    expect(refusal(s, { type: "patchCable", cable: "inverter", source: SE, target: { q: -2, r: -1 } })).toBe("That cable is longer than 3.");
    // A Patch W → SE runs through O; an Inverter NE → Shale would cross it.
    must(s, { type: "patchCable", cable: "patch", source: W, target: SE });
    expect(refusal(s, { type: "patchCable", cable: "inverter", source: NE, target: SHALE })).toBe("That cable would cross another.");
    // Four cables fill the allowance, three of them Inverters; Producer
    // Lv 8 (23 h) brings a fifth modulator but no fifth cable.
    must(s, { type: "unplugCable", source: W });
    s.records.classCredit.producer = 23 * HOUR;
    expect(invert(s, SE, { q: 2, r: -1 }).ok).toBe(true);
    expect(invert(s, NE, { q: 1, r: -2 }).ok).toBe(true);
    expect(invert(s, O, { q: 0, r: -1 }).ok).toBe(true);
    must(s, { type: "patchCable", cable: "patch", source: W, target: SHALE });
    expect(s.game.board.cables).toHaveLength(4);
    place(s, "flywheel", S);
    expect(refusal(s, { type: "patchCable", cable: "inverter", source: S, target: { q: 1, r: 1 } })).toBe("Cable allowance is full.");
  });
});

describe("an Inverter in a save", () => {
  function saved(s: GameState, cables: unknown[]): string {
    const file = JSON.parse(serialize(s, 1_000));
    file.state.game.board.cables = cables;
    return JSON.stringify(file);
  }

  it("round-trips exactly, with its rates", () => {
    const s = inverterBoard();
    place(s, "flywheel", O);
    expect(invert(s, O, SHALE).ok).toBe(true);
    const loaded = deserialize(serialize(s, 1_000));
    expect(loaded.error).toBeUndefined();
    expect(loaded.state).toEqual(s);
  });

  it("drops an Inverter not ending on a wall, or into an Only Arm damage wall, without failing the load", () => {
    const s = inverterBoard();
    openRoadie(s);
    place(s, "flywheel", O);
    const loaded = deserialize(saved(s, [
      { type: "inverter", source: O, target: SHALE },
      { type: "inverter", source: O, target: FLINT },
    ]));
    expect(loaded.error).toBeUndefined();
    expect(loaded.state).toEqual(s);
  });
});

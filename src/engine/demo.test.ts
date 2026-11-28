import { describe, expect, it } from "vitest";
import { boardCells } from "./board";
import { applyIn, fresh, giveOscillators, ownCells } from "./fixtures";
import { goalOf } from "./goal";
import { ring } from "./hex";
import { D } from "./num";
import { deserialize, serialize } from "./save";
import { cloneState } from "./state";
import type { GameState } from "./types";

// Demo begins (spec chunk 07, issue #67): the first prestige moves the
// board from Sketch into Demo, lighting ring 3. A later prestige leaves
// the arc alone. The arc is the one named exception to chunk 06's
// "a prestige leaves the board deep-equal".

// A ring-2 cell (Flint at (0,2)) owned as if conquered, with its two
// ring-2 neighbours owned too: in Sketch nothing presses on it, and in
// Demo it borders Gneiss (1,2), Gneiss (−1,3) and Obsidian (0,3):
// 15 + 15 + 20 = 50%.
const RING2 = { q: 0, r: 2 };

function withRing2Sine(): GameState {
  const s = fresh();
  ownCells(s, [{ q: 1, r: 1 }, { q: -1, r: 2 }, RING2]);
  giveOscillators(s, { allowance: 1 });
  expect(applyIn(s, { type: "placeModule", module: "sine", cell: RING2 }).ok).toBe(true);
  return s;
}

function prestigeNow(s: GameState): void {
  s.game.eraNous = D(1e6);
  expect(applyIn(s, { type: "prestige" }).ok).toBe(true);
}

const sineAt = (s: GameState) => s.game.rates.oscillators.find((o) => o.cell.q === RING2.q && o.cell.r === RING2.r)!;
const kindsOfRing = (s: GameState, n: number) => new Set(boardCells(s.game.board).filter((c) => ring(c.cell) === n).map((c) => c.kind));

describe("the first prestige", () => {
  it("sets the arc to Demo and lights ring 3; everything else on the board stays deep-equal", () => {
    const s = withRing2Sine();
    expect(kindsOfRing(s, 3)).toEqual(new Set(["dark"]));
    const before = cloneState(s).game.board;
    prestigeNow(s);
    expect(s.game.board.arc).toBe("demo");
    expect({ ...s.game.board, arc: before.arc }).toEqual(before);
    expect(kindsOfRing(s, 3)).toEqual(new Set(["wall"]));
    expect(kindsOfRing(s, 4)).toEqual(new Set(["dark"]));
    expect(kindsOfRing(s, 5)).toEqual(new Set(["dark"]));
  });

  it("lets ring-3 walls press on the ring-2 cells bordering them", () => {
    const s = withRing2Sine();
    expect(sineAt(s).pressure.toNumber()).toBe(0);
    prestigeNow(s);
    expect(sineAt(s).pressure.toNumber()).toBeCloseTo(0.5, 12);
    expect(sineAt(s).rate.toNumber()).toBeCloseTo(0.5, 12);
  });

  it("a second prestige leaves the arc at Demo", () => {
    const s = withRing2Sine();
    prestigeNow(s);
    prestigeNow(s);
    expect(s.game.prestiges).toBe(2);
    expect(s.game.board.arc).toBe("demo");
  });

  it("a refused prestige leaves the arc in Sketch", () => {
    const s = fresh();
    s.game.eraNous = D(999_999);
    expect(applyIn(s, { type: "prestige" }).ok).toBe(false);
    expect(s.game.board.arc).toBe("sketch");
  });
});

describe("the Demo Goal", () => {
  function demo(): GameState {
    const s = fresh();
    prestigeNow(s);
    return s;
  }

  it("names Conquer Gneiss, then Conquer Obsidian, then nothing", () => {
    const s = demo();
    expect(goalOf(s)).toBe("Conquer Gneiss");
    // Any Gneiss cell will do, the `Pressure ×2` one included.
    ownCells(s, [{ q: 1, r: -3 }]);
    expect(goalOf(s)).toBe("Conquer Obsidian");
    ownCells(s, [{ q: 3, r: 0 }]);
    expect(goalOf(s)).toBeNull();
  });

  it("puts Prestige ahead of Conquer Gneiss whenever an era can end", () => {
    const s = demo();
    s.game.eraNous = D(1e6);
    expect(goalOf(s)).toBe("Prestige");
    ownCells(s, [{ q: -1, r: -2 }, { q: -3, r: 0 }]);
    expect(goalOf(s)).toBe("Prestige");
  });

  it("an Obsidian alone does not finish Conquer Gneiss", () => {
    const s = demo();
    ownCells(s, [{ q: 0, r: 3 }]);
    expect(goalOf(s)).toBe("Conquer Gneiss");
  });
});

describe("a save with a prestige", () => {
  function saved(s: GameState, arc: string): GameState {
    const file = JSON.parse(serialize(s, 1_000));
    file.state.game.board.arc = arc;
    return deserialize(JSON.stringify(file)).state!;
  }

  it("written in Sketch, as chunk 06 left it, loads in Demo", () => {
    const s = withRing2Sine();
    prestigeNow(s);
    const loaded = saved(s, "sketch");
    expect(loaded.game.board.arc).toBe("demo");
    expect(loaded).toEqual(s);
  });

  it("without a prestige stays in Sketch", () => {
    const loaded = saved(withRing2Sine(), "sketch");
    expect(loaded.game.board.arc).toBe("sketch");
  });
});

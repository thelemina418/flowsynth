import { describe, expect, it } from "vitest";
import { applyIn, fresh, openRoadie, ownCells } from "./fixtures";
import { lifetimeCells, ring, sameCell, type Cell } from "./hex";
import { wallAt, wallOf } from "./map";
import { wallRateAt } from "./rates";
import type { GameState, ModuleType } from "./types";

// `Pressure reaches 2` (spec 08, issue #100), through the GameState seam:
// the wall's pressure also lands, at full strength, on the modules two
// cells off along a straight line through a bordering cell. The total
// stays capped at 60%, a Filter facing it cancels both rings, and a Guard
// Plate shields what it reaches. Its rule is on the ring-4 Granite (−1,−3)
// (25%); the Gneiss (−1,−2) borders it, and the Flint (−1,−1) lies two
// cells off through it.

const HOUR = 3600;
const WALL = { q: -1, r: -3 };
const BETWEEN = { q: -1, r: -2 };
const FAR = { q: -1, r: -1 };
// From BETWEEN the wall is N (DIRECTIONS index 5).
const N = 5;
// FAR's other neighbours: the Flint (0,−2) (`Only Arm damage`, 10%), the
// Basalt (0,−1), the doubled Basalt (−1,0), the Schist (−2,0) (12%) and the
// Gneiss (−2,−1) (`Regen ×4`, 15%).
const FAR_FLINT = { q: 0, r: -2 };
const FAR_BASALTS = [{ q: 0, r: -1 }, { q: -1, r: 0 }];
const FAR_SCHIST = { q: -2, r: 0 };
const FAR_GNEISS = { q: -2, r: -1 };
const AROUND_FAR = [BETWEEN, FAR_FLINT, ...FAR_BASALTS, FAR_SCHIST, FAR_GNEISS];

function must(s: GameState, action: Parameters<typeof applyIn>[1]): void {
  const done = applyIn(s, action);
  if (!done.ok) throw new Error(`fixture ${action.type} failed: ${done.reason}`);
}

function place(s: GameState, module: ModuleType, cell: Cell, facing = 0): void {
  must(s, { type: "placeModule", module, cell });
  for (let i = 0; i < facing; i++) must(s, { type: "rotateModule", cell, turn: "clockwise" });
}

// Record, Roadie at 12 h (the Guard Plate), Mixer at 5 h (the Filter),
// an empty board, FAR and the given cells owned.
function record(own: Cell[]): GameState {
  const s = fresh();
  openRoadie(s);
  s.game.board.arc = "record";
  s.game.openClasses.push("mixer");
  s.records.classCredit.roadie = 12 * HOUR;
  s.records.classCredit.mixer = 5 * HOUR;
  for (const p of [...s.game.board.placements]) must(s, { type: "removeModule", cell: p.cell });
  ownCells(s, [FAR, ...own]);
  return s;
}

const pressureOn = (s: GameState, cell: Cell) => s.game.rates.oscillators.find((o) => sameCell(o.cell, cell))!.pressure.toNumber();

describe("Pressure reaches 2", () => {
  it("sits on the ring-4 Granite (−1,−3)", () => {
    const cells = lifetimeCells().filter((c) => wallAt(c)?.modifier === "pressureReach");
    expect(cells).toEqual([WALL]);
    expect(wallOf(WALL).kind).toBe("granite");
    expect(ring(WALL)).toBe(4);
  });

  it("presses at full strength on an oscillator two cells off in a line, with no wall beside it", () => {
    const s = record(AROUND_FAR);
    place(s, "sine", FAR);
    expect(pressureOn(s, FAR)).toBeCloseTo(0.25, 12);
    // The wall counts it among the modules it presses on.
    expect(wallRateAt(s.game.rates, WALL).pressed).toBe(1);
  });

  it("presses on nothing two cells off that isn't in a line through a bordering cell", () => {
    // The Flint (0,−2) is two cells from the Granite, but off every line.
    const s = record([FAR_FLINT, { q: 1, r: -3 }, { q: 1, r: -2 }, { q: 0, r: -1 }, BETWEEN, { q: 0, r: -3 }]);
    place(s, "sine", FAR_FLINT);
    expect(pressureOn(s, FAR_FLINT)).toBe(0);
  });

  it("still caps the total at 60%", () => {
    // The Flint, the Schist and the Gneiss beside FAR stand: 37% from
    // them, 62% with the Granite's reach.
    const s = record([BETWEEN, ...FAR_BASALTS]);
    place(s, "sine", FAR);
    expect(pressureOn(s, FAR)).toBeCloseTo(0.6, 12);
  });

  it("is cancelled in both rings by a Filter facing it", () => {
    const s = record(AROUND_FAR);
    place(s, "sine", FAR);
    place(s, "filter", BETWEEN, N);
    expect(pressureOn(s, FAR)).toBe(0);
    const filter = s.game.rates.effects.find((e) => e.role === "filter");
    expect(filter?.role === "filter" && filter.relieved).toBe(1);
    expect(wallRateAt(s.game.rates, WALL)).toMatchObject({ filtered: true, pressed: 0 });
  });

  it("is shielded by a Guard Plate beside the far oscillator", () => {
    const s = record(AROUND_FAR);
    place(s, "sine", FAR);
    place(s, "guardPlate", BETWEEN);
    expect(pressureOn(s, FAR)).toBe(0);
    const plate = s.game.rates.arms.find((a) => a.role === "guard");
    expect(plate?.role === "guard" && plate.shields).toBe(1);
  });
});

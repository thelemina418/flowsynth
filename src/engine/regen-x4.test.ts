import { describe, expect, it } from "vitest";
import { advanceIn, applyIn, begin, fresh, giveHabit, openRoadie, ownCells, woundWall } from "./fixtures";
import { addCell, DIRECTIONS, lifetimeCells, neighbours, ring, sameCell, type Cell } from "./hex";
import { wallAt, wallOf } from "./map";
import { wallRateAt } from "./rates";
import { cellKind, wallHp } from "./board";
import type { GameState, ModuleType } from "./types";

// `Regen ×4` (spec 07 addendum, issue #82), through the GameState seam:
// the wall's regen counts four times, and a Maul striking it halves that.
// A ring-3 Gneiss reads 2 000/s, and 1 000/s with a Maul striking it.

const HOUR = 3600;

function must(s: GameState, action: Parameters<typeof applyIn>[1]): void {
  const done = applyIn(s, action);
  if (!done.ok) throw new Error(`fixture ${action.type} failed: ${done.reason}`);
}

// The one `Regen ×4` wall on the map.
function regenWall(): Cell {
  const cells = lifetimeCells().filter((c) => wallAt(c)?.modifier === "regenX4");
  expect(cells).toHaveLength(1);
  return cells[0]!;
}

// A ring-2 cell bordering the wall, and a second ring-2 cell bordering
// that one: where a Maul and its feeder stand.
function standing(wall: Cell): { maul: Cell; feeder: Cell; facing: number } {
  for (const maul of neighbours(wall).filter((n) => ring(n) === 2)) {
    const feeder = neighbours(maul).find((n) => ring(n) === 2 && !sameCell(n, wall));
    if (feeder) return { maul, feeder, facing: DIRECTIONS.findIndex((d) => sameCell(addCell(maul, d), wall)) };
  }
  throw new Error("no ring-2 stand beside the wall");
}

// Demo, Roadie open at Lv 6 (the Maul has arrived), Producer at 4 h, an
// empty board, and the stand's two cells owned.
function demo(): { s: GameState; wall: Cell; maul: Cell; feeder: Cell; facing: number } {
  const s = fresh();
  openRoadie(s);
  s.game.board.arc = "demo";
  s.records.classCredit.roadie = 12 * HOUR;
  s.records.classCredit.producer = 4 * HOUR;
  for (const p of [...s.game.board.placements]) must(s, { type: "removeModule", cell: p.cell });
  const wall = regenWall();
  const stand = standing(wall);
  ownCells(s, [stand.maul, stand.feeder]);
  return { s, wall, ...stand };
}

function place(s: GameState, module: ModuleType, cell: Cell, facing = 0): void {
  must(s, { type: "placeModule", module, cell });
  for (let i = 0; i < facing; i++) must(s, { type: "rotateModule", cell, turn: "clockwise" });
}

describe("Regen ×4", () => {
  it("sits on one ring-3 Gneiss that ring-2 cells border", () => {
    const wall = regenWall();
    expect(wallOf(wall).kind).toBe("gneiss");
    expect(ring(wall)).toBe(3);
    expect(neighbours(wall).some((n) => ring(n) === 2)).toBe(true);
  });

  it("reads a Gneiss's regen four times over: 2 000/s", () => {
    const { s, wall } = demo();
    expect(cellKind(s.game.board, wall)).toBe("wall");
    expect(wallRateAt(s.game.rates, wall).regen.toNumber()).toBe(2000);
  });

  it("reads 1 000/s with a Maul striking it", () => {
    const { s, wall, maul, feeder, facing } = demo();
    place(s, "maul", maul, facing);
    place(s, "flywheel", feeder);
    must(s, { type: "patchCable", cable: "patch", source: feeder, target: maul });
    const rate = wallRateAt(s.game.rates, wall);
    expect(rate.damage.toNumber()).toBeGreaterThan(0);
    expect(rate.regen.toNumber()).toBe(1000);
  });

  it("an unstruck Maul halves nothing: an unfed Maul leaves it at 2 000/s", () => {
    const { s, wall, maul, facing } = demo();
    place(s, "maul", maul, facing);
    expect(wallRateAt(s.game.rates, wall).regen.toNumber()).toBe(2000);
  });

  it("heals a wounded wall at the quadrupled rate while nothing fights it", () => {
    const { s, wall } = demo();
    woundWall(s, wall, 1e7);
    giveHabit(s, "Piano", "engineer");
    begin(s, null, 0);
    advanceIn(s, 10, "flow");
    expect(wallHp(s.game.board, wall).toNumber()).toBeCloseTo(1e7 + 20_000, 6);
  });

  it("leaves a plain Gneiss at 500/s", () => {
    const { s } = demo();
    const plain = lifetimeCells().find((c) => wallAt(c)?.kind === "gneiss" && wallAt(c)?.modifier === null)!;
    expect(wallRateAt(s.game.rates, plain).regen.toNumber()).toBe(500);
  });
});

import { describe, expect, it } from "vitest";
import { advanceIn, applyIn, begin, fresh, giveHabit, openRoadie, ownCells, woundWall } from "./fixtures";
import { lifetimeCells, neighbours, ring, sameCell, type Cell } from "./hex";
import { wallAt, wallOf } from "./map";
import { wallRateAt } from "./rates";
import { cellKind, wallHp } from "./board";
import type { GameState, ModuleType } from "./types";

// `Twinned` (spec 07 addendum, issue #85), through the GameState seam: two
// touching Gneisses share one HP pool, the sum of both. Damage to either
// comes off the pool. The pool regenerates by each wall's regen, but only
// from a wall that took no damage that second. Each wall keeps its own
// pressure, and a Maul or a Filter acts on the wall it faces. When the
// pool empties, both cells are conquered at once.

const HOUR = 3600;
const A = { q: 3, r: -2 };
const B = { q: 3, r: -1 };
// The ring-2 Schist bordering both twins, where the Pulse stands, and the
// ring-2 cells beside it that feed it.
const BOTH = { q: 2, r: -1 };
const FEED = { q: 1, r: -1 };
// The ring-2 Flint (2,0) borders B only. (The Flint (2,−2), which borders
// A only, sits beside the No cables wall, so no Patch reaches it.)
const BESIDE_B = { q: 2, r: 0 };

function must(s: GameState, action: Parameters<typeof applyIn>[1]): void {
  const done = applyIn(s, action);
  if (!done.ok) throw new Error(`fixture ${action.type} failed: ${done.reason}`);
}

function place(s: GameState, module: ModuleType, cell: Cell, facing = 0): void {
  must(s, { type: "placeModule", module, cell });
  for (let i = 0; i < facing; i++) must(s, { type: "rotateModule", cell, turn: "clockwise" });
}

function facingFrom(from: Cell, to: Cell): number {
  const n = neighbours(from).findIndex((c) => sameCell(c, to));
  if (n === -1) throw new Error("not neighbours");
  return n;
}

// Demo, Roadie at 12 h (the Maul and Pulse have arrived), Producer at
// 4 h, an empty board, and the stand's cells owned.
function demo(): GameState {
  const s = fresh();
  openRoadie(s);
  s.game.board.arc = "demo";
  s.records.classCredit.roadie = 12 * HOUR;
  s.records.classCredit.producer = 4 * HOUR;
  for (const p of [...s.game.board.placements]) must(s, { type: "removeModule", cell: p.cell });
  ownCells(s, [BOTH, FEED, BESIDE_B]);
  return s;
}

// A fed Arm on `cell`: a Flywheel on `feeder` patched into it.
function fedArm(s: GameState, arm: ModuleType, cell: Cell, feeder: Cell, faces?: Cell): void {
  place(s, arm, cell, faces ? facingFrom(cell, faces) : 0);
  place(s, "flywheel", feeder);
  must(s, { type: "patchCable", cable: "patch", source: feeder, target: cell });
}

const rateOf = (s: GameState, cell: Cell) => wallRateAt(s.game.rates, cell);

function flow(s: GameState, seconds: number): void {
  giveHabit(s, "Piano", "engineer");
  begin(s, null, 0);
  advanceIn(s, seconds, "flow");
}

describe("Twinned", () => {
  it("sits on the touching ring-3 Gneisses (3,−2) and (3,−1), which the ring-2 Schist (2,−1) borders", () => {
    const cells = lifetimeCells().filter((c) => wallAt(c)?.modifier === "twinned");
    expect(cells).toEqual([A, B]);
    for (const c of cells) {
      expect(wallOf(c).kind).toBe("gneiss");
      expect(ring(c)).toBe(3);
      expect(neighbours(c).some((n) => sameCell(n, BOTH))).toBe(true);
    }
    expect(neighbours(A).some((n) => sameCell(n, B))).toBe(true);
  });

  it("reads one pool of both walls' HP, 6e7, from either cell", () => {
    const s = demo();
    expect(wallHp(s.game.board, A).toNumber()).toBe(6e7);
    expect(wallHp(s.game.board, B).toNumber()).toBe(6e7);
    expect(rateOf(s, A).full.toNumber()).toBe(6e7);
    expect(rateOf(s, B).full.toNumber()).toBe(6e7);
  });

  it("regenerates the pool by both walls' regen while nothing fights either: 1 000/s", () => {
    const s = demo();
    expect(rateOf(s, A).regen.toNumber()).toBe(1000);
    woundWall(s, A, 1e7);
    expect(wallHp(s.game.board, B).toNumber()).toBe(1e7);
    flow(s, 10);
    expect(wallHp(s.game.board, A).toNumber()).toBeCloseTo(1e7 + 10_000, 6);
    expect(wallHp(s.game.board, B).toNumber()).toBeCloseTo(1e7 + 10_000, 6);
  });

  it("takes damage to either wall off the pool, regen counting only from the wall that took none", () => {
    const s = demo();
    fedArm(s, "blade", BESIDE_B, { q: 1, r: 0 }, B);
    const damage = rateOf(s, B).damage.toNumber();
    expect(damage).toBeGreaterThan(0);
    expect(rateOf(s, A).damage.toNumber()).toBe(0);
    // B took damage, so only A's 500/s counts, read from either twin.
    expect(rateOf(s, B).net.toNumber()).toBeCloseTo(damage - 500, 6);
    expect(rateOf(s, A).net.toNumber()).toBeCloseTo(damage - 500, 6);
    woundWall(s, A, 1e7);
    flow(s, 10);
    expect(wallHp(s.game.board, B).toNumber()).toBeCloseTo(1e7 - 10 * (damage - 500), 3);
  });

  it("stops the whole pool's regen when a Pulse bordering both strikes them", () => {
    const s = demo();
    fedArm(s, "pulse", BOTH, FEED);
    const [a, b] = [rateOf(s, A), rateOf(s, B)];
    expect(a.damage.toNumber()).toBeGreaterThan(0);
    expect(b.damage.toNumber()).toBeCloseTo(a.damage.toNumber(), 9);
    expect(a.regen.toNumber()).toBe(0);
    expect(a.net.toNumber()).toBeCloseTo(2 * a.damage.toNumber(), 6);
    expect(b.net.toNumber()).toBeCloseTo(a.net.toNumber(), 6);
  });

  it("keeps each wall's own pressure", () => {
    const s = demo();
    expect(rateOf(s, A).pressure).toBe(0.15);
    expect(rateOf(s, B).pressure).toBe(0.15);
  });

  it("lets a Maul halve only the wall it faces: the other wall's regen counts in full", () => {
    const s = demo();
    fedArm(s, "maul", BESIDE_B, { q: 1, r: 0 }, B);
    const damage = rateOf(s, B).damage.toNumber();
    expect(damage).toBeGreaterThan(0);
    expect(rateOf(s, B).net.toNumber()).toBeCloseTo(damage - 500, 6);
  });

  it("conquers both cells at once when the pool empties", () => {
    const s = demo();
    fedArm(s, "pulse", BOTH, FEED);
    const net = rateOf(s, A).net.toNumber();
    woundWall(s, A, net * 5);
    flow(s, 10);
    expect(cellKind(s.game.board, A)).toBe("open");
    expect(cellKind(s.game.board, B)).toBe("open");
    expect(s.game.board.walls.some((w) => sameCell(w.cell, A) || sameCell(w.cell, B))).toBe(false);
  });

  it("tallies the fall as one conquest", () => {
    const s = demo();
    fedArm(s, "pulse", BOTH, FEED);
    const net = rateOf(s, A).net.toNumber();
    woundWall(s, A, net * 5);
    flow(s, 10);
    const conquered = s.game.session!.walls.filter((w) => w.conquered);
    expect(conquered).toHaveLength(1);
  });
});

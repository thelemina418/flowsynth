import { describe, expect, it } from "vitest";
import { apply, type Action } from "./apply";
import { applyIn, fresh, openRoadie, ownCells } from "./fixtures";
import { lifetimeCells, neighbours, ring, sameCell, type Cell } from "./hex";
import { wallAt, wallOf } from "./map";
import { wallRateAt } from "./rates";
import { deserialize, serialize } from "./save";
import { cloneState } from "./state";
import type { GameState, ModuleType } from "./types";

// `No cables` (spec 07 addendum, issue #84), through the GameState seam:
// no cable leg may end on it or on a cell bordering it. Reach, copies and
// a Striker's adjacency feed still work. A refused patch or re-aim reads
// `No cable ends beside this wall.`, and a saved cable it refuses is
// dropped on load.

const HOUR = 3600;
const REFUSED = "No cable ends beside this wall.";
// The wall, the ring-2 Schist beside it (where the Striker stands), and
// the opening cells that border that Schist (its feeders), two cells off
// the wall.
const WALL = { q: 2, r: -3 };
const BESIDE = { q: 1, r: -2 };
const FEEDER = { q: 1, r: -1 };
const FEEDER2 = { q: 0, r: -1 };
// From BESIDE the wall is NE (DIRECTIONS index 0).
const NE = 0;

function must(s: GameState, action: Action): void {
  const done = applyIn(s, action);
  if (!done.ok) throw new Error(`fixture ${action.type} failed: ${done.reason}`);
}

function place(s: GameState, module: ModuleType, cell: Cell, facing = 0): void {
  must(s, { type: "placeModule", module, cell });
  for (let i = 0; i < facing; i++) must(s, { type: "rotateModule", cell, turn: "clockwise" });
}

function refusal(s: GameState, action: Action): string | undefined {
  const before = cloneState(s);
  const done = apply(s, action);
  expect(done.ok).toBe(false);
  expect(done.state).toBe(s);
  expect(s).toEqual(before);
  return done.reason;
}

// Demo, Roadie at 12 h (the Striker has arrived), Producer at 17 h (the
// Mult and Inverter have), an empty board, and the Schist beside the
// wall owned.
function demo(): GameState {
  const s = fresh();
  openRoadie(s);
  s.game.board.arc = "demo";
  s.records.classCredit.roadie = 12 * HOUR;
  s.records.classCredit.producer = 17 * HOUR;
  for (const p of [...s.game.board.placements]) must(s, { type: "removeModule", cell: p.cell });
  ownCells(s, [BESIDE]);
  return s;
}

const damageOn = (s: GameState, cell: Cell) => wallRateAt(s.game.rates, cell).damage.toNumber();

describe("No cables", () => {
  it("sits on the ring-3 Gneiss (2,−3), which the ring-2 Schist (1,−2) borders, beside the opening cells", () => {
    expect(lifetimeCells().filter((c) => wallAt(c)?.modifier === "noCables")).toEqual([WALL]);
    expect(wallOf(WALL).kind).toBe("gneiss");
    expect(ring(WALL)).toBe(3);
    expect(wallOf(BESIDE).kind).toBe("schist");
    expect(neighbours(WALL).some((n) => sameCell(n, BESIDE))).toBe(true);
    expect(neighbours(BESIDE).some((n) => sameCell(n, FEEDER))).toBe(true);
  });

  it("refuses a Patch or an Inverter ending on it", () => {
    for (const cable of ["patch", "inverter"] as const) {
      const s = demo();
      place(s, "flywheel", FEEDER);
      expect(refusal(s, { type: "patchCable", cable, source: FEEDER, target: WALL })).toBe(REFUSED);
    }
  });

  it("refuses a Patch ending on a cell bordering it, and a Mult with either leg there", () => {
    const s = demo();
    place(s, "flywheel", FEEDER);
    place(s, "blade", BESIDE, NE);
    expect(refusal(s, { type: "patchCable", cable: "patch", source: FEEDER, target: BESIDE })).toBe(REFUSED);
    expect(refusal(s, { type: "patchCable", cable: "mult", source: FEEDER, target: { q: 0, r: 0 }, second: BESIDE })).toBe(REFUSED);
  });

  it("refuses a re-aim onto a cell bordering it", () => {
    const s = demo();
    place(s, "flywheel", FEEDER);
    place(s, "sine", FEEDER2);
    must(s, { type: "patchCable", cable: "patch", source: FEEDER, target: FEEDER2 });
    expect(refusal(s, { type: "repatchCable", source: FEEDER, target: BESIDE })).toBe(REFUSED);
  });

  it("leaves a Patch two cells off it alone", () => {
    const s = demo();
    place(s, "flywheel", FEEDER);
    place(s, "sine", FEEDER2);
    expect(applyIn(s, { type: "patchCable", cable: "patch", source: FEEDER, target: FEEDER2 }).ok).toBe(true);
  });

  it("takes a Striker's adjacency feed and its feeders' reach in full", () => {
    const s = demo();
    place(s, "striker", BESIDE, NE);
    place(s, "flywheel", FEEDER);
    place(s, "flywheel", FEEDER2);
    const striker = s.game.rates.arms.find((a) => sameCell(a.cell, BESIDE))!;
    expect(striker.role).toBe("strike");
    expect(damageOn(s, WALL)).toBeGreaterThan(0);
    // Each Flywheel at Producer 17 h puts out 2.7: fed twice in full (5.4)
    // plus what its reach delivers, × 6.
    expect(damageOn(s, WALL)).toBeGreaterThanOrEqual(6 * 5.4);
  });

  it("stops refusing once conquered, and refuses nothing while its ring is dark", () => {
    const conquered = demo();
    place(conquered, "flywheel", FEEDER);
    ownCells(conquered, [WALL]);
    place(conquered, "sine", WALL);
    expect(applyIn(conquered, { type: "patchCable", cable: "patch", source: FEEDER, target: BESIDE }).ok).toBe(true);
    const sketch = demo();
    sketch.game.board.arc = "sketch";
    place(sketch, "flywheel", FEEDER);
    place(sketch, "sine", BESIDE);
    expect(applyIn(sketch, { type: "patchCable", cable: "patch", source: FEEDER, target: BESIDE }).ok).toBe(true);
  });

  it("drops a saved cable it refuses on load, keeping the others", () => {
    const s = demo();
    place(s, "flywheel", FEEDER);
    place(s, "sine", BESIDE);
    place(s, "flywheel", FEEDER2);
    place(s, "sine", { q: 0, r: 0 });
    must(s, { type: "patchCable", cable: "patch", source: FEEDER2, target: { q: 0, r: 0 } });
    const file = JSON.parse(serialize(s, 1_000));
    file.state.game.board.cables = [...file.state.game.board.cables, { type: "patch", source: FEEDER, target: BESIDE }];
    const loaded = deserialize(JSON.stringify(file));
    expect(loaded.error).toBeUndefined();
    expect(loaded.state).toEqual(s);
  });
});

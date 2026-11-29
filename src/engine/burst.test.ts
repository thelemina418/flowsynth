import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { applyIn, fresh, openRoadie, ownCells, woundWall } from "./fixtures";
import { grantsOf } from "./levels";
import { wallRateAt } from "./rates";
import { deserialize, serialize } from "./save";
import { entriesOf } from "./encyclopedia";
import type { Cell } from "./hex";
import type { GameState, LoopRate, ModuleType, StrikeRate } from "./types";

// The Corundum burst (spec chunk 08, issue #102), through the GameState
// seam: any Corundum cell open brings +1 of each craft's allowance, the
// Ram and the Looper, derived and never stored. Roadie open leaves O,
// (1,−1), (1,0), (0,1), (−1,1) and (0,−1) open around the Basalt (−1,0),
// regen 1/s.

const HOUR = 3600;
const O = { q: 0, r: 0 };
const N = { q: 0, r: -1 };
const SW = { q: -1, r: 1 };
const NE = { q: 1, r: -1 };
const SE = { q: 0, r: 1 };
const E = { q: 1, r: 0 };
const BASALT = { q: -1, r: 0 };
const CORUNDUM = { q: 4, r: 0 };
const SECOND_CORUNDUM = { q: 0, r: -4 };

function must(s: GameState, action: Parameters<typeof applyIn>[1]): void {
  const done = applyIn(s, action);
  if (!done.ok) throw new Error(`fixture ${action.type} failed: ${done.reason}`);
}

function place(s: GameState, module: ModuleType, cell: Cell, facing = 0): void {
  must(s, { type: "placeModule", module, cell });
  for (let i = 0; i < facing; i++) must(s, { type: "rotateModule", cell, turn: "clockwise" });
}

const same = (a: Cell, b: Cell) => a.q === b.q && a.r === b.r;

// Every class open, Roadie at 12 h (the Maul has arrived), Producer at
// 4 h (a Flywheel makes 1.4 charge/s, a Pulsewell 0.5 to each neighbour,
// 3 Modulator allowance), an empty board, and no Corundum yet.
function record(): GameState {
  const s = fresh();
  openRoadie(s);
  s.game.openClasses.push("mixer");
  s.records.classCredit.roadie = 12 * HOUR;
  s.records.classCredit.producer = 4 * HOUR;
  for (const p of [...s.game.board.placements]) must(s, { type: "removeModule", cell: p.cell });
  return s;
}

function burst(): GameState {
  const s = record();
  ownCells(s, [CORUNDUM]);
  return s;
}

function armAt(s: GameState, cell: Cell): StrikeRate {
  const arm = s.game.rates.arms.find((a) => same(a.cell, cell));
  if (!arm || arm.role !== "strike") throw new Error("expected a striking Arm");
  return arm;
}

function loopAt(s: GameState, cell: Cell): LoopRate {
  const effect = s.game.rates.effects.find((e) => same(e.cell, cell));
  if (!effect || effect.role !== "loop") throw new Error("expected a Looper");
  return effect;
}

describe("the burst", () => {
  it("comes with the first Corundum open: the Ram, the Looper and +1 of each allowance", () => {
    const s = record();
    const before = grantsOf(s);
    expect(before.arrived).not.toContain("ram");
    expect(before.arrived).not.toContain("looper");
    ownCells(s, [CORUNDUM]);
    const after = grantsOf(s);
    expect(after.allowance).toEqual({
      oscillator: before.allowance.oscillator + 1,
      modulator: before.allowance.modulator + 1,
      arm: before.allowance.arm + 1,
      effect: before.allowance.effect + 1,
    });
    // After every threshold, in class order: last in arrival order.
    expect(after.arrived.slice(-2)).toEqual(["looper", "ram"]);
    expect(after.cableAllowance).toBe(before.cableAllowance);
    expect(after.syncAllowance).toBe(before.syncAllowance);
  });

  it("happens once: a second Corundum adds nothing", () => {
    const s = burst();
    const once = grantsOf(s);
    ownCells(s, [SECOND_CORUNDUM]);
    expect(grantsOf(s)).toEqual(once);
  });

  it("grants a class's part only while that class is open", () => {
    const s = fresh();
    ownCells(s, [CORUNDUM]);
    const grants = grantsOf(s);
    expect(grants.arrived).not.toContain("ram");
    expect(grants.arrived).not.toContain("looper");
    expect(grants.allowance.arm).toBe(0);
    expect(grants.allowance.effect).toBe(0);
    expect(grants.allowance.oscillator).toBe(3);
  });

  it("reveals the Ram's and the Looper's entries together, each unseen", () => {
    const s = record();
    place(s, "pulsewell", O);
    expect(s.game.encyclopedia.revealed).not.toContain("ram");
    expect(s.game.encyclopedia.revealed).not.toContain("looper");
    ownCells(s, [CORUNDUM]);
    // The next commit reveals both.
    must(s, { type: "removeModule", cell: O });
    expect(s.game.encyclopedia.revealed).toEqual(expect.arrayContaining(["ram", "looper"]));
    expect(s.game.encyclopedia.seen).not.toContain("ram");
    expect(s.game.encyclopedia.seen).not.toContain("looper");
    const ids = entriesOf(s).map((e) => e.id);
    expect(ids.indexOf("looper") - ids.indexOf("ram")).toBe(1);
    // One effect line (the copy rule).
    expect(entriesOf(s).find((e) => e.id === "ram")!.lines).toEqual(["Arm · 60 × charge received to the wall it faces · that wall regenerates nothing", "Arrives with the first Corundum"]);
  });
});

// A Pulsewell on O feeds 0.5 charge/s to each Arm beside it.
describe("the Ram", () => {
  it("deals 60 × charge received to the wall it faces, and that wall regenerates nothing", () => {
    const s = burst();
    place(s, "pulsewell", O);
    place(s, "ram", N, 3);
    const ram = armAt(s, N);
    expect(ram.struck.map((w) => w.cell)).toEqual([BASALT]);
    expect(ram.damage.toNumber()).toBeCloseTo(30, 9);
    expect(ram.stops).toBe(true);
    expect(ram.halves).toBe(false);
    const wall = wallRateAt(s.game.rates, BASALT);
    expect(wall.regen.toNumber()).toBe(0);
    expect(wall.net.toNumber()).toBeCloseTo(30, 9);
  });

  it("stops it once however many Rams strike it", () => {
    const s = burst();
    place(s, "pulsewell", O);
    place(s, "ram", N, 3);
    place(s, "ram", SW, 5);
    const wall = wallRateAt(s.game.rates, BASALT);
    expect(wall.damage.toNumber()).toBeCloseTo(60, 9);
    expect(wall.regen.toNumber()).toBe(0);
    expect(wall.net.toNumber()).toBeCloseTo(60, 9);
  });

  it("beats a Maul's halving", () => {
    const s = burst();
    place(s, "pulsewell", O);
    place(s, "ram", N, 3);
    place(s, "maul", SW, 5);
    expect(armAt(s, SW).halves).toBe(true);
    const wall = wallRateAt(s.game.rates, BASALT);
    expect(wall.regen.toNumber()).toBe(0);
    expect(wall.net.toNumber()).toBeCloseTo(30 + 12.5, 9);
  });

  it("retargeted in Record (issue #101), it stops the wall it strikes", () => {
    const s = burst();
    s.game.board.arc = "record";
    woundWall(s, BASALT, 1);
    place(s, "pulsewell", O);
    // Facing the Pulsewell: no wall there, so it strikes its weakest wall.
    place(s, "ram", N, 2);
    const ram = armAt(s, N);
    expect(ram.retargeted).toBe(true);
    expect(ram.struck.map((w) => w.cell)).toEqual([BASALT]);
    expect(ram.stops).toBe(true);
    expect(wallRateAt(s.game.rates, BASALT).regen.toNumber()).toBe(0);
  });

  it("dealing nothing, it stops nothing", () => {
    const s = burst();
    place(s, "ram", N, 3);
    expect(armAt(s, N).stops).toBe(false);
    expect(wallRateAt(s.game.rates, BASALT).regen.toNumber()).toBe(1);
  });
});

// A Looper on O facing SE lands on (2,0), owned for the test.
describe("the Looper", () => {
  const LANDING = { q: 2, r: 0 };

  it("copies every modulator beside it onto the cell 2 steps ahead, as charge", () => {
    const s = burst();
    ownCells(s, [LANDING]);
    place(s, "triangle", LANDING);
    // Facing NE, none of the three Flywheels reaches (2,0).
    place(s, "flywheel", SE);
    place(s, "flywheel", NE);
    place(s, "flywheel", SW);
    place(s, "looper", O, 1);
    const loop = loopAt(s, O);
    expect(loop.landing).toEqual(LANDING);
    expect(loop.from).toEqual(["flywheel", "flywheel", "flywheel"]);
    expect(loop.copy.toNumber()).toBeCloseTo(4.2, 9);
    const triangle = s.game.rates.oscillators.find((o) => same(o.cell, LANDING))!;
    expect(triangle.chargeReceived.toNumber()).toBeCloseTo(4.2, 9);
  });

  it("copies nothing with no modulator beside it", () => {
    const s = burst();
    place(s, "looper", O, 1);
    const loop = loopAt(s, O);
    expect(loop.from).toEqual([]);
    expect(loop.copy.toNumber()).toBe(0);
  });

  it("never copies a copy: a Looper beside another's landing copies nothing", () => {
    const s = burst();
    ownCells(s, [LANDING, { q: 2, r: 1 }]);
    place(s, "flywheel", NE);
    place(s, "looper", O, 1);
    // Its field holds the first Looper's landing (2,0) and the Looper's
    // own neighbour (1,0), both empty of modulators.
    place(s, "looper", { q: 2, r: 1 }, 0);
    expect(loopAt(s, O).copy.toNumber()).toBeCloseTo(1.4, 9);
    expect(loopAt(s, { q: 2, r: 1 }).from).toEqual([]);
  });

  it("offers no lift: what it copies keeps its own output", () => {
    const s = burst();
    place(s, "flywheel", NE);
    const alone = s.game.rates.modulators[0]!.output.toNumber();
    place(s, "looper", O, 1);
    expect(s.game.rates.modulators[0]!.output.toNumber()).toBe(alone);
  });
});

describe("a save with a Corundum open", () => {
  it("loads with the burst, and a placed Looper and Ram survive", () => {
    const s = burst();
    place(s, "pulsewell", O);
    place(s, "ram", N, 3);
    place(s, "looper", E, 1);
    const loaded = deserialize(serialize(s, 0));
    expect(loaded.error).toBeUndefined();
    const board = loaded.state!.game.board;
    expect(board.placements.map((p) => p.module).sort()).toEqual(["looper", "pulsewell", "ram"]);
    expect(grantsOf(loaded.state!).arrived).toEqual(grantsOf(s).arrived);
    expect(wallRateAt(loaded.state!.game.rates, BASALT).regen.toNumber()).toBe(0);
  });

  // The genuine chunk-07 fixture with a Corundum cell added to its owned
  // cells and a Looper placed, as a chunk-07 save that had reached one would
  // read.
  it("a chunk-07 fixture with a Corundum owned has the burst on load", () => {
    const fixture = JSON.parse(readFileSync(new URL("./fixtures/saves/v16-chunk07.json", import.meta.url), "utf8"));
    // The Looper stands on the cell beside the Corundum, owned with it.
    const beside = { q: 3, r: 0 };
    fixture.state.game.board.open.push(CORUNDUM, beside);
    fixture.state.game.board.placements.push({ cell: beside, module: "looper", facing: 0 });
    const loaded = deserialize(JSON.stringify(fixture));
    expect(loaded.error).toBeUndefined();
    const state = loaded.state!;
    expect(grantsOf(state).arrived).toEqual(expect.arrayContaining(["ram", "looper"]));
    expect(state.game.board.placements.some((p) => p.module === "looper")).toBe(true);
    expect(state.game.encyclopedia.revealed).toEqual(expect.arrayContaining(["ram", "looper"]));
  });
});

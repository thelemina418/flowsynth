import { describe, expect, it } from "vitest";
import { boardCells, cellKind } from "./board";
import { recordBegun } from "./era";
import { advanceIn, applyIn, begin, fresh, giveHabit, ownCells, woundWall } from "./fixtures";
import { goalOf } from "./goal";
import { ring, type Cell } from "./hex";
import { D } from "./num";
import { deserialize, serialize } from "./save";
import { cloneState } from "./state";
import type { GameState } from "./types";

// Record begins (spec chunk 08, issue #92): the first Obsidian's conquest
// moves the board from Demo into Record, lighting ring 4, inside the
// conquest step (mid-flow included). Later conquests and prestiges leave
// the arc alone, and ring 5 stays dark.

const O = { q: 0, r: 0 };
const OBSIDIAN = { q: 0, r: 3 };


function must(s: GameState, action: Parameters<typeof applyIn>[1]): void {
  const done = applyIn(s, action);
  if (!done.ok) throw new Error(`fixture ${action.type} failed: ${done.reason}`);
}

function prestigeNow(s: GameState): void {
  s.game.eraNous = D(1e6);
  must(s, { type: "prestige" });
}

// Demo, with the cells from the centre to the Obsidian (0,3) owned.
function demo(): GameState {
  const s = fresh();
  prestigeNow(s);
  ownCells(s, [{ q: 0, r: 1 }, { q: 0, r: 2 }]);
  return s;
}

// A Flywheel at the centre, its channel high enough to beat the wall's
// regen, patched into `wall` worn to 1 HP; then 100 s of Engineer flow.
function prepare(s: GameState, wall: Cell): void {
  woundWall(s, wall, 1);
  s.game.console.channels.flywheel = 400;
  if (!s.game.board.placements.some((p) => p.module === "flywheel")) must(s, { type: "placeModule", module: "flywheel", cell: O });
  if (s.game.board.cables.length > 0) must(s, { type: "unplugCable", source: O });
  must(s, { type: "patchCable", cable: "patch", source: O, target: wall });
  if (!s.records.habits.some((h) => h.habitClass === "engineer")) giveHabit(s, "Piano", "engineer");
}

function flow(s: GameState, wall: Cell): void {
  begin(s, null, 0);
  advanceIn(s, 100, "flow");
  if (cellKind(s.game.board, wall) !== "open") throw new Error("fixture conquest failed");
}

function conquer(s: GameState, wall: Cell): void {
  prepare(s, wall);
  flow(s, wall);
}

const kindsOfRing = (s: GameState, n: number) => new Set(boardCells(s.game.board).filter((c) => ring(c.cell) === n).map((c) => c.kind));

describe("the first Obsidian's conquest", () => {
  it("sets Record mid-flow and lights ring 4; ring 5 stays dark", () => {
    const s = demo();
    expect(recordBegun(s)).toBe(false);
    expect(kindsOfRing(s, 4)).toEqual(new Set(["dark"]));
    conquer(s, OBSIDIAN);
    expect(s.game.mode).toBe("flow");
    expect(s.game.board.arc).toBe("record");
    expect(recordBegun(s)).toBe(true);
    expect(kindsOfRing(s, 4)).toEqual(new Set(["wall"]));
    expect(kindsOfRing(s, 5)).toEqual(new Set(["dark"]));
  });

  it("changes nothing else on the board than the cell it opens and the arc", () => {
    const s = demo();
    prepare(s, OBSIDIAN);
    const before = cloneState(s).game.board;
    flow(s, OBSIDIAN);
    const after = s.game.board;
    expect(after.arc).toBe("record");
    expect(after.open).toEqual([...before.open, OBSIDIAN]);
    expect({ ...after, arc: before.arc, open: before.open }).toEqual({ ...before, walls: before.walls.filter((w) => w.cell.q !== OBSIDIAN.q || w.cell.r !== OBSIDIAN.r) });
  });

  it("lets ring-4 walls press on the ring-3 cells bordering them, in the same recompute", () => {
    const s = demo();
    // Around the Obsidian only the Corundum (0,4) is left standing: 40%.
    ownCells(s, [{ q: -1, r: 3 }, { q: 1, r: 2 }, { q: 1, r: 3 }, { q: -1, r: 4 }]);
    conquer(s, OBSIDIAN);
    must(s, { type: "endSession", now: 100 });
    must(s, { type: "dismissSummary" });
    must(s, { type: "unplugCable", source: O });
    must(s, { type: "removeModule", cell: O });
    must(s, { type: "placeModule", module: "sine", cell: OBSIDIAN });
    const sine = s.game.rates.oscillators.find((o) => o.cell.q === OBSIDIAN.q && o.cell.r === OBSIDIAN.r)!;
    expect(sine.pressure.toNumber()).toBeCloseTo(0.4, 12);
  });

  it("a conquest of something other than an Obsidian leaves Demo alone", () => {
    const s = demo();
    conquer(s, { q: 1, r: 2 });
    expect(s.game.board.arc).toBe("demo");
  });

  it("a later conquest and a later prestige leave the arc at Record", () => {
    const s = demo();
    conquer(s, OBSIDIAN);
    must(s, { type: "endSession", now: 100 });
    must(s, { type: "dismissSummary" });
    conquer(s, { q: 1, r: 2 });
    expect(s.game.board.arc).toBe("record");
    must(s, { type: "endSession", now: 100 });
    must(s, { type: "dismissSummary" });
    prestigeNow(s);
    expect(s.game.board.arc).toBe("record");
    expect(kindsOfRing(s, 5)).toEqual(new Set(["dark"]));
  });
});

describe("the Record Goal", () => {
  function record(): GameState {
    const s = fresh();
    s.game.board.arc = "record";
    return s;
  }

  it("names Conquer Granite, Quartz, Corundum in turn, then nothing", () => {
    const s = record();
    expect(goalOf(s)).toBe("Conquer Granite");
    ownCells(s, [{ q: 3, r: 1 }]); // a `Pressure ×2` Granite counts
    expect(goalOf(s)).toBe("Conquer Quartz");
    ownCells(s, [{ q: -2, r: -2 }]);
    expect(goalOf(s)).toBe("Conquer Corundum");
    ownCells(s, [{ q: 4, r: 0 }]);
    expect(goalOf(s)).toBeNull();
  });

  it("puts Prestige ahead of Conquer Granite whenever an era can end", () => {
    const s = record();
    s.game.eraNous = D(1e6);
    expect(goalOf(s)).toBe("Prestige");
    ownCells(s, [{ q: 3, r: 1 }, { q: -2, r: -2 }, { q: 4, r: 0 }]);
    expect(goalOf(s)).toBe("Prestige");
  });

  it("a Corundum alone does not finish Conquer Granite", () => {
    const s = record();
    ownCells(s, [{ q: 4, r: 0 }]);
    expect(goalOf(s)).toBe("Conquer Granite");
  });
});

describe("a save with an Obsidian open", () => {
  function reload(s: GameState, arc?: string): GameState {
    const file = JSON.parse(serialize(s, 1_000));
    if (arc === undefined) delete file.state.game.board.arc;
    else file.state.game.board.arc = arc;
    return deserialize(JSON.stringify(file)).state!;
  }

  function withObsidian(): GameState {
    const s = demo();
    ownCells(s, [OBSIDIAN]);
    return s;
  }

  it("written in Demo loads in Record, keeping a ring-4 wall's HP", () => {
    const s = withObsidian();
    s.game.board.arc = "record";
    woundWall(s, { q: 0, r: 4 }, 1e10);
    const loaded = reload(s, "demo");
    expect(loaded.game.board.arc).toBe("record");
    expect(loaded.game.board.walls).toEqual(s.game.board.walls);
  });

  it("written with no arc but a prestige loads in Record", () => {
    expect(reload(withObsidian()).game.board.arc).toBe("record");
  });

  it("an Obsidian with no prestige still loads in Sketch", () => {
    const s = fresh();
    ownCells(s, [{ q: 0, r: 1 }, { q: 0, r: 2 }, OBSIDIAN]);
    expect(reload(s, "sketch").game.board.arc).toBe("sketch");
  });
});

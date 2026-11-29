import { describe, expect, it } from "vitest";
import { cellKind } from "./board";
import { advanceIn, applyIn, begin, fresh, giveHabit, openRoadie, ownCells, woundWall } from "./fixtures";
import { busFaders, channelFaders, costOf, faderKey, faderName } from "./console";
import { ENTRIES, entriesOf, hasUnseen, isSeen } from "./encyclopedia";
import { grantsOf } from "./levels";
import { SCHIST_CELL } from "./map";
import { deserialize, serialize } from "./save";
import type { Cell } from "./hex";
import type { GameState } from "./types";

// Mixer opens (spec chunk 07, issue #68), through the GameState seam: the
// conquest that makes the marked Schist (−2,1) an open cell opens Mixer,
// once.

const HOUR = 3600;
const O = { q: 0, r: 0 };
const SHALE = { q: -1, r: 1 };

function must(s: GameState, action: Parameters<typeof applyIn>[1]): void {
  const done = applyIn(s, action);
  if (!done.ok) throw new Error(`fixture ${action.type} failed: ${done.reason}`);
}

// A Flywheel at the centre, its channel at level 40 (×45 output, past
// Schist's regen of 15), patched into `wall` worn to 1 HP; then 100 s of
// Engineer flow, and the session ended and dismissed.
function conquer(s: GameState, wall: Cell): void {
  woundWall(s, wall, 1);
  s.game.console.channels.flywheel = 40;
  if (!s.game.board.placements.some((p) => p.module === "flywheel")) must(s, { type: "placeModule", module: "flywheel", cell: O });
  if (s.game.board.cables.length > 0) must(s, { type: "unplugCable", source: O });
  must(s, { type: "patchCable", cable: "patch", source: O, target: wall });
  if (!s.records.habits.some((h) => h.habitClass === "engineer")) giveHabit(s, "Piano", "engineer");
  begin(s, null, 0);
  advanceIn(s, 100, "flow");
  if (cellKind(s.game.board, wall) !== "open") throw new Error("fixture conquest failed");
  must(s, { type: "endSession", now: 100 });
  must(s, { type: "dismissSummary" });
}

describe("Mixer opens", () => {
  it("conquering the marked Schist opens Mixer, exactly once", () => {
    const s = fresh();
    ownCells(s, [SHALE]);
    expect(s.game.openClasses).not.toContain("mixer");
    conquer(s, SCHIST_CELL);
    expect(s.game.openClasses.filter((c) => c === "mixer")).toEqual(["mixer"]);
    // A later conquest leaves it open, once.
    conquer(s, { q: -1, r: 0 });
    expect(s.game.openClasses.filter((c) => c === "mixer")).toEqual(["mixer"]);
  });

  it("conquering another Schist doesn't", () => {
    const s = fresh();
    ownCells(s, [SHALE]);
    conquer(s, { q: -1, r: 2 });
    expect(s.game.openClasses).not.toContain("mixer");
  });
});

// Mixer open, as the marked Schist's conquest leaves it.
function mixerOpen(): GameState {
  const s = fresh();
  ownCells(s, [SHALE, SCHIST_CELL]);
  s.game.openClasses.push("mixer");
  return s;
}

describe("the Mixer ladder", () => {
  it("grants nothing while Mixer is closed", () => {
    const s = fresh();
    s.records.classCredit.mixer = 100 * HOUR;
    expect(grantsOf(s).arrived).not.toContain("reverb");
    expect(grantsOf(s).allowance.effect).toBe(0);
  });

  it("brings the Reverb and 1 Effect allowance at Lv 0", () => {
    const s = mixerOpen();
    expect(grantsOf(s).arrived).toContain("reverb");
    expect(grantsOf(s).allowance.effect).toBe(1);
  });

  // Thresholds: Lv 1 0.5 h, Lv 2 1.5 h, Lv 3 3 h, Lv 4 5 h, Lv 5 8 h, Lv 6
  // 12 h. Lv 2 (Delay) and Lv 4 (Filter, issue #70) are milestones and grant no
  // allowance.
  it.each([
    [0.5, 2],
    [1.5, 2],
    [3, 3],
    [5, 3],
    [8, 4],
    [12, 5],
  ])("at %s h on the class allows %i Effects", (hours, effects) => {
    const s = mixerOpen();
    s.records.classCredit.mixer = hours * HOUR;
    expect(grantsOf(s).allowance.effect).toBe(effects);
  });

  it("can be chosen for a habit once open", () => {
    const s = mixerOpen();
    must(s, { type: "createHabit", name: "Mixing", habitClass: "mixer" });
    expect(s.records.habits.find((h) => h.name === "Mixing")!.habitClass).toBe("mixer");
  });
});

describe("Mixer on the console", () => {
  it("brings the Reverb's channel fader at 5e3 and an Effects bus, before Arms", () => {
    const s = mixerOpen();
    openRoadie(s);
    expect(channelFaders(s).map(faderKey)).toContain("reverb");
    expect(costOf(s, { kind: "channel", type: "reverb" }).toNumber()).toBe(5000);
    expect(busFaders(s).map(faderName)).toEqual(["Oscillators", "Modulators", "Effects", "Arms"]);
    expect(costOf(s, { kind: "bus", category: "effect" }).toNumber()).toBe(5000);
  });

  it("has no Effects bus while Mixer is closed", () => {
    expect(busFaders(fresh()).map(faderName)).not.toContain("Effects");
  });
});

describe("the Effects entry", () => {
  it("is revealed, unseen, when Mixer opens", () => {
    const s = fresh();
    ownCells(s, [SHALE]);
    conquer(s, SCHIST_CELL);
    const entry = entriesOf(s).find((e) => e.id === "effects")!;
    expect(entry.lines).toContain("Reverb · ×1.2 on each oscillator, modulator and striking Arm beside it");
    expect(isSeen(s, "effects")).toBe(false);
    expect(hasUnseen(s)).toBe(true);
  });

  it("says lifts never multiply: the strongest counts, named on the legs line (the stacking cap)", () => {
    const s = fresh();
    ownCells(s, [SHALE]);
    conquer(s, SCHIST_CELL);
    const entry = entriesOf(s).find((e) => e.id === "effects")!;
    expect(entry.lines).toContain("Lifts never stack · a module takes its strongest");
    expect(entry.lines).not.toContain("Two fields on one module · the strongest counts");
  });

  it("is absent before Mixer opens", () => {
    const s = fresh();
    must(s, { type: "createHabit", name: "Piano" });
    expect(entriesOf(s).map((e) => e.id)).not.toContain("effects");
  });

  it("the Classes entry names Mixer's craft", () => {
    expect(ENTRIES.find((e) => e.id === "classes")!.lines).toContain("Mixer · Effects");
  });
});

describe("a save with the marked Schist conquered", () => {
  it("loads with Mixer open, though its saved classes predate Mixer", () => {
    const s = fresh();
    ownCells(s, [SHALE, SCHIST_CELL]);
    expect(s.game.openClasses).toEqual(["engineer", "producer"]);
    const loaded = deserialize(serialize(s, 1_000)).state!;
    expect(loaded.game.openClasses).toEqual(["engineer", "producer", "mixer"]);
  });

  it("keeps a placed Reverb", () => {
    const s = mixerOpen();
    must(s, { type: "placeModule", module: "reverb", cell: O });
    const loaded = deserialize(serialize(s, 1_000)).state!;
    expect(loaded.game.board.placements).toEqual([{ cell: O, module: "reverb" }]);
    expect(loaded.game.rates.effects).toHaveLength(1);
  });

  it("drops an Effect placed while Mixer isn't open, never crashing", () => {
    const s = fresh();
    ownCells(s, [SHALE]);
    s.game.board.placements.push({ cell: O, module: "reverb" }, { cell: SHALE, module: "sine" });
    const loaded = deserialize(serialize(s, 1_000)).state!;
    expect(loaded.game.board.placements).toEqual([{ cell: SHALE, module: "sine" }]);
  });

  it("loads with Mixer closed while the marked Schist stands", () => {
    const s = fresh();
    ownCells(s, [SHALE]);
    expect(deserialize(serialize(s, 1_000)).state!.game.openClasses).not.toContain("mixer");
  });
});

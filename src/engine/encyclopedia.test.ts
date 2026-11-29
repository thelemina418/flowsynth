import { describe, expect, it } from "vitest";
import { advance } from "./advance";
import { apply } from "./apply";
import { entriesOf, hasUnseen } from "./encyclopedia";
import { advanceIn, applyIn, begin, fresh, giveOscillators } from "./fixtures";
import type { Cell } from "./hex";
import type { GameState, ModuleType } from "./types";

// The Encyclopedia (spec chunk 04, issue #44): entries revealed when their
// concept first appears in play, read through `apply`/`advance` and the
// state they return.

const ids = (state: GameState) => entriesOf(state).map((e) => e.id);

const O = { q: 0, r: 0 };
const E = { q: 1, r: 0 };
const SE = { q: 0, r: 1 };
const NE = { q: 1, r: -1 };

function place(s: GameState, module: ModuleType, cell: Cell): void {
  const done = applyIn(s, { type: "placeModule", module, cell });
  if (!done.ok) throw new Error(`fixture ${module} failed: ${done.reason}`);
}

// One completed session of `minutes` on the default Engineer habit.
function session(s: GameState, minutes: number, now = 0): void {
  if (!begin(s, Math.max(10, minutes) * 60, now).ok) throw new Error("fixture session failed");
  advanceIn(s, minutes * 60, "flow");
  const ended = applyIn(s, { type: "endSession", now: now + minutes * 60_000 });
  if (!ended.ok) throw new Error(`fixture end failed: ${ended.reason}`);
}

describe("Encyclopedia reveals", () => {
  it("a fresh start has only Walls, Sine and Triangle revealed, none seen", () => {
    const s = fresh();
    expect(ids(s).sort()).toEqual(["sine", "triangle", "walls"]);
    expect(s.game.encyclopedia.seen).toEqual([]);
    expect(hasUnseen(s)).toBe(true);
  });

  it("Resonance: the first satisfied pattern, and it stays after the layout is taken apart", () => {
    const s = fresh();
    giveOscillators(s, { allowance: 3 });
    place(s, "sine", O);
    place(s, "triangle", E);
    expect(ids(s)).not.toContain("resonance");
    place(s, "triangle", SE);
    expect(ids(s)).toContain("resonance");
    expect(applyIn(s, { type: "removeModule", cell: SE }).ok).toBe(true);
    expect(s.game.rates.oscillators.every((o) => o.instances.length === 0)).toBe(true);
    expect(ids(s)).toContain("resonance");
  });

  it("Charge: an oscillator first receiving charge, kept after the modulator is removed", () => {
    const s = fresh();
    place(s, "flywheel", O);
    expect(ids(s)).not.toContain("charge");
    place(s, "triangle", NE);
    expect(ids(s)).toContain("charge");
    expect(applyIn(s, { type: "removeModule", cell: O }).ok).toBe(true);
    expect(ids(s)).toContain("charge");
  });

  it("Cables: the first cable placed, kept after it is unplugged", () => {
    const s = fresh();
    place(s, "flywheel", O);
    expect(ids(s)).not.toContain("cables");
    expect(applyIn(s, { type: "patchCable", cable: "patch", source: O, target: E }).ok).toBe(true);
    expect(ids(s)).toContain("cables");
    expect(applyIn(s, { type: "unplugCable", source: O }).ok).toBe(true);
    expect(s.game.board.cables).toEqual([]);
    expect(ids(s)).toContain("cables");
  });

  it("Classes and Breather: the first completed session, and the breather it banks; kept once it is taken", () => {
    const s = fresh();
    begin(s, 1500, 0);
    advanceIn(s, 1500, "flow");
    expect(ids(s)).not.toContain("classes");
    expect(applyIn(s, { type: "endSession", now: 1_500_000 }).ok).toBe(true);
    expect(ids(s)).toEqual(expect.arrayContaining(["classes", "breather"]));
    expect(applyIn(s, { type: "dismissSummary" }).ok).toBe(true);
    expect(applyIn(s, { type: "takeBreather", now: 2_000_000 }).ok).toBe(true);
    advanceIn(s, 3600, "breather");
    expect(applyIn(s, { type: "dismissBreatherResult" }).ok).toBe(true);
    expect(s.game.breather.banked).toBeNull();
    expect(ids(s)).toContain("breather");
  });

  it("a session under 10 credited minutes reveals Classes but no Breather", () => {
    const s = fresh();
    session(s, 9);
    expect(ids(s)).toContain("classes");
    expect(ids(s)).not.toContain("breather");
  });

  it("Square arrives with Engineer Lv 2, at the end of the session that reaches it", () => {
    const s = fresh();
    session(s, 90);
    expect(ids(s)).toContain("square");
    expect(ids(s)).not.toContain("saw");
  });

  it("Saw and Release arrive with their levels, at the next commit", () => {
    const s = fresh();
    giveOscillators(s, { arrive: ["saw"] });
    expect(applyIn(s, { type: "selectHabit", id: null }).ok).toBe(true);
    expect(ids(s)).toContain("saw");
    expect(ids(s)).not.toContain("release");
    giveOscillators(s, { arrive: ["release"] });
    expect(applyIn(s, { type: "selectHabit", id: null }).ok).toBe(true);
    expect(ids(s)).toContain("release");
  });

  it("Drone and Pad arrive with Engineer Lv 8 and Lv 9, each with its breather-only pattern (issue #94)", () => {
    const s = fresh();
    giveOscillators(s, { arrive: ["drone"] });
    expect(applyIn(s, { type: "selectHabit", id: null }).ok).toBe(true);
    expect(ids(s)).toContain("drone");
    expect(ids(s)).not.toContain("pad");
    giveOscillators(s, { arrive: ["pad"] });
    expect(applyIn(s, { type: "selectHabit", id: null }).ok).toBe(true);
    const entry = (id: string) => entriesOf(s).find((e) => e.id === id)!;
    expect(entry("drone")).toEqual({
      id: "drone",
      title: "Drone",
      lines: ["Flow · 1 ν/s", "Breather · 4 ν/s", "Pattern · breather oscillators on two opposite sides · in breathers only", "R · 5", "Engineer Lv 8"],
    });
    expect(entry("pad")).toEqual({
      id: "pad",
      title: "Pad",
      lines: ["Flow · 0 ν/s", "Breather · 8 ν/s", "Pattern · breather oscillators on 3 or more of its 6 neighbours · in breathers only", "R · 6 · one instance at most", "Engineer Lv 9"],
    });
  });

  it("Formant and Noise arrive with Engineer Lv 7 and Lv 8, each with its pattern (issue #75)", () => {
    const s = fresh();
    giveOscillators(s, { arrive: ["formant"] });
    expect(applyIn(s, { type: "selectHabit", id: null }).ok).toBe(true);
    expect(ids(s)).toContain("formant");
    expect(ids(s)).not.toContain("noise");
    giveOscillators(s, { arrive: ["noise"] });
    expect(applyIn(s, { type: "selectHabit", id: null }).ok).toBe(true);
    const entry = (id: string) => entriesOf(s).find((e) => e.id === id)!;
    expect(entry("formant")).toEqual({
      id: "formant",
      title: "Formant",
      lines: ["Base · 3 ν/s", "Pattern · an Effect on one neighbour, and a cable ending on it", "Patch or Mult leg · reach doesn't count", "R · 2.5", "Engineer Lv 5"],
    });
    expect(entry("noise")).toEqual({
      id: "noise",
      title: "Noise",
      lines: ["Base · 4 ν/s", "Pattern · an Arm and a modulator on two neighbours that border each other", "R · 3", "Engineer Lv 6"],
    });
  });

  it("a flow advance is a commit too", () => {
    const s = fresh();
    begin(s, 1500, 0);
    giveOscillators(s, { arrive: ["square"] });
    advanceIn(s, 1, "flow");
    expect(ids(s)).toContain("square");
  });

  it("Pressure and Prestige are not revealed by a session on an empty board", () => {
    const s = fresh();
    session(s, 90);
    expect(ids(s)).not.toContain("pressure");
    expect(ids(s)).not.toContain("prestige");
  });

  it("Pressure: the first oscillator a wall presses on, and not before (issue #52)", () => {
    const s = fresh();
    // A modulator beside walls carries no pressure.
    place(s, "flywheel", O);
    expect(ids(s)).not.toContain("pressure");
    expect(applyIn(s, { type: "removeModule", cell: O }).ok).toBe(true);
    // (0,1)'s bordering walls owned, as conquests leave them: a Sine there is unpressed.
    s.game.board.open.push({ q: 1, r: 1 }, { q: 0, r: 2 }, { q: -1, r: 2 }, { q: -1, r: 1 });
    place(s, "sine", SE);
    expect(ids(s)).not.toContain("pressure");
    // (1,0) borders two Schists and a Flint.
    place(s, "triangle", E);
    expect(ids(s)).toContain("pressure");
    expect(applyIn(s, { type: "removeModule", cell: E }).ok).toBe(true);
    expect(ids(s)).toContain("pressure");
  });

  it("Walls names the modifiers by their names (issue #52)", () => {
    const walls = entriesOf(fresh()).find((e) => e.id === "walls")!;
    expect(walls.lines).toContain("Some walls carry a rule · Pressure ×2 · Only Arm damage");
  });

  it("Walls gains its Regen ×4 line the first time the player sees a wall that carries it: once Demo lights ring 3 (issue #82)", () => {
    const line = "Regen ×4 · its regen counts four times";
    const s = fresh();
    expect(entriesOf(s).find((e) => e.id === "walls")!.lines).not.toContain(line);
    s.game.board.arc = "demo";
    expect(entriesOf(s).find((e) => e.id === "walls")!.lines).toEqual([
      "A wall holds a cell",
      "HP · regen · pressure",
      "Conquered · the cell is yours for good",
      "Shale first, outward to Corundum",
      "Some walls carry a rule · Pressure ×2 · Only Arm damage",
      line,
      "No damage from beside it · Arms and cables from beside it deal it nothing",
      "No cables · no cable may end on it or beside it",
      "Twinned · two touching walls share one HP pool and fall together",
    ]);
  });

  it("Walls gains its Only Pulse damage and Only in breathers lines once Record lights ring 4 (issue #99)", () => {
    const lines = ["Only Pulse damage · only a Pulse's strike damages it", "Only in breathers · it takes damage only in a breather, and regenerates always"];
    const s = fresh();
    s.game.board.arc = "demo";
    for (const line of lines) expect(entriesOf(s).find((e) => e.id === "walls")!.lines).not.toContain(line);
    s.game.board.arc = "record";
    const walls = entriesOf(s).find((e) => e.id === "walls")!.lines;
    for (const line of lines) expect(walls).toContain(line);
  });

  it("Walls gains its One source counts and Pressure reaches 2 lines once Record lights ring 4 (issue #100)", () => {
    const lines = ["One source counts · each second it takes only its largest single source of damage", "Pressure reaches 2 · its pressure also lands two cells off, in a straight line"];
    const s = fresh();
    s.game.board.arc = "demo";
    for (const line of lines) expect(entriesOf(s).find((e) => e.id === "walls")!.lines).not.toContain(line);
    s.game.board.arc = "record";
    const walls = entriesOf(s).find((e) => e.id === "walls")!.lines;
    for (const line of lines) expect(walls).toContain(line);
  });

  it("Walls gains its Twinned line once Demo lights ring 3 (issue #85)", () => {
    const line = "Twinned · two touching walls share one HP pool and fall together";
    const s = fresh();
    expect(entriesOf(s).find((e) => e.id === "walls")!.lines).not.toContain(line);
    s.game.board.arc = "demo";
    expect(entriesOf(s).find((e) => e.id === "walls")!.lines.at(-1)).toBe(line);
    s.game.board.arc = "record";
    expect(entriesOf(s).find((e) => e.id === "walls")!.lines).toContain(line);
  });

  it("Walls gains its No cables line once Demo lights ring 3 (issue #84)", () => {
    const line = "No cables · no cable may end on it or beside it";
    const s = fresh();
    expect(entriesOf(s).find((e) => e.id === "walls")!.lines).not.toContain(line);
    s.game.board.arc = "demo";
    expect(entriesOf(s).find((e) => e.id === "walls")!.lines).toContain(line);
  });

  it("Walls gains its No damage from beside it line once Demo lights ring 3 (issue #83)", () => {
    const line = "No damage from beside it · Arms and cables from beside it deal it nothing";
    const s = fresh();
    expect(entriesOf(s).find((e) => e.id === "walls")!.lines).not.toContain(line);
    s.game.board.arc = "demo";
    expect(entriesOf(s).find((e) => e.id === "walls")!.lines).toContain(line);
  });

  it("Cables gains its Mult line when the Mult arrives at Producer Lv 6 (issue #71)", () => {
    const s = fresh();
    place(s, "flywheel", O);
    expect(applyIn(s, { type: "patchCable", cable: "patch", source: O, target: E }).ok).toBe(true);
    const mult = "Mult · 0.6 × output on each of two legs, for one cable";
    expect(entriesOf(s).find((e) => e.id === "cables")!.lines).not.toContain(mult);
    s.records.classCredit.producer = 12 * 3600;
    expect(entriesOf(s).find((e) => e.id === "cables")!.lines).toEqual([
      "Patch · a modulator's whole output to one target, in place of its reach",
      mult,
      "Inverter · 5 × output as damage to one wall, in place of its reach",
      "Length · 3 at most",
      "Cables never cross",
      "Allowance · Producer levels",
    ]);
  });

  it("Cables gains its Inverter line when the Inverter arrives at Producer Lv 5 (issue #72)", () => {
    const s = fresh();
    place(s, "flywheel", O);
    expect(applyIn(s, { type: "patchCable", cable: "patch", source: O, target: E }).ok).toBe(true);
    const inverter = "Inverter · 5 × output as damage to one wall, in place of its reach";
    s.records.classCredit.producer = 7.99 * 3600;
    expect(entriesOf(s).find((e) => e.id === "cables")!.lines).not.toContain(inverter);
    s.records.classCredit.producer = 8 * 3600;
    expect(entriesOf(s).find((e) => e.id === "cables")!.lines).toEqual([
      "Patch · a modulator's whole output to one target, in place of its reach",
      inverter,
      "Length · 3 at most",
      "Cables never cross",
      "Allowance · Producer levels",
    ]);
  });

  it("an upgrade-mode advance stays deep-equal", () => {
    const s = fresh();
    expect(advance(s, 3600, "upgrade").state).toEqual(s);
  });
});

describe("readEntry", () => {
  it("marks a revealed entry seen, and the unseen-dot shows only while one is unread", () => {
    const s = fresh();
    for (const id of ["walls", "sine"] as const) expect(applyIn(s, { type: "readEntry", id }).ok).toBe(true);
    expect(s.game.encyclopedia.seen).toEqual(["walls", "sine"]);
    expect(hasUnseen(s)).toBe(true);
    expect(applyIn(s, { type: "readEntry", id: "triangle" }).ok).toBe(true);
    expect(hasUnseen(s)).toBe(false);
    // Reading again changes nothing.
    expect(applyIn(s, { type: "readEntry", id: "triangle" }).state.game.encyclopedia.seen).toEqual(["walls", "sine", "triangle"]);
    // A new reveal brings the dot back.
    place(s, "flywheel", O);
    expect(applyIn(s, { type: "patchCable", cable: "patch", source: O, target: E }).ok).toBe(true);
    expect(hasUnseen(s)).toBe(true);
  });

  it("refuses an unrevealed entry and changes nothing", () => {
    const s = fresh();
    const result = apply(s, { type: "readEntry", id: "prestige" });
    expect(result.ok).toBe(false);
    expect(result.state).toBe(s);
  });
});

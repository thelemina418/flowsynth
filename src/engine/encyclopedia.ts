import type { ActionResult } from "./actions";
import { prestigeIsGoal } from "./goal";
import { grantsOf } from "./levels";
import { cellKind } from "./board";
import { recordBegun } from "./era";
import { lifetimeCells } from "./hex";
import { modifierName, wallAt, type Modifier } from "./map";
import { gt } from "./num";
import type { CableType, EncyclopediaState, EntryId, GameState, ModuleType } from "./types";

export type { EntryId };

// The Encyclopedia (spec chunk 04, issue #44): the voluntary reference,
// authored as data. Each entry is a title, a few short readout lines and a
// reveal predicate over the state. Reveals are a union that only grows:
// every apply/advance commit and every load adds the entries whose
// predicate holds, and nothing takes one back, so an entry stays after
// the layout that revealed it is gone. Opening an entry marks it seen.

// A line is fixed, or arrives with what it describes (`when`, e.g. a
// cable type's line once that type has arrived, issue #71). An arrived
// line never goes, since nothing is ever un-granted.
export type Line = string | { text: string; when: (state: GameState) => boolean };

export interface AuthoredEntry {
  id: EntryId;
  title: string;
  lines: readonly Line[];
  revealed: (state: GameState) => boolean;
}

// An entry as the player reads it: its lines that have arrived.
export interface Entry {
  id: EntryId;
  title: string;
  lines: readonly string[];
}

export function lineText(line: Line): string {
  return typeof line === "string" ? line : line.text;
}

// The first time the player sees a wall carrying the modifier: one inside
// the arc, standing or conquered. Arcs only widen, so a sighted line never
// goes (spec 07 addendum).
const sighted = (modifier: Modifier) => (s: GameState) =>
  lifetimeCells().some((cell) => wallAt(cell)?.modifier === modifier && cellKind(s.game.board, cell) !== "dark");

const arrived = (module: ModuleType) => (s: GameState) => grantsOf(s).arrived.includes(module);
const cableArrived = (cable: CableType) => (s: GameState) => grantsOf(s).arrivedCables.includes(cable);

export const ENTRIES: readonly AuthoredEntry[] = [
  {
    id: "resonance",
    title: "Resonance",
    lines: [
      "Pattern satisfied → rate × resonance",
      "First instance · +R",
      "Each further instance · half the one before",
      "One module · several resonances at once",
    ],
    revealed: (s) => s.game.rates.oscillators.some((o) => o.instances.length > 0),
  },
  {
    id: "sine",
    title: "Sine",
    lines: ["Base · 1 ν/s", "Pattern · Triangles on both cells of one opposite pair of neighbours", "R · 1"],
    revealed: arrived("sine"),
  },
  {
    id: "triangle",
    title: "Triangle",
    lines: ["Base · 1 ν/s", "Pattern · oscillators on two neighbours that border each other", "R · 0.75"],
    revealed: arrived("triangle"),
  },
  {
    id: "square",
    title: "Square",
    lines: ["Base · 1.5 ν/s", "Pattern · any module on 4 or more of its 6 neighbours", "R · 1.5 · one instance at most", "Engineer Lv 2"],
    revealed: arrived("square"),
  },
  {
    id: "saw",
    title: "Saw",
    lines: ["Base · 2 ν/s", "Pattern · oscillators on the next two cells in one direction", "R · 2", "Engineer Lv 4"],
    revealed: arrived("saw"),
  },
  {
    id: "release",
    title: "Release",
    lines: ["Flow · 0 ν/s", "Breather · 6 ν/s", "No pattern", "Engineer Lv 6"],
    revealed: arrived("release"),
  },
  // The cross-category types (issue #75).
  {
    id: "formant",
    title: "Formant",
    lines: ["Base · 3 ν/s", "Pattern · an Effect on one neighbour, and a cable ending on it", "Patch or Mult leg · reach doesn't count", "R · 2.5", "Engineer Lv 5"],
    revealed: arrived("formant"),
  },
  {
    id: "noise",
    title: "Noise",
    lines: ["Base · 4 ν/s", "Pattern · an Arm and a modulator on two neighbours that border each other", "R · 3", "Engineer Lv 6"],
    revealed: arrived("noise"),
  },
  // The breather oscillators of Record (issue #94).
  {
    id: "drone",
    title: "Drone",
    lines: ["Flow · 1 ν/s", "Breather · 4 ν/s", "Pattern · breather oscillators on two opposite sides · in breathers only", "R · 5", "Engineer Lv 8"],
    revealed: arrived("drone"),
  },
  {
    id: "pad",
    title: "Pad",
    lines: ["Flow · 0 ν/s", "Breather · 8 ν/s", "Pattern · breather oscillators on 3 or more of its 6 neighbours · in breathers only", "R · 6 · one instance at most", "Engineer Lv 9"],
    revealed: arrived("pad"),
  },
  // The Engineer's third type (issue #95).
  {
    id: "supersaw",
    title: "Supersaw",
    lines: ["Base · 8 ν/s", "Pattern · oscillators on the next three cells in one direction", "A Sync from it may stand in for the first step", "R · 4", "Engineer Lv 10"],
    revealed: arrived("supersaw"),
  },
  {
    id: "charge",
    title: "Charge",
    lines: [
      "Made by modulators from practice",
      "Flywheel · 1 charge/s, +0.1 per Producer hour, up to 3 · 2 cells in its facing",
      "Pulsewell · 0.5 charge/s to each of its 6 neighbours",
      "Oscillator rate × (1 + ln(1 + charge/s))",
    ],
    revealed: (s) => s.game.rates.oscillators.some((o) => gt(o.chargeReceived, 0)),
  },
  // The Producer's third type (issue #96).
  {
    id: "sequencer",
    title: "Sequencer",
    lines: ["Output · 4 charge/s", "Line · every cell down its facing, stopping at the first wall", "Producer Lv 9"],
    revealed: arrived("sequencer"),
  },
  {
    id: "cables",
    title: "Cables",
    lines: [
      "Patch · a modulator's whole output to one target, in place of its reach",
      { text: "Mult · 0.6 × output on each of two legs, for one cable", when: cableArrived("mult") },
      { text: "Inverter · 5 × output as damage to one wall, in place of its reach", when: cableArrived("inverter") },
      { text: "Sync · joins two oscillators · the far one counts as the source's neighbour, for its pattern alone · its own allowance", when: cableArrived("sync") },
      "Length · 3 at most",
      "Cables never cross",
      "Allowance · Producer levels",
    ],
    revealed: (s) => s.game.board.cables.length > 0,
  },
  {
    id: "walls",
    title: "Walls",
    lines: [
      "A wall holds a cell",
      "HP · regen · pressure",
      "Conquered · the cell is yours for good",
      "Shale first, outward to Corundum",
      `Some walls carry a rule · ${modifierName("pressureDouble")} · ${modifierName("armOnly")}`,
      { text: `${modifierName("regenX4")} · its regen counts four times`, when: sighted("regenX4") },
      { text: `${modifierName("noDamageBeside")} · Arms and cables from beside it deal it nothing`, when: sighted("noDamageBeside") },
      { text: `${modifierName("noCables")} · no cable may end on it or beside it`, when: sighted("noCables") },
      { text: `${modifierName("twinned")} · two touching walls share one HP pool and fall together`, when: sighted("twinned") },
      { text: `${modifierName("onlyPulse")} · only a Pulse's strike damages it`, when: sighted("onlyPulse") },
      { text: `${modifierName("breatherOnly")} · it takes damage only in a breather, and regenerates always`, when: sighted("breatherOnly") },
      { text: `${modifierName("oneSource")} · each second it takes only its largest single source of damage`, when: sighted("oneSource") },
      { text: `${modifierName("pressureReach")} · its pressure also lands two cells off, in a straight line`, when: sighted("pressureReach") },
    ],
    revealed: () => true,
  },
  {
    id: "pressure",
    title: "Pressure",
    lines: ["A wall's reduction of ν", "Applies to the modules bordering it", "Several walls add up · 60% at most"],
    // The first time any oscillator's rate carries pressure (issue #52).
    revealed: (s) => s.game.rates.oscillators.some((o) => gt(o.pressure, 0)),
  },
  {
    id: "arms",
    title: "Arms",
    lines: [
      "Roadie's craft · opened by reaching Flint",
      "Arms work only beside a wall",
      "Blade · 10 × charge received as damage",
      "Turn a Blade to choose its wall",
      "Guard Plate · cancels pressure on its neighbours",
      // Each arrives with its Roadie level (issue #73).
      { text: "Striker · 6 × charge as damage · bordering modulators feed it", when: arrived("striker") },
      { text: "Pulse · 3 × charge received to every bordering wall", when: arrived("pulse") },
      { text: "Maul · 25 × charge received to the wall it faces · halves its regen", when: arrived("maul") },
      { text: "Lance · 8 × charge received to the wall it faces and the wall behind it", when: arrived("lance") },
      // From Record on, Arms retarget (issue #101).
      { text: "Facing nothing · strikes the weakest wall beside it", when: recordBegun },
    ],
    revealed: (s) => s.game.openClasses.includes("roadie"),
  },
  {
    id: "effects",
    title: "Effects",
    // One line per Effect type, each arriving with its Mixer level (issues
    // #68–#70), and the stacking cap: lifts never multiply.
    lines: [
      "Mixer's craft · opened by conquering the marked Schist",
      "Effects make no ν and no charge · any open cell",
      "Reverb · ×1.2 on each oscillator, modulator and striking Arm beside it",
      "Lifts never stack · a module takes its strongest",
      { text: "Delay · copies the modulator behind it 2 cells ahead", when: arrived("delay") },
      { text: "Filter · the wall it faces presses on nothing", when: arrived("filter") },
      { text: "Chorus · each oscillator beside it counts it as one of its own type", when: arrived("chorus") },
    ],
    revealed: (s) => s.game.openClasses.includes("mixer"),
  },
  // The first Corundum's arrivals (issue #102): every entry it brings
  // reveals at the same commit, each with its own unseen mark.
  {
    id: "unison",
    title: "Unison",
    lines: [
      "Oscillator · base 20 ν/s",
      "Resonates once per distinct oscillator type beside it · ×3 for the first, half as much again for each next",
      "Its Sync's far end counts in place of the neighbour the Sync leaves through",
      "Arrives with the first Corundum",
    ],
    revealed: arrived("unison"),
  },
  {
    id: "clock",
    title: "Clock",
    lines: [
      "Modulator · 10 charge/s · no reach",
      "Charges every oscillator at either end of a Sync, anywhere on the board · each once",
      "Arrives with the first Corundum",
    ],
    revealed: arrived("clock"),
  },
  {
    id: "ram",
    title: "Ram",
    lines: [
      "Arm · 60 × charge received to the wall it faces",
      "While it deals damage · that wall regenerates nothing",
      "Several Rams on one wall stop it once · a stop beats a Maul's halving",
      "Arrives with the first Corundum",
    ],
    revealed: arrived("ram"),
  },
  {
    id: "looper",
    title: "Looper",
    lines: [
      "Effect · copies every modulator beside it onto the cell 2 ahead",
      "Copy · its output × the Looper's channel × the Effects bus",
      "A copy is never copied again",
      "Arrives with the first Corundum",
    ],
    revealed: arrived("looper"),
  },
  {
    id: "classes",
    title: "Classes",
    lines: [
      "Habit → one class · credited flow time → class level",
      "Engineer · Oscillators",
      "Producer · Modulators and Cables",
      "Mixer · Effects",
      "Lv at 0.5 · 1.5 · 3 · 5 · 8 · 12 · 17 · 23 · 30 h",
      "Nous never buys a level",
    ],
    revealed: (s) => s.records.sessionsCompleted > 0,
  },
  {
    id: "breather",
    title: "Breather",
    lines: [
      "Banked at End · 10 credited min or more",
      "Length · credited time ÷ 5 · 5–15 min",
      "One banked at most · a newer one replaces it",
      "Board × 2 · Release wakes",
      "Pays only when complete",
    ],
    revealed: (s) => s.game.breather.banked !== null || s.game.breather.running !== null || s.game.breather.result !== null,
  },
  {
    id: "prestige",
    title: "Prestige",
    lines: [
      "Ends an era",
      "Resets ν and faders",
      "Board, cables, class levels and allowance stay",
      // The console's Auto toggle (issue #76), granted by Demo.
      "Console · Auto, from the first prestige · each return to upgrade mode buys channel and bus faders, cheapest first",
    ],
    // The first time Prestige is the Goal (issue #61).
    revealed: prestigeIsGoal,
  },
];

export function emptyEncyclopedia(): EncyclopediaState {
  return { revealed: [], seen: [] };
}

export function isEntryId(value: unknown): value is EntryId {
  return ENTRIES.some((e) => e.id === value);
}

// Adds every entry whose predicate now holds. Never removes one.
export function revealEntries(state: GameState): void {
  const book = state.game.encyclopedia;
  for (const entry of ENTRIES) if (!book.revealed.includes(entry.id) && entry.revealed(state)) book.revealed.push(entry.id);
}

// The revealed entries, in authored order, each with its arrived lines.
// An unrevealed entry is absent.
export function entriesOf(state: GameState): Entry[] {
  const revealed = state.game.encyclopedia.revealed;
  return ENTRIES.filter((e) => revealed.includes(e.id)).map((e) => ({
    id: e.id,
    title: e.title,
    lines: e.lines.flatMap((line) => (typeof line === "string" ? [line] : line.when(state) ? [line.text] : [])),
  }));
}

export function isSeen(state: GameState, id: EntryId): boolean {
  return state.game.encyclopedia.seen.includes(id);
}

// Whether any revealed entry is unread: the door's one quiet dot.
export function hasUnseen(state: GameState): boolean {
  const { revealed, seen } = state.game.encyclopedia;
  return revealed.some((id) => !seen.includes(id));
}

// `readEntry`: opening an entry marks it seen. Only a revealed entry opens.
export function readEntry(state: GameState, id: EntryId): ActionResult {
  const book = state.game.encyclopedia;
  if (!book.revealed.includes(id)) return { ok: false, reason: "That entry isn't in the Encyclopedia yet." };
  if (!book.seen.includes(id)) book.seen.push(id);
  return { ok: true };
}

import type { ArmType, EffectType, ModulatorType, ModuleCategory, ModuleType, OscillatorType, ReachHolds } from "./types";

// The module catalogue (GLOSSARY: Module, Category): each type's category,
// its nameplate, and for an oscillator its base rate and resonance pattern
// (mechanics-sketch.md, Oscillators), and for a modulator whether it has a
// facing (issue #31), its output and its reach (issue #32).
// New oscillator types are added as data: the matcher (engine/resonance.ts)
// reads the pattern, never the type.

// Which module may stand as a pattern's partner. Walls and empty cells
// hold no module, so they are never partners.
// `breather` admits any breather oscillator (issue #94), read from the
// catalogue's `breather` flag, never a type list.
export type PartnerRule = { kind: "type"; module: ModuleType } | { kind: "category"; category: ModuleCategory } | { kind: "any" } | { kind: "breather" };

// A pattern, relative to the oscillator: each partner cell is a path of
// steps through hex.ts's DIRECTIONS (index 0 = upper-right, clockwise). The
// matcher tries all 6 rotations and, unless `mirrored` is false, their
// mirror images. An orientation is satisfied when at least `atLeast` of its
// cells (all of them by default) hold a partner; the partners it found
// are the instance.
export interface Pattern {
  paths: readonly (readonly number[])[];
  // One rule for every partner cell, or one per path in path order, so
  // each cell can ask for its own category (issue #75).
  partner: PartnerRule | readonly PartnerRule[];
  // The oscillator resonates only while a cable leg ends on it: a Patch or
  // a Mult leg. Plain reach and a Delay's copy are not cables (issue #75).
  cabled?: true;
  atLeast?: number;
  mirrored?: boolean;
  // The pattern counts only in a breather (issue #94): the matcher ignores
  // it, and the rates give its instances ×1 in flow.
  when?: "breather";
  // One instance per distinct type among the partners found (Unison,
  // issue #103), each holding that type's partners, instead of one per
  // satisfied orientation.
  distinct?: "type";
  // Every oscillator a Sync joins to it, from it or to it, counts as one
  // more partner beside its paths' (Unison, review of #90), in place of
  // the Sync's step.
  syncs?: "partners";
  // R: the first instance adds R to the factor, each further one half the
  // one before.
  strength: number;
}

// A modulator's reach (issue #32; GLOSSARY: Reach): the cells its charge
// goes to while it isn't patched, as paths of steps through hex.ts's
// DIRECTIONS relative to the modulator. A faced reach is drawn for facing
// 0 (NE) and turned with the modulator's facing; a facing-free one is
// fixed. A wall doesn't block it: every cell gets the full output.
// A `line` reach (the Sequencer, issue #96) is instead every cell in the
// facing's line out to the arc's edge, stopping at the first wall, which
// is in the reach and takes nothing (reach onto a wall deals nothing).
export interface Reach {
  paths: readonly (readonly number[])[];
  faced: boolean;
  line?: "toWall";
  // Every oscillator that is either end of a Sync anywhere on the board,
  // once each (the Clock, issue #103), in place of `paths`.
  syncEnds?: true;
}

// A modulator's output, charge/s to each target in its reach: `base`,
// plus `perProducerHour` for each credited Producer hour, up to `max`.
export interface Output {
  base: number;
  perProducerHour?: number;
  max?: number;
}

// A striking Arm's capability (issues #53, #73): its damage per charge/s,
// the walls it strikes (`faced`: the one cell its facing points at, if a
// wall; `bordering`: every wall among its neighbours, each for the full
// damage), and whether every modulator bordering it also feeds it its
// full output (`adjacent`), with no reach or cable, leaving those
// modulators' own deliveries alone. A new striking Arm is a catalogue row
// with this: the rates and the Hex detail read it, never the type.
export interface Strike {
  perCharge: number;
  walls: "faced" | "bordering";
  feed?: "adjacent";
  // What, while it deals damage, it does to the regen of each wall it
  // strikes: `half` halves it (the Maul, issue #74), `none` stops it (the
  // Ram, issue #102). Several on one wall act once, and a stop beats a
  // halving. Absent, it leaves the regen whole.
  regen?: "half" | "none";
  // Whether it also strikes the wall directly behind the one it strikes,
  // in the same line, for the same damage (the Lance, issue #97). The
  // line runs from the Arm through the struck wall, so it reads the struck
  // cell, not the facing.
  pierce?: true;
}
// An Effect's capability, by role (spec chunk 07). A `field` lifts every
// oscillator, modulator and striking Arm among its 6 neighbours by
// 1 + `lift` × its channel × the Effects bus; a module in several fields
// takes the largest lift, never a product (issue #68). An `echo` copies
// the modulator behind it (opposite its facing) onto the cell `steps`
// ahead of it (issue #69). A `filter` faces one wall and cancels that
// wall's pressure on every module bordering it (issue #70). A `chorus`
// changes geometry only (issue #98): for the own pattern of each
// oscillator bordering it, its cell counts as holding a copy of that
// oscillator (the matcher's override, resonance.ts).
// A `loop` (the Looper, issue #102) copies every placed modulator among
// its 6 neighbours onto the cell `steps` ahead of it, under the echo's
// copy rules. It offers no lift.
export type EffectSpec = { role: "field"; lift: number } | { role: "echo"; steps: number } | { role: "filter" } | { role: "chorus" } | { role: "loop"; steps: number };

export type EffectRole = EffectSpec["role"];

interface ModuleSpec {
  category: ModuleCategory;
  name: string;
  // ν/s in flow before any factor.
  base: number;
  // ν/s in a breather before any factor, where it differs from `base`
  // (issue #41): Release wakes.
  breatherBase?: number;
  // A breather oscillator (issue #94): it wakes in breathers, stands as a
  // `breather` partner, and its channel fader raises its breather ν only.
  breather?: true;
  pattern: Pattern | null;
  // A facing the player turns in upgrade mode (issue #31). A striking
  // Arm's comes from its Strike (`walls: "faced"`), never from this.
  faces?: true;
  // A modulator's output and reach (issue #32).
  output?: Output;
  reach?: Reach;
  // A striking Arm's capability (issues #53, #73): see Strike.
  strike?: Strike;
  // An Arm that cancels pressure on its neighbours while it borders a
  // wall (issue #54).
  guards?: true;
  // An Effect's capability (issue #68): the role the rates, the Hex
  // detail and the pace runner branch on, never the type.
  effect?: EffectSpec;
  // Its channel fader's base cost in ν (mechanics-sketch.md, Console;
  // issue #58). A type without one has no channel fader yet.
  channelBase?: number;
}

const OSCILLATOR: PartnerRule = { kind: "category", category: "oscillator" };
const MODULATOR: PartnerRule = { kind: "category", category: "modulator" };
const ARM: PartnerRule = { kind: "category", category: "arm" };
const EFFECT: PartnerRule = { kind: "category", category: "effect" };
const BREATHER: PartnerRule = { kind: "breather" };

const MODULES: Record<ModuleType, ModuleSpec> = {
  // Both cells of one opposite pair of neighbours hold Triangles.
  sine: { category: "oscillator", name: "Sine", base: 1, pattern: { paths: [[0], [3]], partner: { kind: "type", module: "triangle" }, strength: 1 }, channelBase: 10 },
  // Two neighbours that are neighbours of each other hold oscillators.
  triangle: { category: "oscillator", name: "Triangle", base: 1, pattern: { paths: [[0], [1]], partner: OSCILLATOR, strength: 0.75 }, channelBase: 15 },
  // 4 or more of the 6 neighbours hold any module: a threshold, so one
  // instance at most.
  square: {
    category: "oscillator",
    name: "Square",
    base: 1.5,
    pattern: { paths: [[0], [1], [2], [3], [4], [5]], partner: { kind: "any" }, atLeast: 4, strength: 1.5 },
    channelBase: 200,
  },
  // The next two cells in one direction hold oscillators: the Saw ends a
  // straight line of three.
  saw: { category: "oscillator", name: "Saw", base: 2, pattern: { paths: [[0], [0, 0]], partner: OSCILLATOR, strength: 2 }, channelBase: 1500 },
  // The Engineer's third type (spec chunk 08, issue #95; numbers
  // improvised): the next three cells in one direction hold oscillators,
  // so it ends a straight line of four. A Sync from it may stand in for
  // the first step (the matcher's override, #93); the line runs on from
  // the far end.
  supersaw: { category: "oscillator", name: "Supersaw", base: 8, pattern: { paths: [[0], [0, 0], [0, 0, 0]], partner: OSCILLATOR, strength: 4 }, channelBase: 1e7 },
  // The Engineer's capstone (Corundum burst, issue #103; numbers
  // improvised): one instance per distinct oscillator type among its 6
  // neighbours and its Sync partners, from it or to it (the matcher's
  // override; review of #90).
  unison: {
    category: "oscillator",
    name: "Unison",
    base: 20,
    pattern: { paths: [[0], [1], [2], [3], [4], [5]], partner: OSCILLATOR, atLeast: 1, mirrored: false, distinct: "type", syncs: "partners", strength: 2 },
    channelBase: 1e10,
  },
  // No pattern, and nothing in flow; 6 ν/s in a breather (issue #41). Its
  // channel base is improvised (issue #59): its fader raises the breather
  // rate only, since its flow base is 0.
  release: { category: "oscillator", name: "Release", base: 0, breatherBase: 6, breather: true, pattern: null, channelBase: 10000 },
  // Cross-category types (issue #75; numbers improvised). Formant: one
  // neighbour holds an Effect, and a cable leg ends on it. Each bordering
  // Effect is an instance.
  formant: { category: "oscillator", name: "Formant", base: 3, pattern: { paths: [[0]], partner: EFFECT, cabled: true, strength: 2.5 }, channelBase: 4e4 },
  // Noise: two neighbours that border each other, one holding an Arm and
  // the other a modulator (either way round: the mirror covers it).
  noise: { category: "oscillator", name: "Noise", base: 4, pattern: { paths: [[0], [1]], partner: [ARM, MODULATOR], strength: 3 }, channelBase: 3e5 },
  // The breather oscillators of Record (issue #94; starting numbers). The
  // Drone: 1 ν/s in flow, 4 in a breather, and in a breather it resonates
  // between breather oscillators on two opposite sides.
  drone: {
    category: "oscillator",
    name: "Drone",
    base: 1,
    breatherBase: 4,
    breather: true,
    pattern: { paths: [[0], [3]], partner: BREATHER, when: "breather", strength: 5 },
    channelBase: 5e5,
  },
  // The Pad: nothing in flow, 8 in a breather, and in a breather it
  // resonates with breather oscillators on 3 or more of its 6 sides: the
  // Square's threshold, so one instance at most.
  pad: {
    category: "oscillator",
    name: "Pad",
    base: 0,
    breatherBase: 8,
    breather: true,
    pattern: { paths: [[0], [1], [2], [3], [4], [5]], partner: BREATHER, atLeast: 3, when: "breather", strength: 6 },
    channelBase: 2e6,
  },
  // Modulators make charge, not ν: no base and no pattern.
  // 1 charge/s, +0.1 per credited Producer hour up to 3, to the 2 cells in
  // a straight line in its facing.
  flywheel: {
    category: "modulator",
    name: "Flywheel",
    base: 0,
    pattern: null,
    faces: true,
    output: { base: 1, perProducerHour: 0.1, max: 3 },
    reach: { paths: [[0], [0, 0]], faced: true },
    channelBase: 25,
  },
  // 0.5 charge/s to each of its 6 neighbours, facing-free. Declared only:
  // chunk 04 makes it arrive.
  pulsewell: {
    category: "modulator",
    name: "Pulsewell",
    base: 0,
    pattern: null,
    output: { base: 0.5 },
    reach: { paths: [[0], [1], [2], [3], [4], [5]], faced: false },
    channelBase: 2000,
  },
  // The Sequencer (Producer Lv 9, issue #96; numbers improvised): 4
  // charge/s to every cell down its facing line, to the first wall.
  sequencer: {
    category: "modulator",
    name: "Sequencer",
    base: 0,
    pattern: null,
    faces: true,
    output: { base: 4 },
    reach: { paths: [], faced: true, line: "toWall" },
    channelBase: 5e6,
  },
  // The Producer's capstone (Corundum burst, issue #103): 10 charge/s
  // to every oscillator at either end of a Sync, anywhere on the board.
  clock: {
    category: "modulator",
    name: "Clock",
    base: 0,
    pattern: null,
    output: { base: 10 },
    reach: { paths: [], faced: false, syncEnds: true },
    channelBase: 1e10,
  },
  // Arms (issue #53) make neither ν nor charge. The Blade turns the charge
  // it receives into 10× damage on the wall it faces.
  blade: { category: "arm", name: "Blade", base: 0, pattern: null, strike: { perCharge: 10, walls: "faced" }, channelBase: 500 },
  // The Guard Plate (issue #54) has no facing. Bordering a wall, it
  // cancels pressure on its neighbours; charge delivered to it is wasted.
  guardPlate: { category: "arm", name: "Guard Plate", base: 0, pattern: null, guards: true, channelBase: 3000 },
  // The Striker (Roadie Lv 3, issue #73) strikes the wall it faces for 6 ×
  // its charge: what it receives plus the full output of every modulator
  // bordering it. Channel base improvised.
  striker: { category: "arm", name: "Striker", base: 0, pattern: null, strike: { perCharge: 6, walls: "faced", feed: "adjacent" }, channelBase: 8000 },
  // The Pulse (Roadie Lv 4, issue #73) has no facing: 3 × charge received
  // to every wall it borders, each. Channel base improvised.
  pulse: { category: "arm", name: "Pulse", base: 0, pattern: null, strike: { perCharge: 3, walls: "bordering" }, channelBase: 20000 },
  // The Maul (Roadie Lv 5, issues #74, #81) strikes the wall it faces for 25 ×
  // charge received and, while it deals damage, halves that wall's regen.
  // Channel base 6e4 (improvised).
  maul: { category: "arm", name: "Maul", base: 0, pattern: null, strike: { perCharge: 25, walls: "faced", regen: "half" }, channelBase: 60000 },
  // The Lance (Roadie Lv 9, issue #97) strikes the wall it faces for 8 ×
  // charge received, and the wall behind it, in the same line, for the
  // same. Channel base 4e6.
  lance: { category: "arm", name: "Lance", base: 0, pattern: null, strike: { perCharge: 8, walls: "faced", pierce: true }, channelBase: 4e6 },
  // The Ram (the Corundum burst, issue #102) strikes the wall it faces for
  // 60 × charge received and, while it deals damage, stops that wall's
  // regen. Channel base 1e10.
  ram: { category: "arm", name: "Ram", base: 0, pattern: null, strike: { perCharge: 60, walls: "faced", regen: "none" }, channelBase: 1e10 },
  // Effects (issue #68) make neither ν nor charge, and work on any open
  // cell. The Reverb has no facing: a ring-1 field, ×1.2 at level 0.
  reverb: { category: "effect", name: "Reverb", base: 0, pattern: null, effect: { role: "field", lift: 0.2 }, channelBase: 5000 },
  // The Delay (issue #69) turns: it copies the modulator behind it onto
  // the cell 2 steps ahead of it. Channel base improvised.
  delay: { category: "effect", name: "Delay", base: 0, pattern: null, faces: true, effect: { role: "echo", steps: 2 }, channelBase: 20000 },
  // The Filter (issue #70) faces a wall, and that wall presses on no
  // module. Its channel raises the ν of the oscillators it relieves.
  filter: { category: "effect", name: "Filter", base: 0, pattern: null, faces: true, effect: { role: "filter" }, channelBase: 20000 },
  // The Chorus (Mixer Lv 8, issue #98) has no facing and no fader: it
  // gives no lift and no number, only geometry.
  chorus: { category: "effect", name: "Chorus", base: 0, pattern: null, effect: { role: "chorus" } },
  // The Looper (the Corundum burst, issue #102) turns: it copies every
  // modulator beside it onto the cell 2 steps ahead of it. Channel base
  // 1e10.
  looper: { category: "effect", name: "Looper", base: 0, pattern: null, faces: true, effect: { role: "loop", steps: 2 }, channelBase: 1e10 },
};

export const MODULE_TYPES = Object.keys(MODULES) as readonly ModuleType[];

export function isModuleType(value: unknown): value is ModuleType {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(MODULES, value);
}

export function categoryOf(module: ModuleType): ModuleCategory {
  return MODULES[module].category;
}

export function isOscillator(module: ModuleType): module is OscillatorType {
  return categoryOf(module) === "oscillator";
}

export function isModulator(module: ModuleType): module is ModulatorType {
  return categoryOf(module) === "modulator";
}

export function isArm(module: ModuleType): module is ArmType {
  return categoryOf(module) === "arm";
}

// Whether a delivery onto a cell holding this charges it: an oscillator
// (its charge factor) and a striking Arm (its damage, issues #53, #73).
export function takesCharge(holds: ReachHolds): holds is ModuleType {
  return holds !== "empty" && holds !== "wall" && holds !== "dark" && (isOscillator(holds) || MODULES[holds].strike !== undefined);
}

// Whether this type cancels pressure on its neighbours while it borders a
// wall: the Guard Plate (issue #54).
export function guardsPressure(module: ModuleType): boolean {
  return MODULES[module].guards === true;
}

// An Arm's role, from its capabilities: guarding while it cancels
// pressure, otherwise striking the wall it faces. The rates, the Hex
// detail and the pace runner branch on the role, never on the type.
export function armRole(module: ArmType): "strike" | "guard" {
  return guardsPressure(module) ? "guard" : "strike";
}

// A striking Arm's capability. Every Arm that doesn't guard has one.
export function strikeOf(module: ArmType): Strike {
  const strike = MODULES[module].strike;
  if (!strike) throw new Error(`${module} doesn't strike`);
  return strike;
}

export function isEffect(module: ModuleType): module is EffectType {
  return categoryOf(module) === "effect";
}

// An Effect's capability (issue #68). Every Effect type has one.
export function effectOf(module: EffectType): EffectSpec {
  const spec = MODULES[module].effect;
  if (!spec) throw new Error(`${module} has no Effect capability`);
  return spec;
}

// A type's channel fader base cost, or null while it has no channel fader.
export function channelBaseOf(module: ModuleType): number | null {
  return MODULES[module].channelBase ?? null;
}

export function moduleName(module: ModuleType): string {
  return MODULES[module].name;
}

export function baseRate(module: ModuleType): number {
  return MODULES[module].base;
}

// A breather oscillator (issue #94): the Release, the Drone and the Pad.
export function isBreatherOscillator(module: ModuleType): boolean {
  return MODULES[module].breather === true;
}

export function breatherBaseRate(module: ModuleType): number {
  return MODULES[module].breatherBase ?? MODULES[module].base;
}

// A striking Arm faces exactly when it strikes the faced wall (the Blade,
// Striker and Maul), so its row says that once, in its Strike.
export function hasFacing(module: ModuleType): boolean {
  const spec = MODULES[module];
  return spec.faces === true || spec.strike?.walls === "faced";
}

export function patternOf(module: ModuleType): Pattern | null {
  return MODULES[module].pattern;
}

// Whether the module's pattern counts only in a breather (issue #94).
export function breatherOnly(module: ModuleType): boolean {
  return patternOf(module)?.when === "breather";
}

const NO_OUTPUT: Output = { base: 0 };
const NO_REACH: Reach = { paths: [], faced: false };

export function outputOf(module: ModuleType): Output {
  return MODULES[module].output ?? NO_OUTPUT;
}

export function reachOf(module: ModuleType): Reach {
  return MODULES[module].reach ?? NO_REACH;
}

const CATEGORY_NAMES: Record<ModuleCategory, string> = { oscillator: "Oscillator", modulator: "Modulator", arm: "Arm", effect: "Effect" };

export function categoryName(category: ModuleCategory): string {
  return CATEGORY_NAMES[category];
}

export function isModuleCategory(value: unknown): value is ModuleCategory {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(CATEGORY_NAMES, value);
}

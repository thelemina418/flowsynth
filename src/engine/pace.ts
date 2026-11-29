import { advance } from "./advance";
import { apply, type Action, type ApplyResult } from "./apply";
import { createInitialState } from "./state";
import { allowanceOf, cableName, cablePool, cablesIn, cableSource, isCableType, joinsOscillators, legCharges, legCount, legsOf } from "./cables";
import { cellKind, isOpen, wallHp } from "./board";
import { addCell, cellKey, DIRECTIONS, distance, FACING_NAMES, lifetimeCells, neighbours, ring, sameCell, type Cell } from "./hex";
import { demoBegun, kindOpen, prestigeAvailable, prestigeGainOf, recordBegun } from "./era";
import { goalOf, PRESTIGE_GOAL } from "./goal";
import { BASALT_CELLS, besideDeals, cableEndsBeside, FLINT_CELL, MODIFIERS, modifierName, poolCells, SCHIST_CELL, SHALE_CELL, twinOf, wallAt, wallOf, type Modifier, type WallKind } from "./map";
import { cableFrom, moduleAt, placedCount } from "./placement";
import { arrivalOf, burstOpen, burstTypes, classLevel, grantsOf, type Grants } from "./levels";
import { armRole, categoryOf, MODULE_TYPES, hasFacing, isArm, isBreatherOscillator, isEffect, isModulator, isOscillator, moduleName, patternOf, strikeOf, takesCharge, type PartnerRule, type Pattern } from "./modules";
import { patternCells } from "./resonance";
import { BREATHER_DAMAGE } from "./breather";
import { armDeals } from "./rates";
import { affordable, autoBuyShown, cheapestAffordableFader, costOf, masterFaders, type FaderId } from "./console";
import { add, D, fmt, fmtRate, gt, lt, mul, type Num } from "./num";
import type { AdvanceMode, AdvanceResult, ArmType, Cable, CableType, GameState, HabitClass, ModuleType, Placement, WallRate } from "./types";

// The pace runner (spec chunk 01, `npm run pace`): a scripted reasonable
// player driven only through `apply` and `advance`. It reports the credited
// hours at which each progression-map milestone was first reached, beside
// its target, and flags dry stretches. It is consulted, never a gate.
// Pure: the same script always yields the same report.

// ── Milestones ────────────────────────────────────────────────────────────

export interface MilestoneProbe {
  id: string;
  label: string;
  // The progression-map target, as printed.
  target: string;
  // Whether the state shows this milestone. Absent while the engine has no
  // such fact yet: the chunk that adds it fills the probe in here.
  reached?: (state: GameState) => boolean;
  // Whether reaching it closes a dry stretch (spec 07 addendum, issue #80):
  // something new the player does. False for what only arrives or is only
  // passed, like an arrival, a class's Lv 5 or an era's end, which still
  // print against their targets. True when absent.
  closesStretch?: boolean;
  // The windows the dry-stretch check judges that this probe opens or
  // closes: Demo's, the first prestige to the first Obsidian (issue #80),
  // and Record's, the first Obsidian to the first Corundum (issue #104).
  window?: Partial<Record<WindowName, "opens" | "closes">>;
}

export type WindowName = "demo" | "record";
const WINDOW_NAMES: readonly WindowName[] = ["demo", "record"];

const classOpen = (habitClass: HabitClass) => (s: GameState) => s.game.openClasses.includes(habitClass);

const WALLS: { kind: string; target: string }[] = [
  { kind: "Shale", target: "the first session or two, under about 1h (spec 05)" },
  { kind: "Basalt", target: "Sketch, 0–15h (ring 1)" },
  { kind: "Flint", target: "Sketch, 0–15h (rings 1–2)" },
  { kind: "Schist", target: "Demo, 15–60h (rings 1–2)" },
  { kind: "Gneiss", target: "Demo, 15–60h (rings 2–3)" },
  { kind: "Obsidian", target: "Demo, by 60h (rings 2–3)" },
  { kind: "Granite", target: "Record, 60–140h (rings 3–4)" },
  { kind: "Quartz", target: "Record, 60–140h (rings 3–4)" },
  { kind: "Corundum", target: "Record, by 140h (rings 4–5)" },
];

const CLASSES: HabitClass[] = ["engineer", "producer", "roadie", "mixer"];

const CLASS_OPENS: Record<HabitClass, string> = {
  engineer: "at the start (0h)",
  producer: "at the start (0h)",
  roadie: "first contact with Flint, by about 3h (spec 05)",
  mixer: "the marked Schist, 6–12h",
};

const classAtLevel = (habitClass: HabitClass, level: number) => (s: GameState) => classLevel(s, habitClass).level >= level;

const title = (word: string) => word[0]!.toUpperCase() + word.slice(1);

// A wall kind's first conquest: an owned cell whose authored wall is of
// that kind (spec chunk 05, issue #55).
const kindConquered = (kind: WallKind) => (s: GameState) => kindOpen(s.game.board, kind);
const cellConquered = (cell: Cell) => (s: GameState) => isOpen(s.game.board, cell);

// The Demo kit's arrivals (spec chunk 07, issue #77) and Record's on the
// ladders (spec chunk 08, issue #104), each at the class level whose grant
// brings it. They print, but close no stretch (#80). The capstones arrive
// by conquest, at the burst, on no ladder.
const DEMO_ARRIVING: readonly (ModuleType | CableType)[] = ["reverb", "delay", "striker", "filter", "pulse", "mult", "maul", "inverter", "formant", "noise"];
const RECORD_ARRIVING: readonly (ModuleType | CableType)[] = ["chorus", "drone", "sync", "pad", "sequencer", "lance", "supersaw"];
const ARRIVING: readonly (ModuleType | CableType)[] = [...DEMO_ARRIVING, ...RECORD_ARRIVING];

// Each one's target, read off the ladders (levels.ts): `Mixer opens (Lv 0)`,
// `Roadie Lv 3 (3h on the class)`.
function arrivalTarget(type: ModuleType | CableType): string {
  const at = arrivalOf(type);
  if (!at) throw new Error(`pace runner: ${type} arrives on no ladder`);
  return at.level === 0 ? `${title(at.habitClass)} opens (Lv 0)` : `${title(at.habitClass)} Lv ${at.level} (${at.hours}h on the class)`;
}

const nameOf = (type: ModuleType | CableType) => (isCableType(type) ? cableName(type) : moduleName(type as ModuleType));
const ARRIVALS = ARRIVING.map((type) => ({ type, name: nameOf(type), target: arrivalTarget(type) }));
// The kit the report follows on the board: every arrival, then the burst's.
const KIT = [...ARRIVING, ...burstTypes()].map((type) => ({ type, name: nameOf(type) }));

const arrived = (type: ModuleType | CableType) => (s: GameState) => {
  const grants = grantsOf(s);
  return (grants.arrived as string[]).includes(type) || (grants.arrivedCables as string[]).includes(type);
};

// A type's or cable type's first placement (spec 07 addendum, issue #80):
// on the board, not only arrived. Every type and cable type the engine
// declares, in declaration order.
const CABLE_TYPES: readonly CableType[] = ["patch", "mult", "inverter", "sync"];
const placedOn = (type: ModuleType | CableType) => (s: GameState) =>
  s.game.board.placements.some((p) => p.module === type) || s.game.board.cables.some((c) => c.type === type);

// Its target: after its arrival, and for the Demo kit before the Obsidian,
// where the modified walls make each the answer.
function placedTarget(type: ModuleType | CableType): string {
  // The first Corundum's arrivals (issue #102) are on no ladder.
  if (burstTypes().includes(type as ModuleType)) return "after the burst";
  // On no ladder: the opening kit (levels.ts, `opening`).
  if (!arrivalOf(type)) return "at the start (0h)";
  const after = `after ${arrivalTarget(type)}`;
  return DEMO_ARRIVING.includes(type) ? `${after}, before the Obsidian` : after;
}

const PLACED = [...MODULE_TYPES, ...CABLE_TYPES].map((type) => ({
  id: `placed:${type}`,
  label: `${isCableType(type) ? cableName(type) : moduleName(type as ModuleType)} first placed`,
  target: placedTarget(type),
  reached: placedOn(type),
}));

// The first conquest of a wall carrying each modifier: an owned cell whose
// authored wall carries it. Each modifier's target names where it first
// sits on the map.
const MODIFIER_TARGETS: Record<Modifier, string> = {
  pressureDouble: "the ring-1 Basalt (Sketch, 0–15h)",
  armOnly: "the marked Flint, after Roadie opens (Sketch, 0–15h)",
  regenX4: "the ring-3 Gneiss (−2,−1), with the Maul, before the Obsidian (Demo)",
  noDamageBeside: "the ring-3 Gneiss (−3,1), with the Inverter and a Delay, before the Obsidian (Demo)",
  noCables: "the ring-3 Gneiss (2,−3), with the Striker, before the Obsidian (Demo)",
  twinned: "the ring-3 Gneisses (3,−2) and (3,−1), with the Pulse, before the Obsidian (Demo)",
  onlyPulse: "the ring-4 Granite (1,3), with a Pulse beside it (Record)",
  breatherOnly: "the ring-4 Quartz (−4,2), fought in breathers (Record)",
  oneSource: "the ring-4 Corundum (−4,0), with one heavy Arm on the Obsidian (−3,0) (Record)",
  pressureReach: "the ring-4 Granite (−1,−3), with a Filter or a Guard Plate (Record)",
};
const modifiedConquered = (modifier: Modifier) => (s: GameState) => s.game.board.open.some((cell) => wallAt(cell)?.modifier === modifier);

const MODIFIED = MODIFIERS.map((m) => ({
  id: `modified:${m}`,
  label: `First ${modifierName(m)} wall conquered`,
  target: MODIFIER_TARGETS[m],
  reached: modifiedConquered(m),
}));

// Whether any Arm strikes a wall other than the one it faces (issue #101).
const retargeting = (s: GameState) => s.game.rates.arms.some((a) => a.role === "strike" && a.retargeted);

// The era's end: the prestige count (spec chunk 06, issue #64).
const prestigedAtLeast = (count: number) => (s: GameState) => s.game.prestiges >= count;

export const PROGRESSION_MILESTONES: MilestoneProbe[] = [
  ...CLASSES.map((c) => ({ id: `class-open:${c}`, label: `${title(c)} opens`, target: CLASS_OPENS[c], reached: classOpen(c) })),
  ...WALLS.map((w) => ({
    id: `wall:${w.kind.toLowerCase()}`,
    label: `First ${w.kind} conquered`,
    target: w.target,
    reached: kindConquered(w.kind.toLowerCase() as WallKind),
  })),
  { id: "wall:marked-flint", label: "Marked Flint conquered", target: "after Roadie opens (Sketch, 0–15h)", reached: cellConquered(FLINT_CELL), closesStretch: false },
  { id: "wall:marked-schist", label: "Marked Schist conquered", target: "about 8–12h (spec 05)", reached: cellConquered(SCHIST_CELL), closesStretch: false },
  ...CLASSES.map((c) => ({ id: `class-level-5:${c}`, label: `${title(c)} level 5`, target: "8h on the class", reached: classAtLevel(c, 5), closesStretch: false })),
  ...ARRIVALS.map((a) => ({ id: `arrives:${a.type}`, label: `${a.name} arrives`, target: a.target, reached: arrived(a.type), closesStretch: false })),
  ...PLACED,
  ...MODIFIED,
  { id: "first-prestige", label: "First prestige (Sketch gate)", target: "8–10h, Demo by 15h", reached: prestigedAtLeast(1), closesStretch: false, window: { demo: "opens" } },
  // Demo begins at the first prestige (spec chunk 07, issue #67). The first
  // prestige and Demo's start open the judged window; they close no stretch.
  { id: "arc:demo", label: "Demo begins", target: "the first prestige, by 15h", reached: demoBegun, closesStretch: false },
  { id: "second-era-ends", label: "Second era ends", target: "4–8h after the first (spec 06)", reached: prestigedAtLeast(2), closesStretch: false },
  { id: "third-era-ends", label: "Third era ends", target: "4–8h after the second (spec 06)", reached: prestigedAtLeast(3), closesStretch: false },
  { id: "gate:obsidian", label: "Obsidian conquered (Demo gate)", target: "55–60h", reached: kindConquered("obsidian"), window: { demo: "closes", record: "opens" } },
  // Record begins at the first Obsidian (spec chunk 08, issue #92).
  { id: "arc:record", label: "Record begins", target: "the first Obsidian, 55–60h", reached: recordBegun, closesStretch: false },
  // Arms retarget from Record on (issue #101): an Arm strikes a wall it
  // doesn't face. Not a placement, so it closes no stretch.
  { id: "first-retarget", label: "First retarget", target: "after Record begins, 55–60h on", reached: retargeting, closesStretch: false },
  { id: "gate:corundum", label: "Corundum conquered (Record gate)", target: "140h", reached: kindConquered("corundum"), window: { record: "closes" } },
  { id: "burst", label: "Burst", target: "the first Corundum, 130–140h", reached: burstOpen, closesStretch: false },
  { id: "gate:master", label: "Master finished (Encore opens)", target: "250h" },
];

// ── The scripted player's seams ───────────────────────────────────────────

// What a tending hook may touch: the current state and wall clock to read,
// and the engine's two doors to change it. Each door moves the turn to the
// state it returns, and `advance` moves the wall clock by its seconds.
export interface PaceTurn {
  readonly state: GameState;
  readonly now: number;
  // The credited hours at which the current era began: 0, or the hours
  // at the last prestige (issue #64).
  readonly eraStartHours: number;
  apply(action: Action): ApplyResult;
  advance(seconds: number, mode: AdvanceMode): AdvanceResult;
}

// Between sessions the player tends in upgrade mode first, then takes the
// banked breather (ADR-0095). Each hook is a named seam a later chunk
// fills; a hook stays empty until the engine has the thing it acts on.
export interface TendingHooks {
  takeBankedBreathers(turn: PaceTurn): void;
  buyCheapestFader(turn: PaceTurn): void;
  placeAllowance(turn: PaceTurn): void;
  patchChargeToNearestWall(turn: PaceTurn): void;
  prestigeWhenWorthwhile(turn: PaceTurn): void;
}

export const DEFAULT_TENDING: TendingHooks = {
  takeBankedBreathers: takeBreatherInFull,
  buyCheapestFader,
  placeAllowance: followGoal,
  // The Goal-following layout (issue #55) already patches into the Goal's
  // wall when that makes it fall soonest.
  patchChargeToNearestWall: () => {},
  prestigeWhenWorthwhile,
};

// The fader step (spec chunk 06, issue #64): the player buys the cheapest
// affordable ν fader, channel or bus, one level at a time, until none is
// affordable. Ties keep the console's order. Arete faders are the prestige
// step's. From Demo on (issue #76) the player turns the console's Auto on
// and the engine's auto-buy run does it: turning it on runs one, and every
// later entry into upgrade mode runs another. Before Demo the player
// clicks the same faders the run would buy, in the same order.
export function buyCheapestFader(turn: PaceTurn): void {
  if (autoBuyShown(turn.state)) {
    must(turn.apply({ type: "setAutoBuy", on: true }), "turning Auto on");
    return;
  }
  for (let fader = cheapestAffordableFader(turn.state); fader !== null; fader = cheapestAffordableFader(turn.state)) {
    must(turn.apply({ type: "buyFader", fader }), "buying a fader");
  }
}

// Buys the cheapest affordable fader among those `faders` lists, a level
// at a time, until none is affordable. Ties keep the list's order.
function buyCheapestOf(turn: PaceTurn, faders: (state: GameState) => FaderId[]): void {
  for (;;) {
    const state = turn.state;
    let cheapest: { fader: FaderId; cost: Num } | null = null;
    for (const fader of faders(state)) {
      if (!affordable(state, fader)) continue;
      const cost = costOf(state, fader);
      if (cheapest === null || lt(cost, cheapest.cost)) cheapest = { fader, cost };
    }
    if (cheapest === null) return;
    must(turn.apply({ type: "buyFader", fader: cheapest.fader }), "buying a fader");
  }
}

// The prestige step (spec chunk 06, issue #64): at each visit the player
// reads the Arete the era would bank per credited hour of the era, and ends
// the era at the first visit where that has stopped rising since the last.
// An era worth no Arete reads as nothing, so the first Arete is always a
// rise. Then it spends all its Arete on the master faders, cheapest first.
// The last reading is kept per turn, so each run reads its own.
// From Demo on, the player holds the era while the Goal's wall is falling
// and will be down within the hours the era has already run (issue #77):
// a prestige zeroes the faders that feed the fight, and the wall
// regenerates whole.
const lastAretePerHour = new WeakMap<PaceTurn, { prestiges: number; perHour: number }>();

export function prestigeWhenWorthwhile(turn: PaceTurn): void {
  const state = turn.state;
  if (state.game.mode !== "upgrade") return;
  const eraHours = creditedHoursOf(state) - turn.eraStartHours;
  const perHour = eraHours > 0 ? prestigeGainOf(state).toNumber() / eraHours : 0;
  const last = lastAretePerHour.get(turn);
  const before = last !== undefined && last.prestiges === state.game.prestiges ? last.perHour : 0;
  lastAretePerHour.set(turn, { prestiges: state.game.prestiges, perHour });
  if (perHour === 0 || perHour > before || !prestigeAvailable(state)) return;
  const targets = goalWalls(state);
  if (demoBegun(state) && targets && secondsToFall(state, targets) <= eraHours * 3600) return;
  must(turn.apply({ type: "prestige" }), "prestiging");
  buyCheapestOf(turn, masterFaders);
}

// The breather step (spec chunk 04, issue #45): the player takes the
// banked breather, runs breather time for its whole length, and dismisses
// the result, so the next session starts from upgrade mode.
export function takeBreatherInFull(turn: PaceTurn): void {
  const banked = turn.state.game.breather.banked;
  if (!banked) return;
  must(turn.apply({ type: "takeBreather", now: turn.now }), "taking the breather");
  turn.advance(banked.seconds, "breather");
  must(turn.apply({ type: "dismissBreatherResult" }), "dismissing the breather's result");
}

// The greedy placement (spec chunk 02, issue #28; chunk 03, issue #35).
// The player fills its oscillator allowance one oscillator at a time, then
// its modulator allowance one modulator at a time with every facing, then
// its cable allowance one Patch at a time, each step keeping the candidate
// that most raises the board's total ν/s. Every candidate is a short run of
// actions tried through `apply` on the current state, which is pure, so a
// trial changes nothing and a refused one is dropped; only the best is
// applied through the turn. An oscillator or modulator is placed even when
// it raises nothing, since a placed module costs nothing; a cable is left
// unused unless it raises total ν/s. Ties keep the first candidate in
// arrived-type, owned-cell, facing, then target order, so the run is
// deterministic. Nothing placed is ever moved, turned or unplugged: a later
// chunk may teach the player to rearrange. Patching into walls for damage
// is chunk 05's, once damage leads to a milestone.
// With `keep`, a candidate whose resulting state it rejects is dropped:
// the fight layout uses it so the ν/s pass never slows the wall's fall.
// The runner's optional plays (chunk 07 review).
export interface RunnerOptions {
  // Swap a cross-category oscillator onto a full board with its pattern
  // closed in the same step. On by default since the stacking cap
  // (docs/build-log.md, Chunk 07, Stacking cap): before it, the swap found
  // a Formant stacking a Guard Plate's, a Filter's and a Reverb's channel
  // and the fader economy ran away. `false` turns it off.
  crossCategorySwaps?: boolean;
}

export function placeAllowanceGreedily(turn: PaceTurn, keep?: (state: GameState) => boolean, options: RunnerOptions = {}): void {
  while (applyBest(turn, oscillatorCandidates(turn.state), true, keep));
  while (applyBest(turn, modulatorCandidates(turn.state), true, keep));
  while (applyBest(turn, effectCandidates(turn.state), false, keep));
  while (applyBest(turn, armCandidates(turn.state), false, keep));
  // A Sync before the cables (issue #104): it is scarce, and a cable laid
  // first can cross the line it needs.
  while (applyBest(turn, syncCandidates(turn.state), false, keep));
  while (applyBest(turn, cableCandidates(turn.state), false, keep));
  // A cable can make a later Effect worth placing (a Formant's Effect
  // neighbour, a Delay relaying a patched modulator), so Effects go again.
  while (applyBest(turn, effectCandidates(turn.state), false, keep));
  while (applyBest(turn, closingCandidates(turn.state), false, keep));
  // A cross-category oscillator closed in one step (chunk 07 review): on
  // a full board one placed alone resonates with nothing, so the greedy
  // pass never puts it down for the closing step to finish.
  if (options.crossCategorySwaps !== false) while (applyBest(turn, crossCategoryCandidates(turn.state), false, keep));
}

// Each arrived cross-category oscillator on each owned cell (lifting an
// oscillator already there), each with every way the closing step finds
// to complete its pattern from there.
function crossCategoryCandidates(state: GameState): Candidate[] {
  const board = state.game.board;
  const grants = grantsOf(state);
  const types = grants.arrived.filter((m) => isOscillator(m) && patternOf(m) !== null && crossCategory(patternOf(m)!));
  const out: Candidate[] = [];
  for (const module of types) {
    for (const cell of board.open) {
      const held = moduleAt(board, cell);
      if (held && (held.module === module || !isOscillator(held.module))) continue;
      const prefix: Action[] = [...(held ? [{ type: "removeModule", cell } as Action] : []), { type: "placeModule", module, cell }];
      let placed: GameState = state;
      let refused = false;
      for (const action of prefix) {
        const result = apply(placed, action);
        if (!result.ok) refused = true;
        placed = result.state;
        if (refused) break;
      }
      if (refused) continue;
      for (const closing of closingCandidates(placed)) {
        // Only the closing of the one just placed.
        if (!closesAt(closing, cell)) continue;
        out.push([...prefix, ...closing]);
      }
    }
  }
  return out;
}

// Whether a closing run is for the oscillator on `cell`: a cable in ends
// there, or (with no cable needed) a partner lands beside it.
function closesAt(closing: Candidate, cell: Cell): boolean {
  return closing.some((action) => {
    switch (action.type) {
      case "patchCable":
      case "repatchCable":
        return sameCell(action.target, cell);
      case "placeModule":
        return distance(action.cell, cell) === 1;
      default:
        return false;
    }
  });
}

// Whether a pattern asks for more than oscillators: a partner from another
// category, or a cable in (the cross-category types, issue #75).
function crossCategory(pattern: Pattern): boolean {
  const rules = Array.isArray(pattern.partner) ? (pattern.partner as readonly PartnerRule[]) : [pattern.partner as PartnerRule];
  return pattern.cabled === true || rules.some((r) => r.kind === "category" && r.category !== "oscillator");
}

// Every way to close a placed cross-category oscillator's pattern (issue
// #77): for one orientation, each partner cell gets a module of the
// category it asks for (one from the allowance, or a placed one moved
// there), and a `cabled` pattern gets a cable in (a free modulator's
// Patch, or a placed cable's leg re-aimed). The greedy pass places these
// oscillators one step at a time, so without this a Formant would wait
// for an Effect and a cable to land beside it by chance.
function closingCandidates(state: GameState): Candidate[] {
  const board = state.game.board;
  const grants = grantsOf(state);
  const out: Candidate[] = [];
  for (const rate of state.game.rates.oscillators) {
    const pattern = patternOf(rate.module);
    if (!pattern || !crossCategory(pattern) || rate.instances.length > 0) continue;
    const origin = rate.cell;
    const cableIn: Candidate[] = !pattern.cabled || board.cables.some((c) => legsOf(c).some((leg) => sameCell(leg, origin)))
      ? [[]]
      : [
          ...board.placements.filter((p) => isModulator(p.module) && !cableFrom(board, p.cell)).map((p): Candidate => [{ type: "patchCable", cable: "patch", source: p.cell, target: origin }]),
          ...board.cables.filter((c) => legCharges(c.type)).flatMap((c) =>
            legsOf(c).map((_, leg): Candidate => [{ type: "repatchCable", source: c.source, target: origin, leg: leg as 0 | 1 }])),
        ];
    for (const orientation of patternCells(board, pattern, { cell: origin, module: rate.module })) {
      let ways: Candidate[] = [[]];
      for (const { cell, rule, counts } of orientation) {
        const fills = fillsFor(state, grants, cell, rule, counts);
        ways = ways.flatMap((way) => fills.map((fill) => [...way, ...fill]));
      }
      for (const way of ways) for (const cable of cableIn) if (way.length + cable.length > 0) out.push([...way, ...cable]);
    }
  }
  // A mirror image can land on the same cells: try each run once.
  const seen = new Set<string>();
  return out.filter((c) => {
    const key = JSON.stringify(c);
    return !seen.has(key) && (seen.add(key), true);
  });
}

// The ways to make `cell` hold a partner `rule` admits: nothing to do when
// it already does, or when it counts as a type the rule admits (a Chorus
// bordering the oscillator, #98); on an owned cell, each arrived type of the asked-for
// category while its allowance has room. An oscillator in the way is
// lifted first, since a full board would otherwise never take an Effect;
// any other module stays. Moving a placed partner over was tried and
// left out: it multiplied the trials past what a 250-hour run can afford.
function fillsFor(state: GameState, grants: Grants, cell: Cell, rule: PartnerRule, counts?: ModuleType): Candidate[] {
  const board = state.game.board;
  const held = moduleAt(board, cell);
  const admits = (module: ModuleType): boolean => {
    if (rule.kind === "any") return true;
    if (rule.kind === "breather") return isBreatherOscillator(module);
    return rule.kind === "type" ? module === rule.module : categoryOf(module) === rule.category;
  };
  if ((held && admits(held.module)) || (counts && admits(counts))) return [[]];
  if (held && !isOscillator(held.module)) return [];
  if (!isOpen(board, cell)) return [];
  const clear: Action[] = held ? [{ type: "removeModule", cell }] : [];
  const room = (module: ModuleType) => placedCount(board, categoryOf(module)) < grants.allowance[categoryOf(module)];
  return grants.arrived.filter((m) => admits(m) && room(m)).map((module): Candidate => [...clear, { type: "placeModule", module, cell }]);
}

// Each arrived Effect on each owned cell, in each facing (spec chunk 07,
// issue #77). An Effect goes down only where it raises ν/s: a Reverb
// beside the oscillators, a Filter facing the wall that presses on the
// most ν, a Delay copying a modulator onto an oscillator. Oscillators fill
// the board first, so an Effect may also take an oscillator's cell, when
// that still raises ν/s.
function effectCandidates(state: GameState): Candidate[] {
  const board = state.game.board;
  return facedCandidates(state, grantsOf(state).arrived.filter(isEffect)).map((candidate) => {
    const cell = (candidate[0] as Extract<Action, { type: "placeModule" }>).cell;
    const held = moduleAt(board, cell);
    return held && isOscillator(held.module) ? [{ type: "removeModule", cell } as Action, ...candidate] : candidate;
  });
}

type Candidate = Action[];

// The breather's share of credited time (issue #104): a breather runs for
// the credited time before it ÷ 5 (5–15 min), so a 50-minute session banks
// 10 minutes.
const BREATHER_SHARE = 1 / 5;

// The ν/s a layout is worth: from Record on (issue #104) its flow ν/s plus
// its breather ν/s weighted by the breather's share of credited time, so a
// Drone or a Pad goes where breather ν/s gains the most. Before Record,
// flow ν/s alone, as the earlier chunks were tuned.
export function layoutWorth(state: GameState): Num {
  const rates = state.game.rates;
  return recordBegun(state) ? add(rates.total, mul(rates.breatherTotal, BREATHER_SHARE)) : rates.total;
}

// Tries each candidate from the current state and applies the one that
// most raises the layout's worth. With `always`, the best is applied even when it
// raises nothing. Returns whether one was applied.
function applyBest(turn: PaceTurn, candidates: Candidate[], always: boolean, keep?: (state: GameState) => boolean): boolean {
  let best: { candidate: Candidate; total: Num } | null = null;
  const trialOf = trials(turn.state);
  for (const candidate of candidates) {
    const trial = trialOf(candidate);
    if (trial === null || (keep && !keep(trial))) continue;
    const total = layoutWorth(trial);
    if (best === null || gt(total, best.total)) best = { candidate, total };
  }
  if (best === null) return false;
  if (!always && !gt(best.total, layoutWorth(turn.state))) return false;
  for (const action of best.candidate) must(turn.apply(action), `the pace runner's ${action.type}`);
  return true;
}

// The state after a candidate's actions from `state`, or null when any is
// refused. Candidates share prefixes (a placement, then each number of
// turns), so each prefix's state is kept and `apply` runs once per prefix:
// a faced type's six facings cost six applies, not twenty-one.
function trials(state: GameState): (candidate: Candidate) => GameState | null {
  const after = new Map<string, GameState | null>();
  const from = layoutView(state);
  return (candidate) => {
    let trial: GameState | null = from;
    let key = "";
    for (const action of candidate) {
      key += JSON.stringify(action);
      const known = after.get(key);
      if (known !== undefined) {
        trial = known;
      } else {
        const result = apply(trial!, action);
        trial = result.ok ? result.state : null;
        after.set(key, trial);
      }
      if (trial === null) return null;
    }
    return trial;
  };
}

function oscillatorCandidates(state: GameState): Candidate[] {
  const { game } = state;
  return grantsOf(state).arrived.filter(isOscillator).flatMap((module) =>
    game.board.open.map((cell): Candidate => [{ type: "placeModule", module, cell }]));
}

// The arrived cables with one leg. A Mult's two legs are proposed apart
// (issue #77), over the few cells worth a leg, since every pair of the
// lifetime board would be thousands of trials.
// A Sync starts from an oscillator, not a modulator's jack (issue #93).
function oneLegCables(state: GameState): CableType[] {
  return grantsOf(state).arrivedCables.filter((cable) => legCount(cable) === 1 && cableSource(cable) === "modulator");
}

// Each arrived one-leg cable from each placed modulator to each cell of
// the lifetime board, and each Mult onto two cells that take charge (an
// oscillator, a striking Arm) within reach; `apply` refuses what isn't a
// valid target.
function cableCandidates(state: GameState): Candidate[] {
  const { game } = state;
  const sources = game.board.placements.filter((p) => isModulator(p.module)).map((p) => p.cell);
  const charged = game.board.placements.filter((p) => takesCharge(p.module)).map((p) => p.cell);
  return [
    ...oneLegCables(state).flatMap((cable) =>
      sources.flatMap((source) =>
        patchTargets(state, source, []).map((target): Candidate => [{ type: "patchCable", cable, source, target }]))),
    ...sources.flatMap((source) => multsFrom(state, source, charged.filter((c) => distance(c, source) <= 3))),
  ];
}

// A Sync (issue #104) from each placed oscillator with none leaving it to
// each oscillator two or three cells off (touching ones are refused), while
// the Sync allowance has room. Kept only where it raises ν/s: it closes a
// pattern across a gap.
function syncCandidates(state: GameState): Candidate[] {
  const board = state.game.board;
  const syncs = CABLE_TYPES.filter((type) => joinsOscillators(type) && grantsOf(state).arrivedCables.includes(type));
  const out: Candidate[] = [];
  for (const cable of syncs) {
    if (cablesIn(board, cablePool(cable)) >= allowanceOf(grantsOf(state), cablePool(cable))) continue;
    const oscillators = board.placements.filter((p) => isOscillator(p.module)).map((p) => p.cell);
    for (const source of oscillators) {
      if (cableFrom(board, source)) continue;
      for (const target of oscillators) {
        const apart = distance(source, target);
        if (apart >= 2 && apart <= 3) out.push([{ type: "patchCable", cable, source, target }]);
      }
    }
  }
  return out;
}

// The cells a one-leg cable from `source` is worth ending on (issue #104):
// within a cable's length, those holding a module that takes charge, and
// the fight's walls. A leg anywhere else changes neither ν/s nor any
// target's fall, so it never wins a step; trying every cell of the
// lifetime board made each Record replan tens of seconds long.
function patchTargets(state: GameState, source: Cell, walls: readonly Cell[]): Cell[] {
  const charged = state.game.board.placements.filter((p) => takesCharge(p.module)).map((p) => p.cell);
  return [...charged, ...walls].filter((t, i, all) => distance(source, t) <= 3 && !sameCell(t, source) && all.findIndex((o) => sameCell(o, t)) === i);
}

// Each arrived modulator on each owned cell, in each of the six facings: a
// placement (which faces NE) and then that many clockwise turns. A
// facing-free modulator has the placement alone.
function modulatorCandidates(state: GameState): Candidate[] {
  return facedCandidates(state, grantsOf(state).arrived.filter(isModulator));
}

// Each arrived Arm likewise (issue #55). An Arm goes down only where it
// raises ν/s, so a Guard Plate lands where it shields the most ν and a
// Blade is left in the tray unless the fight layout feeds it.
function armCandidates(state: GameState): Candidate[] {
  return facedCandidates(state, grantsOf(state).arrived.filter(isArm));
}

function facedCandidates(state: GameState, modules: ModuleType[]): Candidate[] {
  const { game } = state;
  return modules.flatMap((module) =>
    game.board.open.flatMap((cell) => {
      const place: Action = { type: "placeModule", module, cell };
      if (!hasFacing(module)) return [[place]];
      return [0, 1, 2, 3, 4, 5].map((turns): Candidate => [
        place,
        ...Array.from({ length: turns }, (): Action => ({ type: "rotateModule", cell, turn: "clockwise" })),
      ]);
    }));
}

// ── The Goal-following player (spec chunk 05, issue #55) ─────────────────

// The walls the Goal asks to bring down, while it names one, most useful
// first: `Reach Flint` is done by conquering any wall bordering the marked
// Flint, and of the two Basalts the one beside it also serves that next
// Goal. Null when the Goal names no wall.
export function goalWalls(state: GameState): Cell[] | null {
  const standing = (cells: readonly Cell[]) => cells.filter((cell) => cellKind(state.game.board, cell) === "wall");
  switch (goalOf(state)) {
    case "Conquer Shale":
      return standing([SHALE_CELL]);
    case "Conquer Basalt":
      return standing([...BASALT_CELLS].sort((a, b) => Number(distance(b, FLINT_CELL) === 1) - Number(distance(a, FLINT_CELL) === 1)));
    case "Reach Flint":
      return standing(neighbours(FLINT_CELL));
    case "Conquer Flint":
      return standing([FLINT_CELL]);
    case "Conquer Schist":
      return standing([SCHIST_CELL]);
    case "Conquer Gneiss":
      return standingOfKind(state, "gneiss");
    case "Conquer Obsidian":
      return afterGneiss(state);
    case "Conquer Granite":
      return standingOfKind(state, "granite");
    case "Conquer Quartz":
      return standingOfKind(state, "quartz");
    case "Conquer Corundum":
      return standingOfKind(state, "corundum");
    case PRESTIGE_GOAL:
      // In Demo and Record the era can end while a wall is still to fight:
      // the player keeps fighting the wall the list names next (issues
      // #77, #92), until the arc's last kind leaves nothing to name.
      return wallsBehindPrestige(state);
    default:
      return null;
  }
}

// The modifiers authored as Demo puzzles (spec 07 addendum): walls the
// runner fights once the first Gneiss is down, before the Obsidian.
const DEMO_PUZZLES: readonly Modifier[] = ["regenX4", "noDamageBeside", "noCables", "twinned"];

// After the first Gneiss (spec 07 addendum, issue #82): the standing Demo
// puzzle walls an owned cell borders; then, for a `No cables` puzzle no
// owned cell borders yet (it sits past ring 2's unowned walls, and only a
// Striker beside it answers it), the standing ring-2 walls beside it that
// one does, its way in (issue #84), and for a Twinned pair no owned cell
// borders, the standing ring-2 wall beside both (issue #85); then the
// nearest Obsidians. Every target is weighed, so
// the soonest to fall is fought.
function afterGneiss(state: GameState): Cell[] {
  const board = state.game.board;
  const standing = (cell: Cell) => cellKind(board, cell) === "wall";
  const bordered = (cell: Cell) => board.open.some((o) => distance(o, cell) === 1);
  const puzzles = lifetimeCells().filter((cell) => {
    const modifier = wallAt(cell)?.modifier;
    return modifier != null && DEMO_PUZZLES.includes(modifier) && standing(cell);
  });
  const reachable = (p: Cell) => poolCells(p).some(bordered);
  // A `No cables` wall's way in is any ring-2 wall beside it; a Twinned
  // pair's (issue #85) is a ring-2 wall bordering both, where the Pulse
  // that answers it stands.
  const waysIn = (p: Cell): Cell[] => {
    if (cableEndsBeside(wallOf(p)) && twinOf(p) === null) return [];
    const pool = poolCells(p);
    return lifetimeCells().filter((c) => ring(c) === 2 && pool.every((w) => distance(c, w) === 1) && standing(c) && bordered(c));
  };
  const ways = puzzles.filter((p) => !reachable(p)).flatMap(waysIn).filter((c, i, all) => all.findIndex((o) => sameCell(o, c)) === i);
  return [...puzzles.filter(reachable), ...ways, ...standingOfKind(state, "obsidian")];
}

// The lit walls of a kind nearest the owned cells (spec chunk 07, issue
// #77): those an Arm could border, when any does; plain before modified,
// then map order. The farther ones are left out: every target is
// weighed in every trial of the fight layout.
// The wall the Goal would name after Prestige, in Demo and Record.
function wallsBehindPrestige(state: GameState): Cell[] | null {
  const board = state.game.board;
  if (board.arc === "demo") {
    if (kindOpen(board, "obsidian")) return null;
    return kindOpen(board, "gneiss") ? afterGneiss(state) : standingOfKind(state, "gneiss");
  }
  if (board.arc === "record") {
    const next = RECORD_KINDS.find((kind) => !kindOpen(board, kind));
    return next ? standingOfKind(state, next) : null;
  }
  return null;
}

const RECORD_KINDS: readonly WallKind[] = ["granite", "quartz", "corundum"];

function standingOfKind(state: GameState, kind: WallKind): Cell[] {
  const board = state.game.board;
  const near = (cell: Cell) => Math.min(...board.open.map((o) => distance(o, cell)));
  const walls = lifetimeCells()
    .filter((cell) => wallAt(cell)?.kind === kind && cellKind(board, cell) === "wall")
    .map((cell, i) => ({ cell, i, near: near(cell), plain: wallAt(cell)!.modifier === null ? 0 : 1 }));
  const nearest = Math.min(...walls.map((w) => w.near));
  return walls
    .filter((w) => w.near === nearest)
    .sort((a, b) => a.plain - b.plain || a.i - b.i)
    .map((w) => w.cell);
}

// Seconds of flow until the soonest of these walls falls under the
// state's rates: HP ÷ net, Infinity while none is losing HP.
export function secondsToFall(state: GameState, targets: readonly Cell[]): number {
  return soonestFall(state, targets).seconds;
}

// The soonest fall and which target it is (its index, so the earlier,
// more useful target wins a tie); index targets.length when none falls.
function soonestFall(state: GameState, targets: readonly Cell[]): { seconds: number; rank: number } {
  let best = { seconds: Infinity, rank: targets.length };
  for (const rate of state.game.rates.walls) {
    const rank = targets.findIndex((t) => sameCell(t, rate.cell));
    if (rank === -1) continue;
    const seconds = rate.breatherDamage ? breatherFall(rate) : gt(rate.net, 0) ? wallHp(state.game.board, rate.cell).toNumber() / rate.net.toNumber() : Infinity;
    if (!Number.isFinite(seconds)) continue;
    if (seconds < best.seconds || (seconds === best.seconds && rank < best.rank)) best = { seconds, rank };
  }
  return best;
}

// The state a trial or a plan lays out on (issue #104): the same, with the
// session history and practice log left out. No layout action reads them,
// and every apply copies the whole state, so by 150 credited hours the
// history was most of what each trial copied. The actions a plan chooses
// are applied to the real state.
function layoutView(state: GameState): GameState {
  return { ...state, records: { ...state.records, sessionRecords: [], practiceLog: [] } };
}

// An `Only in breathers` wall's fall (issue #104), in credited seconds:
// flow regenerates it whole, so it falls only where one breather takes it
// from full, at 2× its breather damage less its regen. A breather is a
// fifth of the credited time before it, so its seconds count five times.
const BREATHER_SECONDS = 10 * 60;

function breatherFall(rate: WallRate): number {
  const net = mul(rate.breatherDamage!, BREATHER_DAMAGE).sub(rate.breatherRegen ?? rate.regen).toNumber();
  if (!(net > 0)) return Infinity;
  const seconds = rate.full.toNumber() / net;
  return seconds <= BREATHER_SECONDS ? seconds / BREATHER_SHARE : Infinity;
}

// A layout under construction: a trial state and the actions that built
// it, every one taken by `apply`. It is itself a PaceTurn (that never
// advances), so the greedy placement can build on it.
class Plan implements PaceTurn {
  readonly actions: Action[] = [];
  // A plan lays out a board; no era ends in one.
  readonly eraStartHours = 0;
  public state: GameState;
  constructor(state: GameState, readonly now: number) {
    this.state = layoutView(state);
  }
  apply(action: Action): ApplyResult {
    const result = apply(this.state, action);
    if (result.ok) {
      this.state = result.state;
      this.actions.push(action);
    }
    return result;
  }
  advance(): AdvanceResult {
    throw new Error("pace runner: a plan does not advance");
  }
  applyAll(actions: readonly Action[]): void {
    for (const action of actions) must(this.apply(action), `the pace runner's planned ${action.type}`);
  }
}

// An empty board: every module lifted, which unplugs every cable.
function clearedPlan(state: GameState, now: number): Plan {
  const plan = new Plan(state, now);
  for (const placement of state.game.board.placements) must(plan.apply({ type: "removeModule", cell: placement.cell }), "lifting a module");
  return plan;
}

const turns = (cell: Cell, facing: number): Action[] =>
  Array.from({ length: facing }, (): Action => ({ type: "rotateModule", cell, turn: "clockwise" }));

function emptyOwnedCells(state: GameState): Cell[] {
  return state.game.board.open.filter((cell) => !moduleAt(state.game.board, cell));
}

// The layout that brings the Goal's wall down soonest, ties by ν/s:
// on each cell bordering the wall, the striking Arm that hits it hardest
// per charge, facing it (issue #77; the Blade alone before Demo); then,
// one at a time, the step that most shortens the fall: a modulator
// placement, a Patch, Mult or Inverter, an Arm swapped for another type,
// or an Effect; then the Arms no modulator feeds are lifted, and the rest
// of the allowance goes down by ν/s, as before.
function fightLayout(state: GameState, now: number, targets: readonly Cell[], options: RunnerOptions, prefer?: ArmType): Plan {
  const plan = clearedPlan(state, now);
  const grants = grantsOf(plan.state);
  const room = Math.min(grants.allowance.arm, grants.allowance.modulator);
  let placed = 0;
  // Cells beside the more useful targets take their Arms first (issue
  // #84), so a newly owned cell beside a puzzle isn't left armless when
  // the allowance runs out on cells facing the Obsidians.
  const rank = (cell: Cell) => {
    const ranks = armTargets(targets).map((t, i) => (distance(t, cell) === 1 ? i : Infinity));
    return Math.min(Infinity, ...ranks);
  };
  const cells = emptyOwnedCells(plan.state).map((cell, i) => ({ cell, i, rank: rank(cell) }));
  cells.sort((a, b) => a.rank - b.rank || a.i - b.i);
  for (const { cell } of cells) {
    if (placed >= room) break;
    const arm = (prefer && armOn(cell, prefer, targets)) || heaviestArmFor(plan.state, cell, targets);
    if (!arm) continue;
    plan.applyAll(arm);
    placed++;
  }
  // Soonest fall; while none falls, the most damage on the Goal's walls,
  // so feeders that only together outpace the regen still go down; then
  // ν/s, then the more useful target.
  const score = (s: GameState) => {
    const fall = soonestFall(s, targets);
    // An `Only in breathers` wall's damage is its breather damage (#104).
    const damage = s.game.rates.walls.filter((w) => targets.some((t) => sameCell(t, w.cell))).reduce((sum, w) => sum + (w.breatherDamage ?? w.damage).toNumber(), 0);
    return { time: fall.seconds, damage, rate: s.game.rates.total, rank: fall.rank };
  };
  type Scored = ReturnType<typeof score>;
  const better = (a: Scored, b: Scored) => {
    if (a.time !== b.time) return a.time < b.time;
    if (!Number.isFinite(a.time) && a.damage !== b.damage) return a.damage > b.damage;
    if (gt(a.rate, b.rate) || gt(b.rate, a.rate)) return gt(a.rate, b.rate);
    return a.rank < b.rank;
  };
  for (;;) {
    const current = score(plan.state);
    let best: ({ actions: Action[] } & Scored) | null = null;
    const trialOf = trials(plan.state);
    for (const actions of feederCandidates(plan.state, targets)) {
      const trial = trialOf(actions);
      if (!trial) continue;
      const scored = score(trial);
      if (best === null || better(scored, best)) best = { actions, ...scored };
    }
    const gains = best !== null && (best.time < current.time || (!Number.isFinite(best.time) && best.damage > current.damage));
    if (!gains) break;
    plan.applyAll(best!.actions);
  }
  for (const arm of plan.state.game.rates.arms) {
    if (arm.role === "strike" && !gt(arm.chargeReceived, 0)) must(plan.apply({ type: "removeModule", cell: arm.cell }), "lifting an unfed Arm");
  }
  const fought = secondsToFall(plan.state, targets);
  placeAllowanceGreedily(plan, (s) => !(secondsToFall(s, targets) > fought), options);
  return plan;
}

// The fight layout that brings the Goal's walls down soonest, ties by
// ν/s: the heaviest-per-charge Arm on every bordering cell, or one striking
// type on all of them (chunk 07 review). The greedy feeder step builds on
// the Arms it starts with, and a Striker only pays once modulators border
// it, which a Maul-first start never lays out.
function bestFight(state: GameState, now: number, targets: readonly Cell[], options: RunnerOptions): Plan {
  let best = fightLayout(state, now, targets, options);
  const heavy = new Set(best.state.game.board.placements.map((p) => p.module));
  for (const arm of strikingArms(state)) {
    // A start the heaviest Arm already made needs no second try.
    if (heavy.size > 0 && [...heavy].every((m) => !isArm(m) || m === arm)) continue;
    const plan = fightLayout(state, now, targets, options, arm);
    const [a, b] = [secondsToFall(plan.state, targets), secondsToFall(best.state, targets)];
    if (a < b || (a === b && gt(plan.state.game.rates.total, best.state.game.rates.total))) best = plan;
  }
  return best;
}

// The arrived striking Arms (issue #77): every Arm that doesn't guard.
function strikingArms(state: GameState): ArmType[] {
  return grantsOf(state).arrived.filter(isArm).filter((arm) => armRole(arm) === "strike");
}

// A striking Arm on `cell` turned to strike the Goal's walls: a faced Arm
// toward the most useful target it borders, a facing-free one as it is.
// Null when it would strike none. A wall nothing beside damages (issue
// #83) is no Arm's target.
function armOn(cell: Cell, arm: ArmType, all: readonly Cell[]): Action[] | null {
  const targets = armTargets(all, arm);
  const place: Action = { type: "placeModule", module: arm, cell };
  if (strikeOf(arm).walls === "bordering") return targets.some((t) => distance(t, cell) === 1) ? [place] : null;
  for (const target of targets) {
    const facing = DIRECTIONS.findIndex((d) => sameCell(target, addCell(cell, d)));
    if (facing !== -1) return [place, ...turns(cell, facing)];
  }
  return null;
}

// 1 when a piercing Arm on `cell`, turned by `armOn` to the first target it
// borders, also strikes a target behind it (issue #97), else 0.
function pierced(cell: Cell, arm: ArmType, targets: readonly Cell[]): number {
  const faced = armTargets(targets, arm).find((t) => distance(t, cell) === 1);
  if (!faced) return 0;
  const behind = { q: 2 * faced.q - cell.q, r: 2 * faced.r - cell.r };
  return armTargets(targets, arm).some((t) => sameCell(t, behind)) ? 1 : 0;
}

// The targets an Arm can damage: all but a `No damage from beside it`
// wall, and with `arm`, only those its strike deals to (issue #104): an
// `Only Pulse damage` wall is a Pulse's alone.
function armTargets(targets: readonly Cell[], arm?: ArmType): Cell[] {
  return targets.filter((t) => (arm ? armDeals(arm, t) : besideDeals(wallOf(t))));
}

// The Arm that strikes the Goal's walls hardest per charge from `cell`
// (issue #77): its damage per charge, times the targets it strikes. The
// Maul (25×) once it arrives, the Blade (10×) before; a Pulse only where
// it borders several targets, a Lance (8×, issue #97) where the wall
// behind its target is a target too. The feeder step may still swap it.
function heaviestArmFor(state: GameState, cell: Cell, targets: readonly Cell[]): Action[] | null {
  let best: { actions: Action[]; weight: number } | null = null;
  for (const arm of strikingArms(state)) {
    const actions = armOn(cell, arm, targets);
    if (!actions) continue;
    const strike = strikeOf(arm);
    const struck = strike.walls === "bordering" ? armTargets(targets, arm).filter((t) => distance(t, cell) === 1).length : 1 + (strike.pierce ? pierced(cell, arm, targets) : 0);
    const weight = strike.perCharge * struck;
    if (best === null || weight > best.weight) best = { actions, weight };
  }
  return best?.actions ?? null;
}

// The cells a fight's Mult leg is worth ending on (issue #77): the Goal's
// walls and the striking Arms, each within a cable's length of `source`.
function fightLegs(state: GameState, source: Cell, targets: readonly Cell[]): Cell[] {
  const arms = state.game.rates.arms.filter((a) => a.role === "strike").map((a) => a.cell);
  return [...targets, ...arms].filter((cell) => distance(source, cell) <= 3 && !sameCell(cell, source));
}

// Each Mult from `source` with both legs among `legs`, in pair order.
function multsFrom(state: GameState, source: Cell, legs: readonly Cell[]): Candidate[] {
  if (!grantsOf(state).arrivedCables.includes("mult")) return [];
  const out: Candidate[] = [];
  for (let i = 0; i < legs.length; i++) {
    for (let j = i + 1; j < legs.length; j++) out.push([{ type: "patchCable", cable: "mult", source, target: legs[i]!, second: legs[j]! }]);
  }
  return out;
}

// Each arrived modulator on each empty owned cell, in each facing or
// patched to each cell a Patch reaches; and a Patch from each placed,
// unpatched modulator. `apply` refuses what the rules don't allow. From
// Demo on (issue #77) also: a Mult onto two of the fight's cells, from an
// unpatched modulator, or in place of a modulator's cable; a
// placed striking Arm swapped for another type; and each arrived Effect
// on each empty owned cell, in each facing.
function feederCandidates(state: GameState, targets: readonly Cell[]): Candidate[] {
  const board = state.game.board;
  const grants = grantsOf(state);
  const targetsFrom = (source: Cell) => patchTargets(state, source, targets);
  const patches = (source: Cell): Candidate[] =>
    oneLegCables(state).flatMap((cable) => targetsFrom(source).map((target): Candidate => [{ type: "patchCable", cable, source, target }]));
  const out: Candidate[] = [];
  for (const module of grants.arrived.filter(isModulator)) {
    for (const cell of emptyOwnedCells(state)) {
      const place: Action = { type: "placeModule", module, cell };
      const facings = hasFacing(module) ? [0, 1, 2, 3, 4, 5] : [0];
      for (const facing of facings) out.push([place, ...turns(cell, facing)]);
      for (const patch of patches(cell)) out.push([place, ...patch]);
    }
  }
  for (const placement of board.placements) {
    if (!isModulator(placement.module)) continue;
    const source = placement.cell;
    const mults = multsFrom(state, source, fightLegs(state, source, targets));
    if (!cableFrom(board, source)) out.push(...patches(source), ...mults);
    else if (cableFrom(board, source)!.type !== "mult") out.push(...mults.map((m): Candidate => [{ type: "unplugCable", source }, ...m]));
  }
  for (const arm of state.game.rates.arms) {
    if (arm.role !== "strike") continue;
    for (const other of strikingArms(state)) {
      const swap = other === arm.module ? null : armOn(arm.cell, other, targets);
      if (swap) out.push([{ type: "removeModule", cell: arm.cell }, ...swap]);
    }
  }
  out.push(...facedCandidates(state, grants.arrived.filter(isEffect)).filter((c) => c[0]!.type === "placeModule" && !moduleAt(board, c[0]!.cell)));
  return out;
}

// The layout that makes the most ν/s: the greedy placement from an empty
// board.
function rateLayout(state: GameState, now: number, options: RunnerOptions): Plan {
  const plan = clearedPlan(state, now);
  placeAllowanceGreedily(plan, undefined, options);
  return plan;
}

// The tending step (issue #55). While the Goal names a wall, the player
// lays out the board to bring it down soonest, breaking ties by ν/s; when
// no layout can (every one leaves it regenerating as fast as it's hit),
// or the Goal names no wall, it lays out for ν/s. It rebuilds only when
// that beats the board it has, so a layout is never churned for nothing.
// What a layout choice depends on: the Goal's walls, the owned cells, the
// grants, the Producer hour (a Flywheel's output grows 0.1 per hour) and
// the era. The player replans only when one changes, since replanning is
// costly. The walls, not the Goal's words: in Demo the Goal flips between
// `Prestige` and the wall it names next (issue #77), and the fight it
// asks for is the same.
function layoutKey(state: GameState): string {
  const open = state.game.board.open.map(cellKey).join(" ");
  const producerHour = Math.floor(state.records.classCredit.producer / 3600);
  return JSON.stringify([goalWalls(state), open, grantsOf(state), producerHour, state.game.prestiges]);
}

const plannedFor = new WeakMap<PaceTurn, string>();

export function followGoal(turn: PaceTurn, options: RunnerOptions = {}): void {
  const state = turn.state;
  const key = layoutKey(state);
  if (plannedFor.get(turn) === key) return;
  plannedFor.set(turn, key);
  const targets = goalWalls(state);
  let plan: Plan | null = null;
  if (targets && targets.length > 0) {
    const fight = bestFight(state, turn.now, targets, options);
    const time = secondsToFall(fight.state, targets);
    const held = secondsToFall(state, targets);
    if (time < held || (time === held && Number.isFinite(time) && gt(fight.state.game.rates.total, state.game.rates.total))) plan = fight;
    if (Number.isFinite(held) && !plan) return;
  }
  if (!plan) {
    const nu = rateLayout(state, turn.now, options);
    // Fill any allowance onto the board as it stands, the cheaper move.
    const kept = new Plan(state, turn.now);
    placeAllowanceGreedily(kept, undefined, options);
    plan = gt(layoutWorth(nu.state), layoutWorth(kept.state)) ? nu : kept;
  }
  for (const action of plan.actions) must(turn.apply(action), `the pace runner's ${action.type}`);
}

// ── The run ───────────────────────────────────────────────────────────────

export interface PaceScript {
  // Run until the player has at least this many credited hours.
  creditedHours: number;
  sessionMinutes?: number;
  // Wall-clock gap between sessions, for the actions' `now`.
  restMinutes?: number;
  // The upgrade-mode visit after each session.
  tendMinutes?: number;
  milestones?: MilestoneProbe[];
  tending?: Partial<TendingHooks>;
  // The state the player starts from; a fresh start when absent. Tests use
  // it to start from given class credit, say.
  start?: GameState;
  // The credited hours the start's era began at, when the start is a run
  // picked up mid-era (a tuning run from a saved Record start, issue
  // #104); the start's own hours when absent.
  eraStartHours?: number;
}

export interface MilestoneRow {
  id: string;
  label: string;
  target: string;
  // Credited hours when first seen; null when not reached.
  reachedAtHours: number | null;
  // False while the engine has no such fact to read.
  tracked: boolean;
}

// An era the run ended by prestige: the credited hours it ended at, its
// length, and the Arete it banked.
export interface EraRow {
  endsAtHours: number;
  lengthHours: number;
  arete: Num;
}

export interface DryStretch {
  fromHours: number;
  toHours: number;
}

// The window the dry-stretch check judges, and the stretches inside it.
// It runs to the end of the run while its closing probe is unreached.
export interface JudgedWindow {
  fromLabel: string;
  toLabel: string;
  fromHours: number;
  toHours: number;
  dryStretches: DryStretch[];
}

export interface PaceReport {
  creditedHours: number;
  sessions: number;
  milestones: MilestoneRow[];
  // The board at the end of the run: its layout and total ν/s.
  placements: Placement[];
  cables: Cable[];
  rate: Num;
  // The modulators' summed output in charge/s, and each wall a Patch
  // damages, by its authored name.
  charge: Num;
  walls: { name: string; cell: Cell; damage: Num }[];
  // The era's nous at the end of the run.
  nous: Num;
  // Each open class's level at the end of the run, in class order.
  classLevels: { habitClass: HabitClass; level: number }[];
  breathersTaken: number;
  // Each era the run ended, in order (issue #64).
  eras: EraRow[];
  // Every stretch longer than DRY_STRETCH_HOURS with no new milestone,
  // including the one from the last milestone to the end of the run.
  dryStretches: DryStretch[];
  // Each judged window, absent while the probe that opens it is unreached.
  windows: Partial<Record<WindowName, JudgedWindow>>;
  // How the run used the Demo and Record kit (chunk 07 review, issue #104): for each arriving
  // type, cable type and capstone, when it was first on the board and for how many
  // credited hours it was on it at a session's start.
  kit: KitRow[];
}

export interface KitRow {
  name: string;
  firstHours: number | null;
  hoursOnBoard: number;
}

export const DRY_STRETCH_HOURS = 2;
const FLOW_STEP_SECONDS = 60;
const START_EPOCH_MS = Date.UTC(2026, 0, 5, 9, 0, 0);
const MAX_SESSIONS = 100_000;

export function creditedHoursOf(state: GameState): number {
  return state.records.habits.reduce((sum, h) => sum + h.seconds, 0) / 3600;
}

function must(result: ApplyResult, what: string): ApplyResult {
  if (!result.ok) throw new Error(`pace runner: ${what} was refused: ${result.reason}`);
  return result;
}

// One habit per open class, so every open class earns credit.
function habitsForOpenClasses(turn: PaceTurn): void {
  for (const habitClass of turn.state.game.openClasses) {
    if (turn.state.records.habits.some((h) => h.habitClass === habitClass && !h.archived)) continue;
    must(turn.apply({ type: "createHabit", name: `${title(habitClass)} practice`, habitClass }), `a ${habitClass} habit`);
  }
}

// Round-robin over the attuned habits.
function nextHabitId(state: GameState, sessionIndex: number): string {
  const habits = state.records.habits.filter((h) => !h.archived && h.habitClass !== null);
  return habits[sessionIndex % habits.length]!.id;
}

export function runPace(script: PaceScript): PaceReport {
  const sessionSeconds = (script.sessionMinutes ?? 50) * 60;
  const restMs = (script.restMinutes ?? 10) * 60_000;
  const tendSeconds = (script.tendMinutes ?? 10) * 60;
  const probes = script.milestones ?? PROGRESSION_MILESTONES;
  const tending: TendingHooks = { ...DEFAULT_TENDING, ...script.tending };

  let state = script.start ?? createInitialState();
  let now = START_EPOCH_MS;
  let breathersTaken = 0;
  let eraStartHours = script.eraStartHours ?? creditedHoursOf(state);
  const eras: EraRow[] = [];
  const turn: PaceTurn = {
    get state() {
      return state;
    },
    get now() {
      return now;
    },
    get eraStartHours() {
      return eraStartHours;
    },
    apply: (action) => {
      const gain = action.type === "prestige" ? prestigeGainOf(state) : null;
      const result = apply(state, action);
      state = result.state;
      if (result.ok && action.type === "takeBreather") breathersTaken++;
      if (result.ok && gain !== null) {
        const endsAtHours = creditedHoursOf(state);
        eras.push({ endsAtHours, lengthHours: endsAtHours - eraStartHours, arete: gain });
        eraStartHours = endsAtHours;
      }
      return result;
    },
    advance: (seconds, mode) => {
      const result = advance(state, seconds, mode);
      state = result.state;
      now += seconds * 1000;
      return result;
    },
  };
  const reachedAt = new Map<string, number>();
  const closing = new Set(probes.filter((p) => p.closesStretch !== false).map((p) => p.id));
  const observe = () => {
    const hours = creditedHoursOf(state);
    for (const probe of probes) {
      if (!reachedAt.has(probe.id) && probe.reached?.(state)) reachedAt.set(probe.id, hours);
    }
  };

  // The Demo and Record kit on the board at each session's start.
  const kitFirst = new Map<string, number>();
  const kitSessions = new Map<string, number>();
  const observeKit = () => {
    const board = state.game.board;
    const hours = creditedHoursOf(state);
    for (const { type } of KIT) {
      const on = board.placements.some((p) => p.module === type) || board.cables.some((c) => c.type === type);
      if (!on) continue;
      if (!kitFirst.has(type)) kitFirst.set(type, hours);
      kitSessions.set(type, (kitSessions.get(type) ?? 0) + 1);
    }
  };

  let sessions = 0;
  observe();
  // A fresh start is upgrade mode: the player lays out the allowance
  // before the first session, so that session already makes nous.
  tending.placeAllowance(turn);
  observe();
  while (creditedHoursOf(state) < script.creditedHours) {
    if (sessions >= MAX_SESSIONS) throw new Error("pace runner: no credited progress");
    habitsForOpenClasses(turn);
    observeKit();
    must(turn.apply({ type: "startSession", habitId: nextHabitId(state, sessions), target: sessionSeconds, now }), "starting a session");
    // Flow runs a minute at a time, and the milestones are read after
    // each, so a conquest mid-session is reported within the minute.
    for (let flowed = 0; flowed < sessionSeconds; flowed += FLOW_STEP_SECONDS) {
      const step = turn.advance(Math.min(FLOW_STEP_SECONDS, sessionSeconds - flowed), "flow");
      if (step.fault) throw new Error(`pace runner: flow faulted on ${step.fault}`);
      observe();
    }
    must(turn.apply({ type: "endSession", now }), "ending the session");
    must(turn.apply({ type: "dismissSummary" }), "dismissing the summary");
    sessions++;
    observe();

    tending.placeAllowance(turn);
    tending.patchChargeToNearestWall(turn);
    tending.buyCheapestFader(turn);
    turn.advance(tendSeconds, "upgrade");
    tending.takeBankedBreathers(turn);
    tending.prestigeWhenWorthwhile(turn);
    observe();
    now += restMs;
  }

  const creditedHours = creditedHoursOf(state);
  const closingHours = [...reachedAt].filter(([id]) => closing.has(id)).map(([, h]) => h);
  return {
    creditedHours,
    sessions,
    milestones: probes.map((p) => ({
      id: p.id,
      label: p.label,
      target: p.target,
      reachedAtHours: reachedAt.get(p.id) ?? null,
      tracked: p.reached !== undefined,
    })),
    placements: state.game.board.placements.map((p) => ({
      cell: { q: p.cell.q, r: p.cell.r },
      module: p.module,
      ...(p.facing === undefined ? {} : { facing: p.facing }),
    })),
    cables: state.game.board.cables.map((c) => structuredClone(c)),
    rate: state.game.rates.total,
    charge: state.game.rates.modulators.reduce((sum, m) => add(sum, m.output), D(0)),
    walls: state.game.rates.walls.map((w) => ({ name: wallOf(w.cell).name, cell: { ...w.cell }, damage: w.damage })),
    nous: state.game.eraNous,
    classLevels: CLASSES.filter((c) => state.game.openClasses.includes(c)).map((habitClass) => ({ habitClass, level: classLevel(state, habitClass).level })),
    breathersTaken,
    eras,
    dryStretches: dryStretches(closingHours, 0, creditedHours),
    windows: Object.fromEntries(WINDOW_NAMES.flatMap((name) => {
      const judged = judgedWindow(name, probes, reachedAt, closingHours, creditedHours);
      return judged ? [[name, judged]] : [];
    })),
    kit: KIT.map(({ type, name }) => ({ name, firstHours: kitFirst.get(type) ?? null, hoursOnBoard: ((kitSessions.get(type) ?? 0) * sessionSeconds) / 3600 })),
  };
}

function judgedWindow(name: WindowName, probes: MilestoneProbe[], reachedAt: Map<string, number>, closingHours: number[], endHours: number): JudgedWindow | null {
  const opens = probes.find((p) => p.window?.[name] === "opens" && reachedAt.has(p.id));
  if (!opens) return null;
  const closes = probes.find((p) => p.window?.[name] === "closes" && reachedAt.has(p.id));
  const fromHours = reachedAt.get(opens.id)!;
  const toHours = closes ? reachedAt.get(closes.id)! : endHours;
  const inside = closingHours.filter((h) => h > fromHours && h < toHours);
  return { fromLabel: opens.label, toLabel: closes ? closes.label : "the end of the run", fromHours, toHours, dryStretches: dryStretches(inside, fromHours, toHours) };
}

function dryStretches(reached: number[], startHours: number, endHours: number): DryStretch[] {
  const points = [startHours, ...[...reached].sort((a, b) => a - b), endHours];
  const out: DryStretch[] = [];
  for (let i = 1; i < points.length; i++) {
    if (points[i]! - points[i - 1]! > DRY_STRETCH_HOURS) out.push({ fromHours: points[i - 1]!, toHours: points[i]! });
  }
  return out;
}

// ── Printing ──────────────────────────────────────────────────────────────

const hours = (h: number) => `${h.toFixed(1)}h`;
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

export function formatPaceReport(report: PaceReport): string {
  const rows = report.milestones.map((m) => [
    m.label,
    m.reachedAtHours === null ? (m.tracked ? "not reached" : "not reached*") : hours(m.reachedAtHours),
    m.target,
  ]);
  const head = ["Milestone", "Reached", "Target"];
  const widths = head.map((h, i) => Math.max(h.length, ...rows.map((r) => r[i]!.length)));
  const line = (cells: string[]) => cells.map((c, i) => c.padEnd(widths[i]!)).join("  ").trimEnd();
  const layout = [
    ...report.placements.map((p) =>
      `${moduleName(p.module)} (${cellKey(p.cell)})${p.facing === undefined ? "" : ` facing ${FACING_NAMES[p.facing]}`}`),
    ...report.cables.map((c) => `${cableName(c.type)} (${cellKey(c.source)}) → ${legsOf(c).map((leg) => `(${cellKey(leg)})`).join(" · ")}`),
  ].join(", ");
  const oscillators = report.placements.filter((p) => isOscillator(p.module)).length;
  const modulators = report.placements.length - oscillators;
  const rates = [
    plural(oscillators, "oscillator"),
    plural(modulators, "modulator"),
    `${fmtRate(report.rate)} ν/s`,
    `${fmtRate(report.charge)} charge/s`,
    ...report.walls.map((w) => `${w.name} ${fmtRate(w.damage)} damage/s`),
  ].join(", ");
  const out = [
    `Pace run: ${report.sessions} sessions, ${hours(report.creditedHours)} credited`,
    `Board: ${rates}${layout ? ` — ${layout}` : ""}`,
    `Era ν: ${fmt(report.nous)}`,
    `Classes: ${report.classLevels.map((c) => `${title(c.habitClass)} Lv ${c.level}`).join(", ")}`,
    `Breathers taken: ${report.breathersTaken}`,
    ...report.eras.map((e, i) => `Era ${i + 1}: ${hours(e.lengthHours)}, ${fmt(e.arete)} Arete, ended at ${hours(e.endsAtHours)}`),
    `Era ${report.eras.length + 1}: ${hours(report.creditedHours - (report.eras.at(-1)?.endsAtHours ?? 0))} so far`,
    "",
    line(head),
    line(widths.map((w) => "-".repeat(w))),
    ...rows.map(line),
  ];
  if (report.milestones.some((m) => !m.tracked)) out.push("", "* the engine has no such fact yet");
  const stretches = (list: DryStretch[]) => {
    if (list.length === 0) out.push(`No stretch over ${DRY_STRETCH_HOURS}h without a new milestone.`);
    for (const d of list) out.push(`DRY ${hours(d.fromHours)}–${hours(d.toHours)}: ${hours(d.toHours - d.fromHours)} with no new milestone`);
  };
  out.push("", "Closing a stretch: first placements, class openings, and the first conquest of each wall kind and each modifier.");
  for (const name of WINDOW_NAMES) {
    const w = report.windows[name];
    if (!w) continue;
    out.push("", `Judged window (${title(name)}): ${w.fromLabel} at ${hours(w.fromHours)} to ${w.toLabel} at ${hours(w.toHours)}`);
    stretches(w.dryStretches);
  }
  out.push("", "Whole run:");
  stretches(report.dryStretches);
  if (report.kit.length > 0) {
    out.push("", "Demo and Record kit on the board (first placed · credited hours on the board):");
    for (const k of report.kit) out.push(`  ${k.name.padEnd(9)} ${k.firstHours === null ? "never placed" : `${hours(k.firstHours)} · ${hours(k.hoursOnBoard)}`}`);
  }
  return out.join("\n");
}

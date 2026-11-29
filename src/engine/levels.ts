import { kindOpen } from "./era";
import type { CablePool, CableType, GameState, HabitClass, ModuleCategory, ModuleType } from "./types";

// Class levels and their grants (spec chunk 04, issue #38). A class's
// level is how many thresholds its credited flow seconds
// (`records.classCredit`) have passed. Each class has a grant ladder: what
// each level grants, +1 allowance of its craft or one new type. Allowance
// and the arrived types are one pure derivation of class credit and the
// open classes, never stored: class credit never decreases, so allowance
// never shrinks below what's placed.

const HOUR = 3600;

// The first thresholds, in hours on the class. Past the last, each step
// is 1 h longer than the one before (38, 47, 57, 68…).
const THRESHOLD_HOURS = [0.5, 1.5, 3, 5, 8, 12, 17, 23, 30] as const;

// The threshold for Lv `level` (≥ 1), in seconds.
function thresholdHours(level: number): number {
  if (level <= THRESHOLD_HOURS.length) return THRESHOLD_HOURS[level - 1]!;
  const last = THRESHOLD_HOURS.length;
  let hours: number = THRESHOLD_HOURS[last - 1]!;
  let step: number = THRESHOLD_HOURS[last - 1]! - THRESHOLD_HOURS[last - 2]!;
  for (let l = last + 1; l <= level; l++) {
    step += 1;
    hours += step;
  }
  return hours;
}

export interface ClassLevel {
  level: number;
  // The credited seconds at which this level was reached (0 at Lv 0), and
  // at which the next one is.
  current: number;
  next: number;
}

export function classLevelOf(seconds: number): ClassLevel {
  let level = 0;
  while (seconds >= thresholdHours(level + 1) * HOUR) level++;
  return { level, current: level === 0 ? 0 : thresholdHours(level) * HOUR, next: thresholdHours(level + 1) * HOUR };
}

export function classLevel(state: GameState, habitClass: HabitClass): ClassLevel {
  return classLevelOf(state.records.classCredit[habitClass]);
}

// What one level grants.
type Grant =
  | { kind: "allowance"; category: ModuleCategory }
  | { kind: "cable" }
  // +1 Sync allowance (issue #93), apart from the cable allowance.
  | { kind: "sync" }
  | { kind: "type"; module: ModuleType }
  | { kind: "cableType"; cable: CableType };

const OSCILLATOR: Grant = { kind: "allowance", category: "oscillator" };
const MODULATOR: Grant = { kind: "allowance", category: "modulator" };
const CABLE: Grant = { kind: "cable" };
const ARM: Grant = { kind: "allowance", category: "arm" };
const EFFECT: Grant = { kind: "allowance", category: "effect" };

// A ladder: what the class brings the moment it opens (Lv 0), the
// authored levels from Lv 1, then what every later level grants. A level
// may also bring types or cable types `alongside` its own grant (spec
// chunk 07, issue #71), so a new arrival never shifts the ladder and a save
// at a high level never loses allowance it has placed.
interface Ladder {
  start?: readonly Grant[];
  levels: readonly (Grant | null)[];
  after: (level: number) => Grant | null;
  alongside?: Readonly<Record<number, readonly Grant[]>>;
}

// The grant ladders, as data (mechanics-sketch.md, Classes).
const LADDERS: Record<HabitClass, Ladder> = {
  // Lv 1 +1, Lv 2 Square, Lv 3 +1, Lv 4 Saw, Lv 5 +1, Lv 6 Release, then
  // +1 Oscillator each. Formant arrives with Lv 5's Oscillator, Noise with
  // Lv 6's Release (issue #75; Lv 7 and 8 until the chunk 07 review moved
  // them so they land before the Obsidian falls). The Drone arrives with
  // Lv 8's Oscillator, the Pad with Lv 9's (issue #94) and the Supersaw with
  // Lv 10's (issue #95).
  engineer: {
    levels: [OSCILLATOR, { kind: "type", module: "square" }, OSCILLATOR, { kind: "type", module: "saw" }, OSCILLATOR, { kind: "type", module: "release" }],
    after: () => OSCILLATOR,
    alongside: { 5: [{ kind: "type", module: "formant" }], 6: [{ kind: "type", module: "noise" }], 8: [{ kind: "type", module: "drone" }], 9: [{ kind: "type", module: "pad" }], 10: [{ kind: "type", module: "supersaw" }] },
  },
  // The non-milestone levels alternate +1 Modulator and +1 cable, starting
  // with a Modulator; the milestone (Lv 3, the Pulsewell) is skipped in
  // the alternation. Agreed with the maintainer.
  producer: {
    levels: [MODULATOR, CABLE, { kind: "type", module: "pulsewell" }, MODULATOR, CABLE],
    // Lv 6 is the 5th non-milestone level (index 4): even indices are
    // Modulators.
    after: (level) => ((level - 2) % 2 === 0 ? MODULATOR : CABLE),
    // The Inverter arrives with Lv 5's cable (issue #72; Lv 7's until the
    // chunk 07 review moved it inside Demo), the Mult with Lv 6's Modulator
    // (issue #71), the Sequencer with Lv 9's cable (issue #96). The Sync
    // and its first allowance come with Lv 8's Modulator, a second Sync
    // with Lv 10's (issue #93).
    alongside: {
      5: [{ kind: "cableType", cable: "inverter" }],
      6: [{ kind: "cableType", cable: "mult" }],
      8: [{ kind: "cableType", cable: "sync" }, { kind: "sync" }],
      9: [{ kind: "type", module: "sequencer" }],
      10: [{ kind: "sync" }],
    },
  },
  // Lv 0 the Blade and 1 Arm, Lv 1 +1 Arm, Lv 2 the Guard Plate (issue
  // #54), then +1 Arm each (issue #53). The Striker arrives with Lv 3's
  // Arm and the Pulse with Lv 4's (issue #73), the Maul with Lv 5's (issue
  // #74; Lv 6's until issue #81), the Lance with Lv 9's (issue #97).
  roadie: {
    start: [{ kind: "type", module: "blade" }, ARM],
    levels: [ARM, { kind: "type", module: "guardPlate" }],
    after: () => ARM,
    alongside: { 3: [{ kind: "type", module: "striker" }], 4: [{ kind: "type", module: "pulse" }], 5: [{ kind: "type", module: "maul" }], 9: [{ kind: "type", module: "lance" }] },
  },
  // Lv 0 the Reverb and 1 Effect, Lv 1 +1 Effect, Lv 2 the Delay, Lv 3
  // +1, Lv 4 the Filter, then +1 Effect each (issue #68, improvised). The
  // Delay landed in issue #69 and the Filter in issue #70. The Chorus
  // arrives alongside Lv 8's Effect (issue #98).
  mixer: {
    start: [{ kind: "type", module: "reverb" }, EFFECT],
    levels: [EFFECT, { kind: "type", module: "delay" }, EFFECT, { kind: "type", module: "filter" }],
    after: () => EFFECT,
    alongside: { 8: [{ kind: "type", module: "chorus" }] },
  },
};

// Everything Lv `level` (≥ 1) grants: its own grant, then what arrives
// alongside it.
function grantsAt(habitClass: HabitClass, level: number): Grant[] {
  const ladder = LADDERS[habitClass];
  const own = level <= ladder.levels.length ? ladder.levels[level - 1]! : ladder.after(level);
  return [...(own ? [own] : []), ...(ladder.alongside?.[level] ?? [])];
}

export interface Grants {
  // How many modules of each category may be placed at once (GLOSSARY:
  // Allowance), and how many cables.
  allowance: Record<ModuleCategory, number>;
  // How many cables of each pool: the Syncs' (issue #93) is their own,
  // never the cables'.
  cables: Record<CablePool, number>;
  // The start types first, then in arrival order.
  arrived: ModuleType[];
  arrivedCables: CableType[];
}

// The class order a tie between two arrivals at one threshold falls to.
const CLASS_ORDER: readonly HabitClass[] = ["engineer", "producer", "mixer", "roadie"];

// The opening grants: what a fresh start has before any level.
function opening(): Grants {
  return {
    allowance: { oscillator: 2, modulator: 1, arm: 0, effect: 0 },
    cables: { cable: 1, sync: 0 },
    arrived: ["sine", "triangle", "flywheel"],
    arrivedCables: ["patch"],
  };
}

// The Corundum burst (spec chunk 08, issue #102): a conquest grant. Any
// Corundum open brings, per open class, +1 of its craft's allowance and
// its new types, at once. A boolean, never a count, so a second Corundum
// adds nothing. A further type joins its class's row.
const BURST: Record<HabitClass, readonly Grant[]> = {
  engineer: [OSCILLATOR, { kind: "type", module: "unison" }],
  producer: [MODULATOR, { kind: "type", module: "clock" }],
  roadie: [ARM, { kind: "type", module: "ram" }],
  mixer: [EFFECT, { kind: "type", module: "looper" }],
};

// The burst's place in arrival order: after every class threshold (a
// threshold is credited hours, always finite), so its types come last. A
// finite sort key, so two burst arrivals compare equal and fall to class
// order.
const AFTER_EVERY_THRESHOLD = Number.MAX_VALUE;

// Whether the board has the burst: any Corundum cell open.
export function burstOpen(state: Pick<GameState, "game">): boolean {
  return kindOpen(state.game.board, "corundum");
}

// The types the burst brings, in class order.
export function burstTypes(): ModuleType[] {
  return CLASS_ORDER.flatMap((c) => BURST[c].flatMap((g) => (g.kind === "type" ? [g.module] : [])));
}

// The derivation: every open class's ladder up to its level. A type
// arrives in the order of the threshold that brought it (the credit
// history isn't kept, and a threshold never moves).
// The grants depend only on the open classes, their levels and the burst,
// so each such reading is worked out once (issue #104: the pace runner and
// the Encyclopedia ask on every apply). Each caller gets its own copy.
const GRANTS = new Map<string, Grants>();

export function grantsOf(state: GameState): Grants {
  const burst = burstOpen(state);
  const levels = CLASS_ORDER.map((habitClass) => (state.game.openClasses.includes(habitClass) ? classLevel(state, habitClass).level : -1));
  const key = `${levels.join(",")}|${burst ? 1 : 0}`;
  let grants = GRANTS.get(key);
  if (!grants) {
    grants = grantsFor(levels, burst);
    GRANTS.set(key, grants);
  }
  return {
    allowance: { ...grants.allowance },
    cables: { ...grants.cables },
    arrived: [...grants.arrived],
    arrivedCables: [...grants.arrivedCables],
  };
}

// The grants for each class's level in CLASS_ORDER (−1 while it is shut)
// and whether the burst is open.
function grantsFor(levels: readonly number[], burst: boolean): Grants {
  const grants = opening();
  const arrivals: { at: number; order: number; grant: Grant }[] = [];
  CLASS_ORDER.forEach((habitClass, order) => {
    const level = levels[order]!;
    if (level < 0) return;
    for (const grant of LADDERS[habitClass].start ?? []) arrivals.push({ at: 0, order, grant });
    for (let l = 1; l <= level; l++) {
      for (const grant of grantsAt(habitClass, l)) arrivals.push({ at: thresholdHours(l), order, grant });
    }
    if (burst) for (const grant of BURST[habitClass]) arrivals.push({ at: AFTER_EVERY_THRESHOLD, order, grant });
  });
  arrivals.sort((a, b) => a.at - b.at || a.order - b.order);
  for (const { grant } of arrivals) {
    switch (grant.kind) {
      case "allowance":
        grants.allowance[grant.category] += 1;
        break;
      case "cable":
        grants.cables.cable += 1;
        break;
      case "sync":
        grants.cables.sync += 1;
        break;
      case "type":
        if (!grants.arrived.includes(grant.module)) grants.arrived.push(grant.module);
        break;
      case "cableType":
        if (!grants.arrivedCables.includes(grant.cable)) grants.arrivedCables.push(grant.cable);
        break;
    }
  }
  return grants;
}

// Where a type or cable type arrives on the ladders: the class, the level
// whose grants bring it (0 when the class brings it on opening) and that
// level's threshold in hours on the class. Null for an opening type.
export interface Arrival {
  habitClass: HabitClass;
  level: number;
  hours: number;
}

export function arrivalOf(type: ModuleType | CableType): Arrival | null {
  const brings = (grant: Grant) => (grant.kind === "type" && grant.module === type) || (grant.kind === "cableType" && grant.cable === type);
  for (const habitClass of CLASS_ORDER) {
    const ladder = LADDERS[habitClass];
    if ((ladder.start ?? []).some(brings)) return { habitClass, level: 0, hours: 0 };
    // Types arrive only in the authored levels and alongside; `after`
    // grants allowance.
    const last = Math.max(ladder.levels.length, ...Object.keys(ladder.alongside ?? {}).map(Number));
    for (let level = 1; level <= last; level++) {
      if (grantsAt(habitClass, level).some(brings)) return { habitClass, level, hours: thresholdHours(level) };
    }
  }
  return null;
}

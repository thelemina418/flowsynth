import { cellKey, neighbours, type Cell } from "./hex";
import { add, D, mul, type Num } from "./num";
import type { HabitClass } from "./types";

// The authored map (spec chunk 05, issue #48): the lifetime board's 91
// cells as data. The four opening cells (board.ts) hold no wall; each of
// the other 87 has an authored wall: its kind, its modifier if it has one,
// and its class mark (the class it opens) if it has one. Which wall stands
// on a cell is fixed by position, so it is looked up here, never stored:
// the board stores only what the player owns, and a cell's kind (open,
// wall or dark) is derived from that and the arc (board.ts).

// The nine wall kinds, weakest first (mechanics-sketch.md, Walls).
export type WallKind = "shale" | "basalt" | "flint" | "schist" | "gneiss" | "obsidian" | "granite" | "quartz" | "corundum";

interface WallKindStats {
  name: string;
  hp: string;
  // Regen per second.
  regen: string;
  // The pressure the wall exerts on each bordering module, as a fraction.
  pressure: number;
}

// HP, regen and pressure per kind, the one place the pace runner's tuning
// lands (mechanics-sketch.md, Walls).
const KINDS: Record<WallKind, WallKindStats> = {
  shale: { name: "Shale", hp: "600", regen: "0.1", pressure: 0.05 },
  basalt: { name: "Basalt", hp: "6e3", regen: "1", pressure: 0.08 },
  flint: { name: "Flint", hp: "6e4", regen: "10", pressure: 0.1 },
  schist: { name: "Schist", hp: "3e6", regen: "15", pressure: 0.12 },
  gneiss: { name: "Gneiss", hp: "3e7", regen: "500", pressure: 0.15 },
  obsidian: { name: "Obsidian", hp: "2.2e7", regen: "2e5", pressure: 0.2 },
  granite: { name: "Granite", hp: "1e18", regen: "1e13", pressure: 0.25 },
  quartz: { name: "Quartz", hp: "1e150", regen: "1e145", pressure: 0.3 },
  corundum: { name: "Corundum", hp: "1e280", regen: "1e275", pressure: 0.4 },
};

// A modifier (GLOSSARY: Modifier): a wall's authored rule that changes how
// it is fought, as data the rates read. `pressureDouble`: the wall's
// pressure counts twice. `armOnly`: only Blades damage it, and a Patch
// into it is refused. `regenX4`: its regen counts four times (spec 07
// addendum, issue #82). `noDamageBeside`: nothing beside it damages it,
// neither an Arm nor a cable leg from a bordering modulator (issue #83).
// `noCables`: no cable leg ends on it or beside it (issue #84).
// `twinned`: it shares one HP pool with the touching wall carrying it too
// (issue #85). `onlyPulse`: only a Pulse's strike damages it; a Patch into
// it is allowed but deals nothing (spec 08, issue #99). `breatherOnly`: it
// takes damage only during a breather, and regenerates always (#99).
// `oneSource`: each second only its largest single damage source counts
// (issue #100). `pressureReach`: its pressure also lands on the modules two
// cells away in a straight line through a bordering cell (#100).
export type Modifier = "pressureDouble" | "armOnly" | "regenX4" | "noDamageBeside" | "noCables" | "twinned" | "onlyPulse" | "breatherOnly" | "oneSource" | "pressureReach";

interface ModifierSpec {
  name: string;
  // What the wall's kind regen and pressure are multiplied by. 1 when absent.
  regen?: number;
  pressure?: number;
  // False when nothing beside the wall damages it: an Arm (always beside
  // what it strikes), or a cable leg from a modulator bordering it. True
  // when absent.
  besideDeals?: boolean;
  // False when no cable leg may end on the wall or on a cell bordering
  // it. True when absent.
  cableEndsBeside?: boolean;
  // True when the wall shares one HP pool with the touching wall that
  // carries the same modifier. False when absent.
  pooled?: boolean;
  // False when a delivery that isn't an Arm's (a cable leg, a copy) deals
  // the wall nothing. True when absent.
  delivered?: boolean;
  // The one kind of strike that damages the wall, by the walls it aims at
  // (`bordering`: the Pulse's). Any strike when absent.
  strikes?: "faced" | "bordering";
  // False when the wall takes damage only in a breather. True when absent.
  flow?: boolean;
  // True when only the wall's largest single damage source counts (one
  // Arm's strike, one cable leg, one copy). False when absent: every
  // source sums.
  oneSource?: boolean;
  // How far, in cells along a straight line, its pressure lands: 2 also
  // presses the modules two cells off through each bordering cell. 1 when
  // absent.
  pressureReach?: number;
}

const MODIFIER_SPECS: Record<Modifier, ModifierSpec> = {
  pressureDouble: { name: "Pressure ×2", pressure: 2 },
  armOnly: { name: "Only Arm damage", delivered: false },
  regenX4: { name: "Regen ×4", regen: 4 },
  noDamageBeside: { name: "No damage from beside it", besideDeals: false },
  noCables: { name: "No cables", cableEndsBeside: false },
  twinned: { name: "Twinned", pooled: true },
  onlyPulse: { name: "Only Pulse damage", delivered: false, strikes: "bordering" },
  breatherOnly: { name: "Only in breathers", flow: false },
  oneSource: { name: "One source counts", oneSource: true },
  pressureReach: { name: "Pressure reaches 2", pressureReach: 2 },
};

export const MODIFIERS = Object.keys(MODIFIER_SPECS) as readonly Modifier[];

export function modifierName(modifier: Modifier): string {
  return MODIFIER_SPECS[modifier].name;
}

// A wall's regen per second: its kind's, times its modifier's factor.
// Every reader of a wall's regen (the rates, the wall step) reads this.
export function regenOf(wall: AuthoredWall): Num {
  return mul(wall.regen, wall.modifier === null ? 1 : (MODIFIER_SPECS[wall.modifier].regen ?? 1));
}

// The pressure a wall exerts on each bordering module: its kind's, times
// its modifier's factor.
export function pressureOf(wall: AuthoredWall): number {
  return wall.pressure * (wall.modifier === null ? 1 : (MODIFIER_SPECS[wall.modifier].pressure ?? 1));
}

// Whether a source beside the wall (an Arm, or a cable leg whose jack
// borders it) damages it. The rates read this, never a modifier name.
export function besideDeals(wall: AuthoredWall): boolean {
  return wall.modifier === null || (MODIFIER_SPECS[wall.modifier].besideDeals ?? true);
}

// Whether a cable leg may end on the wall or on a cell bordering it. The
// cable rules read this, never a modifier name.
export function cableEndsBeside(wall: AuthoredWall): boolean {
  return wall.modifier === null || (MODIFIER_SPECS[wall.modifier].cableEndsBeside ?? true);
}

// Whether a delivery that isn't an Arm's (a cable leg, a Delay's copy)
// damages the wall at all. The rates read this, never a modifier name.
export function deliveredDeals(wall: AuthoredWall): boolean {
  return wall.modifier === null || (MODIFIER_SPECS[wall.modifier].delivered ?? true);
}

// Whether a strike aimed at `walls` (the faced wall, or every bordering
// one) may damage the wall. The rates read this from the Strike row.
export function strikeDeals(wall: AuthoredWall, walls: "faced" | "bordering"): boolean {
  const only = wall.modifier === null ? undefined : MODIFIER_SPECS[wall.modifier].strikes;
  return only === undefined || only === walls;
}

// Whether the wall takes damage in flow, or only in a breather.
export function flowDeals(wall: AuthoredWall): boolean {
  return wall.modifier === null || (MODIFIER_SPECS[wall.modifier].flow ?? true);
}

// Whether only the wall's largest single damage source counts (issue
// #100). The rates read this, never a modifier name.
export function oneSourceCounts(wall: AuthoredWall): boolean {
  return wall.modifier !== null && (MODIFIER_SPECS[wall.modifier].oneSource ?? false);
}

// How many cells along a straight line the wall's pressure reaches: 1
// (its bordering cells), or 2 (issue #100).
export function pressureReachOf(wall: AuthoredWall): number {
  return wall.modifier === null ? 1 : (MODIFIER_SPECS[wall.modifier].pressureReach ?? 1);
}

// The touching wall that shares this wall's HP pool (issue #85), or null
// for a wall with a pool of its own. The rates and the wall step read
// this, never a modifier name.
export function twinOf(cell: Cell): Cell | null {
  const wall = wallAt(cell);
  if (!wall?.modifier || !MODIFIER_SPECS[wall.modifier].pooled) return null;
  return neighbours(cell).find((n) => wallAt(n)?.modifier === wall.modifier) ?? null;
}

// The cells sharing a wall's HP pool, the pool's key (the earlier in
// authored order) first: a twinned pair, or the wall's own cell.
export function poolCells(cell: Cell): Cell[] {
  const twin = twinOf(cell);
  if (!twin) return [cell];
  return authoredIndex(twin) < authoredIndex(cell) ? [twin, cell] : [cell, twin];
}

// The cell whose `board.walls` entry holds the wall's pool HP.
export function poolKey(cell: Cell): Cell {
  return poolCells(cell)[0]!;
}

// A wall's pool's full HP: its own, or the sum of a twinned pair's.
export function poolFull(cell: Cell): Num {
  return poolCells(cell).map((c) => wallOf(c).hp).reduce((a, b) => add(a, b));
}

export interface AuthoredWall {
  kind: WallKind;
  // The kind's name (GLOSSARY: Wall).
  name: string;
  // Full HP.
  hp: Num;
  // The kind's regen and pressure; `regenOf` and `pressureOf` apply the
  // modifier.
  regen: Num;
  pressure: number;
  modifier: Modifier | null;
  // The class this wall opens, shown as its mark.
  opens: HabitClass | null;
}

type Entry = [WallKind, Modifier | null, HabitClass | null];

// Every wall, ring by ring, each ring clockwise from its upper-left cell.
// Rings 1–2 are Sketch's, as agreed with the maintainer; rings 3–5 are the
// builder's layout (docs/build-log.md, chunk 05).
const MAP: Record<string, Entry> = {
  // Ring 1. (1,-1), (1,0) and (0,1) are opening cells.
  "-1,0": ["basalt", "pressureDouble", null],
  "0,-1": ["basalt", null, null],
  "-1,1": ["shale", null, null],
  // Ring 2.
  "-2,0": ["schist", null, null],
  "-1,-1": ["flint", null, null],
  "0,-2": ["flint", "armOnly", "roadie"],
  "1,-2": ["schist", null, null],
  "2,-2": ["flint", null, null],
  "2,-1": ["schist", null, null],
  "2,0": ["flint", null, null],
  "1,1": ["schist", null, null],
  "0,2": ["flint", null, null],
  "-1,2": ["schist", null, null],
  "-2,2": ["flint", null, null],
  "-2,1": ["schist", null, "mixer"],
  // Ring 3.
  "-3,0": ["obsidian", null, null],
  "-2,-1": ["gneiss", "regenX4", null],
  "-1,-2": ["gneiss", null, null],
  "0,-3": ["obsidian", null, null],
  "1,-3": ["gneiss", "pressureDouble", null],
  "2,-3": ["gneiss", "noCables", null],
  "3,-3": ["obsidian", null, null],
  "3,-2": ["gneiss", "twinned", null],
  "3,-1": ["gneiss", "twinned", null],
  "3,0": ["obsidian", "armOnly", null],
  "2,1": ["gneiss", null, null],
  "1,2": ["gneiss", null, null],
  "0,3": ["obsidian", null, null],
  "-1,3": ["gneiss", null, null],
  "-2,3": ["gneiss", "pressureDouble", null],
  "-3,3": ["obsidian", null, null],
  "-3,2": ["gneiss", null, null],
  "-3,1": ["gneiss", "noDamageBeside", null],
  // Ring 4. Its modified walls carry Record's rules (spec 08, issues #99,
  // #100); ring 5 carries none.
  "-4,0": ["corundum", "oneSource", null],
  "-3,-1": ["granite", null, null],
  "-2,-2": ["quartz", null, null],
  "-1,-3": ["granite", "pressureReach", null],
  "0,-4": ["corundum", null, null],
  "1,-4": ["granite", null, null],
  "2,-4": ["quartz", null, null],
  "3,-4": ["granite", null, null],
  "4,-4": ["corundum", null, null],
  "4,-3": ["granite", null, null],
  "4,-2": ["quartz", null, null],
  "4,-1": ["granite", null, null],
  "4,0": ["corundum", null, null],
  "3,1": ["granite", null, null],
  "2,2": ["quartz", null, null],
  "1,3": ["granite", "onlyPulse", null],
  "0,4": ["corundum", null, null],
  "-1,4": ["granite", null, null],
  "-2,4": ["quartz", null, null],
  "-3,4": ["granite", null, null],
  "-4,4": ["corundum", null, null],
  "-4,3": ["granite", null, null],
  "-4,2": ["quartz", "breatherOnly", null],
  "-4,1": ["granite", null, null],
  // Ring 5.
  "-5,0": ["corundum", null, null],
  "-4,-1": ["corundum", null, null],
  "-3,-2": ["corundum", null, null],
  "-2,-3": ["corundum", null, null],
  "-1,-4": ["corundum", null, null],
  "0,-5": ["corundum", null, null],
  "1,-5": ["corundum", null, null],
  "2,-5": ["corundum", null, null],
  "3,-5": ["corundum", null, null],
  "4,-5": ["corundum", null, null],
  "5,-5": ["corundum", null, null],
  "5,-4": ["corundum", null, null],
  "5,-3": ["corundum", null, null],
  "5,-2": ["corundum", null, null],
  "5,-1": ["corundum", null, null],
  "5,0": ["corundum", null, null],
  "4,1": ["corundum", null, null],
  "3,2": ["corundum", null, null],
  "2,3": ["corundum", null, null],
  "1,4": ["corundum", null, null],
  "0,5": ["corundum", null, null],
  "-1,5": ["corundum", null, null],
  "-2,5": ["corundum", null, null],
  "-3,5": ["corundum", null, null],
  "-4,5": ["corundum", null, null],
  "-5,5": ["corundum", null, null],
  "-5,4": ["corundum", null, null],
  "-5,3": ["corundum", null, null],
  "-5,2": ["corundum", null, null],
  "-5,1": ["corundum", null, null],
};

// Shale's cell, the first wall the Goal names (issue #42).
export const SHALE_CELL: Cell = { q: -1, r: 1 };

// The two Basalts' cells: the Goal's `Conquer Basalt` is done once either
// is open (issue #49).
export const BASALT_CELLS: readonly Cell[] = [
  { q: -1, r: 0 },
  { q: 0, r: -1 },
];

// The marked Flint, which opens Roadie the first time an open cell
// borders it (issue #53), and the marked Schist, which carries the Mixer
// mark (chunk 07 opens Mixer there).
export const FLINT_CELL: Cell = { q: 0, r: -2 };
export const SCHIST_CELL: Cell = { q: -2, r: 1 };

// The wall authored at a cell, or null at an opening cell or beyond the
// lifetime board. A conquered wall's cell still answers with its wall:
// whether a cell is a wall now is the board's derived kind.
// Each cell's is built once and shared (issue #104: the pace runner reads
// it millions of times); an authored wall is read, never changed.
const AUTHORED = new Map<string, AuthoredWall | null>();

export function wallAt(cell: Cell): AuthoredWall | null {
  const key = cellKey(cell);
  const known = AUTHORED.get(key);
  if (known !== undefined) return known;
  const entry = MAP[key];
  let wall: AuthoredWall | null = null;
  if (entry) {
    const [kind, modifier, opens] = entry;
    const stats = KINDS[kind];
    wall = Object.freeze({ kind, name: stats.name, hp: D(stats.hp), regen: D(stats.regen), pressure: stats.pressure, modifier, opens });
  }
  AUTHORED.set(key, wall);
  return wall;
}

// The wall authored at a cell already known to be a wall's: a fought,
// patched, faced or tallied wall, or one the board shows as a wall. Throws
// on any other cell, which is a bug, not a state.
export function wallOf(cell: Cell): AuthoredWall {
  const wall = wallAt(cell);
  if (!wall) throw new Error(`no wall is authored at ${cell.q},${cell.r}`);
  return wall;
}

const AUTHORED_ORDER = new Map(Object.keys(MAP).map((key, i) => [key, i]));

// A wall's place in authored order (ring by ring, each ring clockwise from
// its upper-left cell): what breaks ties between walls (issue #50).
// Infinity for a cell with no wall.
export function authoredIndex(cell: Cell): number {
  return AUTHORED_ORDER.get(cellKey(cell)) ?? Infinity;
}

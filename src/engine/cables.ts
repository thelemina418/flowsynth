import { cellKind } from "./board";
import { crosses, distance, neighbours, sameCell, type Cell } from "./hex";
import { cableEndsBeside, modifierName, wallAt, wallOf } from "./map";
import { categoryOf } from "./modules";
import { cableFrom, locked, moduleAt } from "./placement";
import { grantsOf } from "./levels";
import type { Board, Cable, CableType, GameState } from "./types";

// Cables (spec chunk 03, issue #33; the Mult, issue #71). Patching,
// re-aiming and unplugging reach these through `apply` (engine/apply.ts).
// The rules live in `cableRefusal` alone: `apply` runs it before it changes
// anything and the board's cable outlines read it directly, so an outline
// can never disagree with what a click would do.
//
// A cable is a jack and one or more legs. Every leg obeys the same route
// and crossing rules. A new cable type needs its name in `CableType` and
// the `Cable` union (types.ts: a one-leg type joins the `target` branch, a
// two-leg one the `target`/`second` branch) and its row in CABLE_KINDS:
// name, legs, the share each leg carries, the damage a leg deals a wall,
// whether a leg charges, what a leg must end on, what the source holds,
// whether a leg in counts as `cabled`, and which allowance it draws from
// (the Sync, issue #93). Nothing in this
// file, the rates, the save reader or the Hex detail asks for a type by
// name; the board's Cords pick a jack glyph by type (ui/board/Cords.tsx).

export type CableAction =
  // A Mult names its second leg's cell in `second`; other types ignore it.
  | { type: "patchCable"; cable: CableType; source: Cell; target: Cell; second?: Cell }
  // Re-aims one leg of the cable from `source` (leg 0 unless named).
  | { type: "repatchCable"; source: Cell; target: Cell; leg?: Leg }
  // Returns the cable from `source`, every leg, to the allowance.
  | { type: "unplugCable"; source: Cell };

// A cable's legs, in order: leg 0 is `target`, a Mult's leg 1 `second`.
export type Leg = 0 | 1;

export interface CableResult {
  ok: boolean;
  reason?: string;
}

// A cable's longest reach, in hex distance (mechanics-sketch.md).
const CABLE_LENGTH = 3;

interface CableKind {
  name: string;
  legs: 1 | 2;
  // The share of the source's output each leg delivers, like a Patch's
  // (charge to an oscillator or a striking Arm, damage at 1:1 to a wall).
  share: number;
  // What a leg into a wall deals per unit it carries (Patch and Mult 1:1,
  // the Inverter ×5), and whether a leg charges what it ends on.
  damage: number;
  charges: boolean;
  // What every leg must end on: a wall (the Inverter), an oscillator not
  // already beside the source (the Sync, issue #93), or any target the
  // route rules allow.
  endsOn: "wall" | "oscillator" | "any";
  // What the source must hold: a modulator's jack, or an oscillator (the
  // Sync).
  from: "modulator" | "oscillator";
  // Whether a leg in counts as a cable for a Formant's `cabled`.
  cabled: boolean;
  // Which allowance the cable draws from: the cable allowance, or the
  // Syncs' own (issue #93).
  pool: CablePool;
}

export type CablePool = "cable" | "sync";

const CABLE_KINDS: Record<CableType, CableKind> = {
  patch: { name: "Patch", legs: 1, share: 1, damage: 1, charges: true, endsOn: "any", from: "modulator", cabled: true, pool: "cable" },
  mult: { name: "Mult", legs: 2, share: 0.6, damage: 1, charges: true, endsOn: "any", from: "modulator", cabled: true, pool: "cable" },
  inverter: { name: "Inverter", legs: 1, share: 1, damage: 5, charges: false, endsOn: "wall", from: "modulator", cabled: true, pool: "cable" },
  sync: { name: "Sync", legs: 1, share: 0, damage: 0, charges: false, endsOn: "oscillator", from: "oscillator", cabled: false, pool: "sync" },
};

export function cableName(type: CableType): string {
  return CABLE_KINDS[type].name;
}

export function isCableType(value: unknown): value is CableType {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(CABLE_KINDS, value);
}

// How many legs a type runs, and the share of the output each carries.
export function legCount(type: CableType): 1 | 2 {
  return CABLE_KINDS[type].legs;
}

export function legShare(type: CableType): number {
  return CABLE_KINDS[type].share;
}

// What a leg of `type` into a wall deals per unit of its share, and
// whether it charges the oscillator or striking Arm it ends on.
export function legDamage(type: CableType): number {
  return CABLE_KINDS[type].damage;
}

export function legCharges(type: CableType): boolean {
  return CABLE_KINDS[type].charges;
}

// Whether a leg of `type` counts as a cable in for a Formant's `cabled`.
export function isCabled(type: CableType): boolean {
  return CABLE_KINDS[type].cabled;
}

// What a cable of `type` starts from, and which allowance it draws from.
export function cableSource(type: CableType): "modulator" | "oscillator" {
  return CABLE_KINDS[type].from;
}

// Whether a cable of `type` joins two oscillators, so that for the
// source's own pattern the far one stands in as a neighbour (the Sync).
export function joinsOscillators(type: CableType): boolean {
  return CABLE_KINDS[type].from === "oscillator" && CABLE_KINDS[type].endsOn === "oscillator";
}

export function cablePool(type: CableType): CablePool {
  return CABLE_KINDS[type].pool;
}

// How many cables of `pool` are on the board.
export function cablesIn(board: Board, pool: CablePool): number {
  return board.cables.filter((cable) => cablePool(cable.type) === pool).length;
}

// The cells a cable's legs end on, in leg order: `target`, then a
// two-leg cable's `second`.
export function legsOf(cable: Cable): Cell[] {
  return "second" in cable ? [cable.target, cable.second] : [cable.target];
}

// A cable of `type` from `source` with legs on `legs`, in leg order, or
// null when `legs` isn't as many as the type runs. The one place a cable
// is assembled: a patch, a repatch and the save reader all build here.
export function cableWith(type: CableType, source: Cell, legs: readonly Cell[]): Cable | null {
  if (legs.length !== legCount(type)) return null;
  const at = (cell: Cell): Cell => ({ q: cell.q, r: cell.r });
  const [target, second] = legs;
  return (second === undefined ? { type, source: at(source), target: at(target!) } : { type, source: at(source), target: at(target!), second: at(second) }) as Cable;
}

// The cable with leg `leg` aimed at `cell` (a copy; `cable` is untouched).
function withLeg(cable: Cable, leg: Leg, cell: Cell): Cable {
  const legs = legsOf(cable).map((at, index) => (index === leg ? cell : at));
  return cableWith(cable.type, cable.source, legs)!;
}

// Why the jack on `source` can't take a new cable of `type`, or null when
// it can: it holds what the type starts from (a modulator, or for a Sync
// an oscillator) with no cable yet.
export function jackRefusal(board: Board, source: Cell, type: CableType): string | null {
  const placed = moduleAt(board, source);
  const holds = placed ? categoryOf(placed.module) : null;
  if (cableSource(type) === "oscillator") {
    if (holds !== "oscillator") return `${aName(cableName(type))} joins two oscillators.`;
    if (cableFrom(board, source)) return `That oscillator already has ${aName(cableName(type), true)}.`;
    return null;
  }
  if (holds !== "modulator") return "Only a modulator has a jack.";
  if (cableFrom(board, source)) return "That modulator is already patched.";
  return null;
}

// Why a leg can't run from its jack to `target`, crossings aside. An open
// cell or a wall inside the current arc is a target (issue #34), except an
// `Only Arm damage` wall (issue #48), and a cell on or beside a standing
// `No cables` wall (issue #84).
function routeRefusal(board: Board, source: Cell, target: Cell): string | null {
  const kind = cellKind(board, target);
  if (kind === "dark") return "That cell is dark.";
  if (kind === "wall" && wallAt(target)?.modifier === "armOnly") return `${modifierName("armOnly")}.`;
  if (besideNoCables(board, target)) return "No cable ends beside this wall.";
  if (sameCell(source, target)) return "A cable can't end where it starts.";
  if (distance(source, target) > CABLE_LENGTH) return `That cable is longer than ${CABLE_LENGTH}.`;
  return null;
}

// Whether `cell` is, or borders, a standing wall no cable leg may end
// beside. A wall outside the arc refuses nothing: the player can't see it.
function besideNoCables(board: Board, cell: Cell): boolean {
  return [cell, ...neighbours(cell)].some((at) => cellKind(board, at) === "wall" && !cableEndsBeside(wallOf(at)));
}

// Why the legs, taken together, aren't a shape the type runs.
function shapeRefusal(board: Board, cable: Cable): string | null {
  const kind = CABLE_KINDS[cable.type];
  const legs = legsOf(cable);
  if (legs.some((leg, index) => legs.slice(0, index).some((other) => sameCell(leg, other)))) return `${aName(kind.name)}'s legs can't end on one cell.`;
  if (kind.endsOn === "wall" && legs.some((leg) => cellKind(board, leg) !== "wall")) return `${aName(kind.name)} ends on a wall.`;
  if (kind.endsOn === "oscillator") {
    if (legs.some((leg) => !holdsOscillator(board, leg))) return `${aName(kind.name)} joins two oscillators.`;
    if (legs.some((leg) => distance(cable.source, leg) === 1)) return "Those two already touch.";
  }
  return null;
}

function holdsOscillator(board: Board, cell: Cell): boolean {
  const placed = moduleAt(board, cell);
  return placed !== undefined && categoryOf(placed.module) === "oscillator";
}

// `A Patch`, `An Inverter` (`a Sync` mid-sentence).
function aName(name: string, midSentence = false): string {
  const article = /^[AEIOU]/.test(name) ? "An" : "A";
  return `${midSentence ? article.toLowerCase() : article} ${name}`;
}

// Why legs from `source` to `targets` would cross one of `others`. Legs of
// one cable share a jack, so they never count against each other.
function crossingRefusal(source: Cell, targets: Cell[], others: Cable[]): string | null {
  const crossing = others.some((other) => legsOf(other).some((far) => targets.some((target) => crosses(source, target, other.source, far))));
  return crossing ? "That cable would cross another." : null;
}

function routesRefusal(board: Board, source: Cell, targets: Cell[]): string | null {
  for (const target of targets) {
    const route = routeRefusal(board, source, target);
    if (route) return route;
  }
  return null;
}

// Why a new cable can't join the board, whatever the mode: the rules a
// patch runs once the layout is unlocked, and the ones a saved cable is
// read by (engine/save.ts).
export interface CableRoom {
  board: Board;
  cableAllowance: number;
  // The Syncs' own allowance (issue #93): a Sync never counts against
  // the cable allowance, nor a cable against it.
  syncAllowance: number;
  arrivedCables: CableType[];
}

// What `pool` allows on the board.
export function allowanceOf(room: { cableAllowance: number; syncAllowance: number }, pool: CablePool): number {
  return pool === "sync" ? room.syncAllowance : room.cableAllowance;
}

// The rules for a new cable of `type` from `source` with legs to `targets`
// (all of them, or the first alone while a Mult's second is still to come).
function newLegsRefusal(game: CableRoom, type: CableType, source: Cell, targets: Cell[]): string | null {
  const board = game.board;
  if (!game.arrivedCables.includes(type)) return `${cableName(type)} hasn't arrived yet.`;
  const jack = jackRefusal(board, source, type);
  if (jack) return jack;
  const route = routesRefusal(board, source, targets);
  if (route) return route;
  const pool = cablePool(type);
  if (cablesIn(board, pool) >= allowanceOf(game, pool)) return pool === "sync" ? `${cableName(type)} allowance is full.` : "Cable allowance is full.";
  return crossingRefusal(source, targets, board.cables);
}

export function newCableRefusal(game: CableRoom, cable: Cable): string | null {
  return newLegsRefusal(game, cable.type, cable.source, legsOf(cable)) ?? shapeRefusal(game.board, cable);
}

// The board with its derived cable allowance and cable types (issue #38).
export function cableRoom(state: GameState): CableRoom {
  const { cableAllowance, syncAllowance, arrivedCables } = grantsOf(state);
  return { board: state.game.board, cableAllowance, syncAllowance, arrivedCables };
}

// Why a new cable's first leg can't run from `source` to `target`: what
// the board's outlines read while a Mult's jack is plugged and its first
// leg not yet placed (the second click still to come).
export function firstLegRefusal(state: GameState, cable: CableType, source: Cell, target: Cell): string | null {
  return locked(state) ?? newLegsRefusal(cableRoom(state), cable, source, [target]);
}

// The cable a patch action would add, or why it can't be built at all.
function cableOf(action: Extract<CableAction, { type: "patchCable" }>): Cable | string {
  const legs = legCount(action.cable) === 2 ? [action.target, action.second] : [action.target];
  if (legs.some((leg) => leg === undefined)) return `${aName(cableName(action.cable))} runs to two cells.`;
  return cableWith(action.cable, action.source, legs as Cell[])!;
}

// The re-aimed cable a repatch would leave, or why it can't.
function reaimed(board: Board, action: Extract<CableAction, { type: "repatchCable" }>): Cable | string {
  const placed = cableFrom(board, action.source);
  if (!placed) return "No cable runs from that cell.";
  const leg = action.leg ?? 0;
  if (leg >= legCount(placed.type)) return `${aName(cableName(placed.type))} has one leg.`;
  return withLeg(placed, leg, action.target);
}

// Why `apply` would refuse this cable action, or null when it would take
// it. Reads the state; never changes it.
export function cableRefusal(state: GameState, action: CableAction): string | null {
  const refused = locked(state);
  if (refused) return refused;
  const board = state.game.board;
  switch (action.type) {
    case "patchCable": {
      const cable = cableOf(action);
      return typeof cable === "string" ? cable : newCableRefusal(cableRoom(state), cable);
    }
    case "repatchCable": {
      const cable = reaimed(board, action);
      if (typeof cable === "string") return cable;
      const others = board.cables.filter((other) => !sameCell(other.source, action.source));
      return routeRefusal(board, cable.source, action.target) ?? shapeRefusal(board, cable) ?? crossingRefusal(cable.source, legsOf(cable), others);
    }
    case "unplugCable":
      return cableFrom(board, action.source) ? null : "No cable runs from that cell.";
  }
}

// Applies a cable action to the draft state, once the rules allow it.
export function recable(state: GameState, action: CableAction): CableResult {
  const reason = cableRefusal(state, action);
  if (reason !== null) return { ok: false, reason };
  const board = state.game.board;
  switch (action.type) {
    case "patchCable":
      board.cables.push(cableOf(action) as Cable);
      break;
    case "repatchCable": {
      const cable = reaimed(board, action) as Cable;
      board.cables = board.cables.map((other) => (sameCell(other.source, action.source) ? cable : other));
      break;
    }
    case "unplugCable": {
      const placed = cableFrom(board, action.source)!;
      board.cables = board.cables.filter((cable) => cable !== placed);
      break;
    }
  }
  return { ok: true };
}

import { isCabled, joinsOscillators, legsOf } from "./cables";
import { addCell, DIRECTIONS, cellKey, lineDirection, mirror, neighbours, rotate, sameCell, type Cell } from "./hex";
import { categoryOf, effectOf, isBreatherOscillator, isEffect, patternOf, type PartnerRule, type Pattern } from "./modules";
import { moduleAt } from "./placement";
import type { Board, ModuleType, Placement, ResonanceInstance, ResonancePartner } from "./types";

// The resonance matcher (spec chunk 02, issue #26). A pattern is data
// relative to its oscillator (engine/modules.ts); this module turns it,
// mirrors it, and finds the distinct sets of partner cells that satisfy it.
// It reads the pattern's data, never the oscillator's type: a per-path
// partner rule and the `cabled` requirement (issue #75) are data too.

// The override point (issue #91): what, for one oscillator's own pattern,
// differs from the real board. `step` answers a step from the oscillator
// itself in a (turned) direction: a cell to land on instead of the real
// neighbour, with `via` the oscillator whose cord it went through (Sync,
// #93), or null for the real neighbour. `holds` says a cell counts as
// holding a type (Chorus, #98), or undefined for what the board holds.
// `partners` lists partners found beside the pattern's paths, which every
// orientation adds (a Unison's Sync partners, review of #90).
// Only this module builds one (`overrideFor`), from the board and the
// oscillator; nothing outside the matcher branches on it.
export interface AdjacencyOverride {
  step?(direction: number): { cell: Cell; via: Cell } | null;
  holds?(cell: Cell): ModuleType | undefined;
  partners?(): ResonancePartner[];
}

// The override for `origin`'s own pattern: the Sync leaving `origin`
// (#93), or for a pattern that counts Sync partners every Sync's far
// oscillator; and the Chorus cells bordering it, which count as holding a
// copy of it (#98).
function overrideFor(board: Board, origin: Placement): AdjacencyOverride {
  const syncs = patternOf(origin.module)?.syncs === "partners" ? syncPartners(board, origin) : syncStep(board, origin);
  return { ...syncs, ...chorusHolds(board, origin) };
}

// Every oscillator a Sync joins to `origin`, from it or to it (Unison,
// review of #90), as one more partner beside its neighbours: the
// neighbour the cord leaves through still counts. `via` is the cord's
// source, so the outline can follow it.
function syncPartners(board: Board, origin: Placement): Pick<AdjacencyOverride, "partners"> {
  const partners = board.cables.flatMap((cable) => {
    if (!joinsOscillators(cable.type)) return [];
    const far = sameCell(cable.source, origin.cell) ? cable.target : sameCell(cable.target, origin.cell) ? cable.source : null;
    const held = far && moduleAt(board, far);
    if (!held || categoryOf(held.module) !== "oscillator") return [];
    return [{ cell: { q: far.q, r: far.r }, module: held.module, via: { q: cable.source.q, r: cable.source.r } }];
  });
  return partners.length === 0 ? {} : { partners: () => partners };
}

// A Sync from `origin` (issue #93): a step from `origin` in the direction
// the Sync's line leaves it lands on the far end, while an oscillator
// stands there. A Sync whose far cell has emptied does nothing.
function syncStep(board: Board, origin: Placement): Pick<AdjacencyOverride, "step"> {
  const cord = board.cables.find((cable) => joinsOscillators(cable.type) && sameCell(cable.source, origin.cell));
  if (!cord) return {};
  const far = moduleAt(board, cord.target);
  if (!far || categoryOf(far.module) !== "oscillator") return {};
  const leaves = lineDirection(origin.cell, cord.target);
  const target = { q: cord.target.q, r: cord.target.r };
  const via = { q: origin.cell.q, r: origin.cell.r };
  return { step: (direction) => (direction === leaves ? { cell: target, via } : null) };
}

// Each Chorus bordering `origin` counts, for its own pattern, as holding
// `origin`'s type (issue #98). Read by role, never by type.
function chorusHolds(board: Board, origin: Placement): Pick<AdjacencyOverride, "holds"> {
  const choruses = neighbours(origin.cell).filter((cell) => {
    const held = moduleAt(board, cell);
    return !!held && isEffect(held.module) && effectOf(held.module).role === "chorus";
  });
  if (choruses.length === 0) return {};
  return { holds: (cell) => (choruses.some((chorus) => sameCell(chorus, cell)) ? origin.module : undefined) };
}

// Whose pattern the matcher is walking, and how that oscillator sees the board.
interface View {
  board: Board;
  origin: Placement;
  override: AdjacencyOverride;
}

interface Step {
  cell: Cell;
  via?: Cell;
}

// The one adjacency question: the cell next to `at` in `direction`, as the
// origin's own pattern sees it. Every pattern step goes through it; only a
// step from the origin itself consults the override.
function adjacent(view: View, at: Step, direction: number): Step {
  if (sameCell(at.cell, view.origin.cell)) {
    const far = view.override.step?.(direction);
    if (far) return { cell: far.cell, via: far.via };
  }
  return { cell: addCell(at.cell, DIRECTIONS[direction]!), ...(at.via ? { via: at.via } : {}) };
}

// The partner `cell` gives the path asking `rule`, as the origin's own
// pattern sees it: what the board holds when the rule admits it, else the
// type the cell counts as (a Chorus, #98, stays an Effect for a rule that
// partners Effects), else none.
function partnerAt(view: View, cell: Cell, rule: PartnerRule): ResonancePartner | null {
  const held = moduleAt(view.board, cell);
  const real: ResonancePartner | null = held ? { cell: { q: held.cell.q, r: held.cell.r }, module: held.module } : null;
  if (real && admits(rule, real)) return real;
  const counts = view.override.holds?.(cell);
  if (!counts) return null;
  const standIn: ResonancePartner = { cell: { q: cell.q, r: cell.r }, module: counts, ...(held && held.module !== counts ? { holds: held.module } : {}) };
  return admits(rule, standIn) ? standIn : null;
}

// Each orientation's partner steps: where every path of `pattern` ends.
function walks(view: View, pattern: Pattern): Step[][] {
  return orientations(pattern).map((turn) =>
    pattern.paths.map((path) => path.reduce((at, step) => adjacent(view, at, turn[step]!), { cell: view.origin.cell } as Step)));
}

function directionIndex(vector: Cell): number {
  return DIRECTIONS.findIndex((d) => sameCell(d, vector));
}

// The direction maps of a pattern's orientations: 6 rotations, and their
// mirror images unless the pattern opts out.
function orientations(pattern: Pattern): number[][] {
  const maps: number[][] = [];
  for (const mirrored of pattern.mirrored === false ? [false] : [false, true]) {
    for (let k = 0; k < 6; k++) {
      maps.push(DIRECTIONS.map((d) => directionIndex(rotate(mirrored ? mirror(d) : d, k))));
    }
  }
  return maps;
}

// The rule the partner on path `index` must satisfy.
function ruleFor(pattern: Pattern, index: number): PartnerRule {
  return isRuleList(pattern.partner) ? pattern.partner[index]! : pattern.partner;
}

function isRuleList(partner: Pattern["partner"]): partner is readonly PartnerRule[] {
  return Array.isArray(partner);
}

// Whether a cable leg (a Patch, either Mult leg) ends on `cell`. A Delay's
// copy isn't a cable, and neither is plain reach or a Sync (issue #93).
function cabledInto(board: Board, cell: Cell): boolean {
  return board.cables.some((cable) => isCabled(cable.type) && legsOf(cable).some((leg) => sameCell(leg, cell)));
}

function admits(rule: PartnerRule, placement: ResonancePartner): boolean {
  if (rule.kind === "any") return true;
  if (rule.kind === "breather") return isBreatherOscillator(placement.module);
  if (rule.kind === "type") return placement.module === rule.module;
  return categoryOf(placement.module) === rule.category;
}

// Each orientation of a pattern laid on `origin`: its partner cells in
// path order, each with the rule its partner must satisfy (and `via` when
// the path went through a cord, `counts` when the cell counts as holding a
// type for this pattern, a Chorus's, #98). The pace runner reads it to
// close a pattern (issue #77); the matcher's own walk is the same.
// `override` is for tests; the matcher builds its own.
export function patternCells(
  board: Board,
  pattern: Pattern,
  origin: Placement,
  override: AdjacencyOverride = overrideFor(board, origin),
): { cell: Cell; rule: PartnerRule; via?: Cell; counts?: ModuleType }[][] {
  return walks({ board, origin, override }, pattern).map((ends) =>
    ends.map((end, index) => {
      const counts = override.holds?.(end.cell);
      return { ...end, rule: ruleFor(pattern, index), ...(counts ? { counts } : {}) };
    }));
}

// The satisfied instances of the pattern of the oscillator `origin`. Two
// orientations that land on the same partner cells are one instance.
// `override` is for tests; the matcher builds its own.
export function instancesOf(board: Board, origin: Placement, override: AdjacencyOverride = overrideFor(board, origin)): ResonanceInstance[] {
  const pattern = patternOf(origin.module);
  if (!pattern) return [];
  if (pattern.cabled && !cabledInto(board, origin.cell)) return [];
  const view: View = { board, origin, override };
  const need = pattern.atLeast ?? pattern.paths.length;
  const found = new Map<string, ResonanceInstance>();
  for (const ends of walks(view, pattern)) {
    const partners: ResonancePartner[] = [];
    ends.forEach((end, index) => {
      const held = partnerAt(view, end.cell, ruleFor(pattern, index));
      if (held && !sameCell(held.cell, origin.cell)) partners.push(end.via ? { ...held, via: end.via } : held);
    });
    partners.push(...(override.partners?.() ?? []));
    if (partners.length < need) continue;
    for (const group of pattern.distinct === "type" ? byType(partners) : [partners]) {
      // Keyed by cell: two paths reaching one cell, by cord or not, are one.
      const key = group.map((p) => cellKey(p.cell)).sort().join(" ");
      if (!found.has(key)) found.set(key, { partners: group });
    }
  }
  return [...found.values()];
}

// The partners grouped by the type each stood as (Unison, issue #103):
// one group per distinct type, in first-found order.
function byType(partners: readonly ResonancePartner[]): ResonancePartner[][] {
  const groups = new Map<ModuleType, ResonancePartner[]>();
  for (const p of partners) groups.set(p.module, [...(groups.get(p.module) ?? []), p]);
  return [...groups.values()];
}

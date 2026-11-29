import { legsOf } from "./cables";
import { addCell, DIRECTIONS, cellKey, mirror, rotate, sameCell, type Cell } from "./hex";
import { categoryOf, isBreatherOscillator, patternOf, type PartnerRule, type Pattern } from "./modules";
import { moduleAt } from "./placement";
import type { Board, Placement, ResonanceInstance } from "./types";

// The resonance matcher (spec chunk 02, issue #26). A pattern is data
// relative to its oscillator (engine/modules.ts); this module turns it,
// mirrors it, and finds the distinct sets of partner cells that satisfy it.
// It reads the pattern's data, never the oscillator's type: a per-path
// partner rule and the `cabled` requirement (issue #75) are data too.

// The one adjacency question: the cell next to `cell` in `direction`.
// Every pattern step goes through it, so chunk 08's Sync cables, which
// make two oscillators count as adjacent, extend it here without touching
// the matcher.
export function adjacent(_board: Board, cell: Cell, direction: number): Cell {
  return addCell(cell, DIRECTIONS[direction]!);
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
// copy isn't a cable, and neither is plain reach.
function cabledInto(board: Board, cell: Cell): boolean {
  return board.cables.some((cable) => legsOf(cable).some((leg) => sameCell(leg, cell)));
}

function admits(rule: PartnerRule, placement: Placement): boolean {
  if (rule.kind === "any") return true;
  if (rule.kind === "breather") return isBreatherOscillator(placement.module);
  if (rule.kind === "type") return placement.module === rule.module;
  return categoryOf(placement.module) === rule.category;
}

// Each orientation of a pattern laid on `origin`: its partner cells in
// path order, each with the rule its partner must satisfy. The pace
// runner reads it to close a pattern (issue #77); the matcher's own walk
// is the same.
export function patternCells(board: Board, pattern: Pattern, origin: Cell): { cell: Cell; rule: PartnerRule }[][] {
  return orientations(pattern).map((turn) =>
    pattern.paths.map((path, index) => ({ cell: path.reduce((at, step) => adjacent(board, at, turn[step]!), origin), rule: ruleFor(pattern, index) })));
}

// The satisfied instances of the pattern of the oscillator `origin`. Two
// orientations that land on the same partner cells are one instance.
export function instancesOf(board: Board, origin: Placement): ResonanceInstance[] {
  const pattern = patternOf(origin.module);
  if (!pattern) return [];
  if (pattern.cabled && !cabledInto(board, origin.cell)) return [];
  const need = pattern.atLeast ?? pattern.paths.length;
  const found = new Map<string, ResonanceInstance>();
  for (const turn of orientations(pattern)) {
    const partners: Placement[] = [];
    pattern.paths.forEach((path, index) => {
      const cell = path.reduce((at, step) => adjacent(board, at, turn[step]!), origin.cell);
      const held = moduleAt(board, cell);
      if (held && !sameCell(held.cell, origin.cell) && admits(ruleFor(pattern, index), held)) partners.push(held);
    });
    if (partners.length < need) continue;
    const key = partners.map((p) => cellKey(p.cell)).sort().join(" ");
    if (!found.has(key)) found.set(key, { partners: partners.map((p) => ({ cell: { q: p.cell.q, r: p.cell.r }, module: p.module })) });
  }
  return [...found.values()];
}

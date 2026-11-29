import { corners, toPixel, type Cell, type Point } from "../../engine/hex";

// Drawn coordinates to two decimals, so the SVG text stays short; `+ 0`
// keeps a signed zero out of the markup.
export function round(n: number): number {
  return Math.round(n * 100) / 100 + 0;
}

// The unit vector from `from` to `to` (zero when they coincide).
export function unit(from: Point, to: Point): Point {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const length = Math.hypot(dx, dy) || 1;
  return { x: dx / length, y: dy / length };
}

// The point `by` units from `from` toward `to`.
export function toward(from: Point, to: Point, by: number): Point {
  const u = unit(from, to);
  return { x: from.x + u.x * by, y: from.y + u.y * by };
}

// The edge a cell shares with its neighbour in `facing`: corner i to
// i + 1 borders DIRECTIONS[i + 1], so facing f is the edge from corner
// f − 1 (issue #70).
export function sharedEdge(cell: Cell, facing: number, size: number): string {
  const c = corners(toPixel(cell, size), size);
  const a = c[(facing + 5) % 6]!;
  const b = c[facing]!;
  return `M ${round(a.x)} ${round(a.y)} L ${round(b.x)} ${round(b.y)}`;
}

import type { Point } from "../../engine/hex";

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

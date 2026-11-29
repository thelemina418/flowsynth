import { cellKey, LIFETIME_RADIUS, neighbours, ring, sameCell, type Cell } from "../../engine/hex";
import type { BoardRates } from "../../engine/types";
import { outlinePath } from "./Resonances";

// A Looper's field and landing (issue #102): while the Looper is selected
// or inspected, its 6 neighbours wear the Reverb's dashed field outline and
// the cell its copies land on its own outline, both in the Effect hue.
// Calm by default: nothing draws otherwise. Static: reduced motion needs
// nothing.
export function Loop({ rates, shown, size }: { rates: BoardRates; shown: Cell | null; size: number }) {
  const loop = shown ? rates.effects.find((e) => e.role === "loop" && sameCell(e.cell, shown)) : undefined;
  if (loop?.role !== "loop") return null;
  const field = neighbours(loop.cell).filter((n) => ring(n) <= LIFETIME_RADIUS);
  return (
    <g class="loop" aria-hidden="true">
      <path class="field" data-category="effect" data-loop-field={cellKey(loop.cell)} d={outlinePath(field, size)} />
      {ring(loop.landing) <= LIFETIME_RADIUS && (
        <path class="loop-landing" data-category="effect" data-loop-landing={cellKey(loop.landing)} d={outlinePath([loop.landing], size)} />
      )}
    </g>
  );
}

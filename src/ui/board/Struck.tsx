import { cellKey, sameCell, type Cell } from "../../engine/hex";
import { strikeOf } from "../../engine/modules";
import type { BoardRates } from "../../engine/types";
import { outlinePath } from "./Resonances";

// A Lance's struck walls (issue #97): while the Lance is inspected, each
// wall it strikes, the faced one and the one behind it, wears its own
// outline in the Arm hue, so the pierce reads on the board. Calm by
// default: nothing draws while it isn't selected. Static: reduced motion
// needs nothing.
export function Struck({ rates, shown, size }: { rates: BoardRates; shown: Cell | null; size: number }) {
  const arm = shown ? rates.arms.find((a) => sameCell(a.cell, shown)) : undefined;
  if (arm?.role !== "strike" || !strikeOf(arm.module).pierce) return null;
  return (
    <g class="struck" aria-hidden="true">
      {arm.struck.map((w) => (
        <path key={cellKey(w.cell)} class="struck-mark" data-category="arm" data-struck={cellKey(w.cell)} d={outlinePath([w.cell], size)} />
      ))}
    </g>
  );
}

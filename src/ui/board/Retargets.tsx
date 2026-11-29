import { addCell, cellKey, DIRECTIONS, sameCell } from "../../engine/hex";
import type { BoardRates } from "../../engine/types";
import { sharedEdge } from "./svg";

// Arms retarget (issue #101): an Arm striking a wall other than the one it
// faces wears a thin mark in the Arm hue on the edge it shares with that
// wall, so the target reads on the board while its pointer stays on its
// facing. Like a Filter's mark it is always drawn, thin and static:
// reduced motion needs nothing.
export function Retargets({ rates, size }: { rates: BoardRates; size: number }) {
  const marks = rates.arms.flatMap((a) => {
    if (a.role !== "strike" || !a.retargeted) return [];
    const [target] = a.struck;
    const d = target ? DIRECTIONS.findIndex((dir) => sameCell(addCell(a.cell, dir), target.cell)) : -1;
    return d < 0 ? [] : [{ cell: a.cell, target: target!.cell, d }];
  });
  if (marks.length === 0) return null;
  return (
    <g class="retargets" aria-hidden="true">
      {marks.map((m) => (
        <path key={cellKey(m.cell)} class="retarget-mark" data-category="arm" data-retarget={cellKey(m.target)} d={sharedEdge(m.cell, m.d, size)} />
      ))}
    </g>
  );
}

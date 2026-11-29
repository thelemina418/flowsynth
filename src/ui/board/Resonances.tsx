import { corners, DIRECTIONS, cellKey, sameCell, toPixel, addCell, type Cell, type Point } from "../../engine/hex";
import { joinsOscillators } from "../../engine/cables";
import { cordPath } from "./Cords";
import { patternOf } from "../../engine/modules";
import { round } from "./svg";
import type { Board, BoardRates } from "../../engine/types";

// The resonance outlines (spec chunk 02, issue #26): for each satisfied
// instance, the oscillator's cell and its partner cells share one thin
// engraved outline in the oscillator hue (hue = category only). Instances
// that cover the same cells draw one outline, since they would coincide.
// In flow the outline carries data-pulse and pulses slowly; the stylesheet
// holds it still under prefers-reduced-motion. No number is drawn.
//
// An instance closed through a Sync (issue #93) has a far partner apart
// from the rest: its outline runs along the Sync's cord, joining the two
// loops, so the reason it resonates is drawn.
// A breather-only pattern's instances (issue #94) draw, and pulse, only
// in a breather; the shell draws no board then (the player steps away),
// so on today's screens they stay hidden: calm by default.

interface Outline {
  members: Cell[];
  key: string;
  // The Syncs the instance went through, each from its source to its far end.
  cords: { source: Cell; target: Cell }[];
}

// The satisfied instances' member sets, one per distinct set of cells, in
// placement order. With the board, each names the Syncs it went through.
// Outside a breather, breather-only instances are left out.
export function outlinesOf(rates: BoardRates, board?: Board, breather = false): Outline[] {
  const seen = new Map<string, Outline>();
  for (const oscillator of rates.oscillators) {
    if (!breather && patternOf(oscillator.module)?.when === "breather") continue;
    for (const instance of oscillator.instances) {
      const members = [oscillator.cell, ...instance.partners.map((p) => p.cell)];
      const key = members.map(cellKey).sort().join(" ");
      const vias = instance.partners.flatMap((p) => (p.via ? [p.via] : [])).filter((via, i, all) => all.findIndex((other) => sameCell(other, via)) === i);
      const cords = vias.flatMap((via) => {
        const cable = board?.cables.find((c) => joinsOscillators(c.type) && sameCell(c.source, via));
        return cable ? [{ source: cable.source, target: cable.target }] : [];
      });
      if (!seen.has(key)) seen.set(key, { members, key, cords });
    }
  }
  return [...seen.values()];
}

const pointKey = (p: Point) => `${round(p.x)},${round(p.y)}`;

// The union's boundary as one closed path per loop. A flat-top hex's edge
// from corner i to corner i + 1 faces DIRECTIONS[i + 1]; an edge whose
// neighbour is not a member is on the boundary. Every hex's edges run the
// same way round, so boundary edges chain head to tail.
export function outlinePath(members: Cell[], size: number): string {
  const inside = new Set(members.map(cellKey));
  const next = new Map<string, Point>();
  for (const cell of members) {
    const points = corners(toPixel(cell, size), size);
    for (let i = 0; i < 6; i++) {
      if (inside.has(cellKey(addCell(cell, DIRECTIONS[(i + 1) % 6]!)))) continue;
      next.set(pointKey(points[i]!), points[(i + 1) % 6]!);
    }
  }
  const loops: string[] = [];
  while (next.size > 0) {
    const [startKey] = next.keys() as IterableIterator<string>;
    const steps: string[] = [startKey!];
    let at = next.get(startKey!)!;
    next.delete(startKey!);
    while (pointKey(at) !== startKey) {
      const key = pointKey(at);
      steps.push(key);
      const following = next.get(key);
      if (!following) break;
      next.delete(key);
      at = following;
    }
    loops.push(`M ${steps.join(" L ")} Z`);
  }
  return loops.join(" ");
}

export function Resonances({ rates, board, flowing, breather = false, size }: { rates: BoardRates; board: Board; flowing: boolean; breather?: boolean; size: number }) {
  return (
    <g class="resonances" aria-hidden="true">
      {outlinesOf(rates, board, breather).map(({ members, key, cords }) => (
        <path
          key={key}
          class="resonance"
          data-category="oscillator"
          data-members={key}
          data-via={cords.length > 0 ? cords.map((cord) => cellKey(cord.source)).join(" ") : undefined}
          data-pulse={flowing || breather ? "" : undefined}
          d={[outlinePath(members, size), ...cords.map((cord) => cordPath(cord.source, cord.target, size))].join(" ")}
        />
      ))}
    </g>
  );
}

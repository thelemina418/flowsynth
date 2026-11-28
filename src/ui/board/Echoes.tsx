import { cellKey, toPixel, type Cell, type Point } from "../../engine/hex";
import type { BoardRates, EchoRate } from "../../engine/types";
import { round } from "./svg";

// A Delay's line (issue #69): from the modulator behind it, through the
// Delay, to the cell its copy lands on, in the Effect hue, with a small
// tip at the landing end. Drawn only while a modulator sits behind it, so
// an idle Delay shows its facing pointer alone. Static: reduced motion
// needs nothing.

// How far short of each end's centre the line stops, in cell sizes, so it
// runs between the glyphs rather than over them.
const INSET = 0.75;
const TIP = 0.22;

function toward(from: Point, to: Point, by: number): Point {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const length = Math.hypot(dx, dy);
  return { x: from.x + (dx / length) * by, y: from.y + (dy / length) * by };
}

function echoPath(echo: EchoRate, size: number): string {
  const centre = (cell: Cell) => toPixel(cell, size);
  const source = centre(echo.source);
  const landing = centre(echo.landing);
  const start = toward(source, landing, INSET * size);
  const end = toward(landing, source, INSET * size);
  // The tip: two short strokes back from the end, ±30° off the line.
  const back = toward(end, start, TIP * size);
  const nx = (back.y - end.y) * Math.tan(Math.PI / 6);
  const ny = (end.x - back.x) * Math.tan(Math.PI / 6);
  const p = (pt: Point) => `${round(pt.x)} ${round(pt.y)}`;
  return `M ${p(start)} L ${p(end)} M ${p({ x: back.x + nx, y: back.y + ny })} L ${p(end)} L ${p({ x: back.x - nx, y: back.y - ny })}`;
}

export function Echoes({ rates, size }: { rates: BoardRates; size: number }) {
  const echoes = rates.effects.filter((e): e is EchoRate => e.role === "echo" && e.from !== null);
  return (
    <g class="echoes" aria-hidden="true">
      {echoes.map((echo) => (
        <path
          key={cellKey(echo.cell)}
          class="echo"
          data-category="effect"
          data-echo={cellKey(echo.cell)}
          data-from={cellKey(echo.source)}
          data-landing={cellKey(echo.landing)}
          d={echoPath(echo, size)}
        />
      ))}
    </g>
  );
}

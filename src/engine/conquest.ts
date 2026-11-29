import { cellKind, isOpen } from "./board";
import { EPS } from "./constants";
import { kindOpen } from "./era";
import { addCell, cellKey, DIRECTIONS, type Cell } from "./hex";
import { FLINT_CELL, poolCells, poolFull, poolKey, regenOf, SCHIST_CELL, wallAt } from "./map";
import { add, D, div, gt, gte, lte, min, mul, requireNotNaN, sub, type Num } from "./num";
import { computeBoardRates } from "./rates";
import type { Board, BoardRates, GameState, HabitClass, WallTally } from "./types";

// Wall HP and conquest (spec chunk 05, issue #49). One pure wall step moves
// every wall through a span of time at the cached rates, closed-form: over
// the span each wall follows hp(t) = min(full, hp₀ − (damage − regen) × t).
// Only a wall below full HP regenerates, so an untouched wall stays full.
// Conquest splits the span: the step finds the earliest instant a wall
// reaches 0, lets `segment` pay everything time pays (ν, practice) up to
// it, moves every wall to it, conquers the walls that fall there together,
// recomputes the rates once, and goes on with the rest. Internal to the
// flow walk: callers pass time through `advance`.

// One HP pool moving through the span: a wall's own, or a twinned pair's
// (issue #85), keyed by the pool's key cell. Every cell in `cells` falls
// with it.
interface Moving {
  cell: Cell;
  cells: Cell[];
  hp: Num;
  full: Num;
  // damage − regen; regen alone for a wall nothing fights.
  net: Num;
  // Whether anything damages it over the span.
  attacked: boolean;
}

// Every wall the span can move: each wall below full, and each wall the
// rates say takes damage, while its cell is still a wall.
// `damage` scales what the rates deal (a breather's 2×, issue #51); regen
// never scales.
function movingWalls(state: GameState, damage: number): Moving[] {
  const board = state.game.board;
  const byKey = new Map<string, Moving>();
  for (const entry of board.walls) {
    const wall = wallAt(entry.cell);
    if (!wall || cellKind(board, entry.cell) !== "wall") continue;
    const cells = poolCells(entry.cell);
    const regen = cells.map((c) => regenOf(wallAt(c)!)).reduce((a, b) => add(a, b));
    byKey.set(cellKey(entry.cell), { cell: entry.cell, cells, hp: entry.hp, full: poolFull(entry.cell), net: sub(0, regen), attacked: false });
  }
  for (const rate of scaledWalls(state.game.rates, damage).walls) {
    if (cellKind(board, rate.cell) !== "wall") continue;
    // A twinned wall's rate carries its pool's net, so either twin's will do.
    const cell = poolKey(rate.cell);
    const key = cellKey(cell);
    const known = byKey.get(key);
    const attacked = gt(rate.damage, 0) || (known?.attacked ?? false);
    byKey.set(key, { cell, cells: poolCells(cell), hp: known?.hp ?? rate.full, full: rate.full, net: rate.net, attacked });
  }
  return [...byKey.values()];
}

// Seconds until the wall reaches 0, or null while it isn't losing HP.
function fallsIn(wall: Moving): number | null {
  return gt(wall.net, 0) ? div(wall.hp, wall.net).toNumber() : null;
}

// Two instants this close are the same instant: the closed form's own
// rounding never splits a tie or delays a conquest.
function sameInstant(a: number, b: number): boolean {
  return Math.abs(a - b) <= EPS * Math.max(1, Math.abs(a), Math.abs(b));
}

// Roadie opens the first time a conquest leaves an open cell bordering the
// marked Flint (issue #53). Nothing else is written: its grants, the Goal,
// the Encyclopedia's Arms entry and `Ready · N` are derived.
function openRoadie(state: GameState): void {
  const game = state.game;
  if (game.openClasses.includes("roadie")) return;
  if (DIRECTIONS.some((d) => isOpen(game.board, addCell(FLINT_CELL, d)))) game.openClasses.push("roadie");
}

// Mixer opens with the conquest that makes the marked Schist an open cell
// (spec chunk 07, issue #68). As with Roadie, nothing else is written: its
// grants, the Effects entry and its chips are derived. The save reader
// calls this same rule on load, so a conquest from before Mixer existed
// still opens it.
export function openMixer(game: { board: Board; openClasses: HabitClass[] }): void {
  if (!game.openClasses.includes("mixer") && isOpen(game.board, SCHIST_CELL)) game.openClasses.push("mixer");
}

// Record begins with the conquest that makes the first Obsidian an open
// cell (spec chunk 08, issue #92), lighting ring 4. Only Demo moves: a
// later conquest leaves Record alone. The save reader calls this same
// rule before it reads wall HP, so a ring-4 wall's HP survives a load.
export function openRecord(board: Board): void {
  if (board.arc === "demo" && kindOpen(board, "obsidian")) board.arc = "record";
}

// The session's tally (issue #50): a wall joins it the first span
// something damages it, and from then on every span adds its net HP
// change, healing included. A fallen wall moves to the end, so the
// conquered ones read in conquest order.
function tallyWall(tally: WallTally[], wall: Moving, before: Num, after: Num, fell: boolean): void {
  let entry = tally.find((t) => t.cell.q === wall.cell.q && t.cell.r === wall.cell.r);
  if (!entry) {
    if (!wall.attacked) return;
    entry = { cell: { q: wall.cell.q, r: wall.cell.r }, lost: D(0), conquered: false };
    tally.push(entry);
  }
  entry.lost = requireNotNaN(add(entry.lost, sub(before, after)), "a wall's lost HP");
  if (fell) {
    entry.conquered = true;
    tally.splice(tally.indexOf(entry), 1);
    tally.push(entry);
  }
}

// The rates with each wall's damage scaled by `factor` and its net
// following; regen unchanged. A twinned wall's net is its pool's (issue
// #85), so the pool's damage (net + regen) is what scales. Factor 1
// returns the rates as they are: flow. Any other factor is a breather's,
// so a wall that takes damage only in a breather (issue #99) takes its
// `breatherDamage` there, at its `breatherRegen` (it is never twinned).
export function scaledWalls(rates: BoardRates, factor: number): BoardRates {
  if (factor === 1) return rates;
  return {
    ...rates,
    walls: rates.walls.map((w) => {
      if (w.breatherDamage !== undefined) {
        const damage = mul(w.breatherDamage, factor);
        const regen = w.breatherRegen ?? w.regen;
        return { ...w, damage, regen, net: sub(damage, regen) };
      }
      const damage = mul(w.damage, factor);
      return { ...w, damage, net: sub(mul(add(w.net, w.regen), factor), w.regen) };
    }),
  };
}

export function stepWalls(
  state: GameState,
  seconds: number,
  segment: (seconds: number) => void,
  tally: WallTally[] | null = null,
  damage = 1,
): void {
  let remaining = seconds;
  for (let guard = 0; remaining > 0; guard++) {
    if (guard > 1000) throw new Error("the wall step did not settle");
    const walls = movingWalls(state, damage);
    const instants = walls.map(fallsIn);
    const earliest = Math.min(...instants.map((t) => t ?? Infinity));
    const conquers = earliest < remaining || sameInstant(earliest, remaining);
    const span = conquers ? Math.max(0, Math.min(earliest, remaining)) : remaining;
    segment(span);
    const board = state.game.board;
    const kept: GameState["game"]["board"]["walls"] = [];
    const fallen: Cell[] = [];
    walls.forEach((wall, i) => {
      const t = instants[i];
      if (conquers && t !== null && t !== undefined && sameInstant(t, earliest)) {
        fallen.push(...wall.cells);
        if (tally) tallyWall(tally, wall, wall.hp, D(0), true);
        return;
      }
      const hp = requireNotNaN(min(wall.full, sub(wall.hp, mul(wall.net, span))), "a wall's HP");
      if (tally) tallyWall(tally, wall, wall.hp, lte(hp, 0) ? D(0) : hp, lte(hp, 0));
      if (lte(hp, 0)) fallen.push(...wall.cells);
      else if (!gte(hp, wall.full)) kept.push({ cell: { q: wall.cell.q, r: wall.cell.r }, hp });
    });
    // Walls the span didn't touch keep their entry (beyond the arc, say).
    const touched = new Set(walls.flatMap((w) => w.cells.map(cellKey)));
    board.walls = [...board.walls.filter((w) => !touched.has(cellKey(w.cell))), ...kept];
    remaining = conquers ? remaining - span : 0;
    if (fallen.length === 0) continue;
    for (const cell of fallen) board.open.push({ q: cell.q, r: cell.r });
    openRoadie(state);
    openMixer(state.game);
    openRecord(board);
    state.game.rates = computeBoardRates(board, state.records.classCredit.producer, state.game.console);
  }
}

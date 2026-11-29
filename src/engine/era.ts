import type { ActionResult } from "./actions";
import { add, D, div, floor, gte, requireNotNaN, type Num } from "./num";
import { wallAt, type WallKind } from "./map";
import type { Board, GameState } from "./types";

// The era (spec chunk 06, issue #61; GLOSSARY: Era): its ν is everything
// made since the era began, whatever was spent. Every place ν is credited
// earns through here, so the balance and the era's ν rise together and
// only spending tells them apart.
export function earn(state: GameState, made: Num): void {
  state.game.nous = requireNotNaN(add(state.game.nous, made), "nous");
  state.game.eraNous = requireNotNaN(add(state.game.eraNous, made), "the era's nous");
}

// The era's ν at which the era may end: the Prestige Goal shows from here.
export const PRESTIGE_AT = 1e6;

export function prestigeAvailable(state: GameState): boolean {
  return gte(state.game.eraNous, PRESTIGE_AT);
}

// Whether any prestige has ended an era: from then on the master section
// is on the console and the Arete readout sits beside ν (ADR-0029).
export function hasPrestiged(state: GameState): boolean {
  return state.game.prestiges > 0;
}

// Whether Demo has begun (spec chunk 07, issue #67): the board's arc is
// past Sketch. The one test every Demo grant asks (Auto, the pace runner's
// Demo play). The first prestige is what moves the arc; only the save
// reader, rebuilding the arc for a save written before arcs existed,
// reads the prestige count instead (save.ts `readBoard`).
export function demoBegun(state: GameState): boolean {
  return state.game.board.arc !== "sketch";
}

// Whether Record has begun (spec chunk 08, issue #92): the board's arc is
// past Demo. The first Obsidian's conquest is what moves the arc
// (conquest.ts `openRecord`); the save reader rebuilds it by the same rule.
// `recordArc` is the board-level twin, for readers that hold only a board
// (the rates).
export function recordArc(board: Board): boolean {
  return board.arc !== "sketch" && board.arc !== "demo";
}

export function recordBegun(state: GameState): boolean {
  return recordArc(state.game.board);
}

// Whether any owned cell's authored wall is of this kind: a conquest of
// it. The one reader the Goal, the arc moves and the pace runner share.
export function kindOpen(board: Board, kind: WallKind): boolean {
  return board.open.some((cell) => wallAt(cell)?.kind === kind);
}

// The Arete the board shows beside ν: the balance from the first prestige
// on, null before it.
export function shownArete(state: GameState): Num | null {
  return hasPrestiged(state) ? state.game.arete : null;
}

// The Arete a prestige would bank now: floor(sqrt(era ν / 1e6)). The
// confirmation, the Goal and the pace runner share this one reader.
export function prestigeGainOf(state: GameState): Num {
  return floor(div(state.game.eraNous, PRESTIGE_AT).sqrt());
}

// Prestige (issue #62; ADR-0039, ADR-0093): in upgrade mode at 1e6 era ν,
// bank the Arete the era's ν is worth at this moment, count the prestige,
// and zero ν, the era's ν and every channel and bus level. The board,
// cables, classes, records, the banked breather, the Encyclopedia and the
// console's disclosure all stay. The one exception is the arc: the first
// prestige moves the board from Sketch into Demo (spec chunk 07, issue
// #67), lighting ring 3; a later one leaves it alone. The caller (apply)
// recomputes the rates once, which covers ring 3's new pressure.
export function prestige(state: GameState): ActionResult {
  if (state.game.mode !== "upgrade") return { ok: false, reason: "Prestige waits until no session or breather is running." };
  if (!prestigeAvailable(state)) return { ok: false, reason: "The era's ν hasn't reached 1e6." };
  const game = state.game;
  game.arete = requireNotNaN(add(game.arete, prestigeGainOf(state)), "Arete");
  game.prestiges++;
  if (!demoBegun(state)) game.board.arc = "demo";
  game.nous = D(0);
  game.eraNous = D(0);
  game.console.channels = {};
  game.console.buses = {};
  return { ok: true };
}

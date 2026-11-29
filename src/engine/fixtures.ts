import { advance, type Advanced } from "./advance";
import { apply, type ApplyResult } from "./apply";
import { isOpen } from "./board";
import type { Cell } from "./hex";
import { classLevel, grantsOf, type Grants } from "./levels";
import { D, isNum } from "./num";
import { createInitialState } from "./state";
import type { Presence } from "./trust";
import { DEFAULT_HABIT_COLOR } from "./habits";
import type { AdvanceMode, GameState, Intention, Habit, HabitClass, ModuleType } from "./types";

// The test harness. The engine's doors are pure; a test that walks one
// state through many steps holds one object instead, so these run the pure
// door and write the returned state back into it — every habit or
// Intention the test holds keeps its identity and reads the new values.
export function applyIn(state: GameState, action: Parameters<typeof apply>[1]): ApplyResult {
  const result = apply(state, action);
  writeBack(state, result.state);
  return result;
}

export function advanceIn(
  state: GameState,
  seconds: number,
  mode: AdvanceMode,
  presence: Presence = "visible",
  driftStepSeconds = 0,
): Advanced {
  const result = advance(state, seconds, mode, presence, driftStepSeconds);
  writeBack(state, result.state);
  return result;
}

function isContainer(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !isNum(value);
}

function writeBack(target: GameState, next: GameState): void {
  if (target !== next) writeInto(target as unknown as Record<string, unknown>, next as unknown as Record<string, unknown>);
}

function writeInto(target: Record<string, unknown>, next: Record<string, unknown>): void {
  if (Array.isArray(target) && Array.isArray(next)) target.length = next.length;
  for (const key of Object.keys(target)) if (!(key in next)) delete target[key];
  for (const [key, value] of Object.entries(next)) {
    const current = target[key];
    if (isContainer(current) && isContainer(value) && Array.isArray(current) === Array.isArray(value)) writeInto(current, value);
    else target[key] = value;
  }
}

export function fresh(): GameState {
  return createInitialState();
}

// A habit, created through `apply` and selected as the session's active
// habit. Awaiting its class unless one is given.
export function giveHabit(state: GameState, name = "Piano", habitClass?: HabitClass): { habit: Habit } {
  const created = applyIn(state, habitClass ? { type: "createHabit", name, habitClass } : { type: "createHabit", name });
  if (!created.ok || !created.id) throw new Error(`fixture habit failed: ${created.reason}`);
  if (!applyIn(state, { type: "selectHabit", id: created.id }).ok) throw new Error("fixture habit select failed");
  return { habit: state.records.habits.find((h) => h.id === created.id)! };
}

// A started session (issue #39): `startSession` carries a classed habit,
// so this starts on the given habit, the active one, or the first live
// one, and makes an Engineer "Piano" when there is none. Two shapes the
// engine never starts stand for what a migrated save can hold: a null
// target is an open-ended session, and a habit still awaiting its class
// runs unclassed (the fixture lends it a class for the start only).
export function begin(state: GameState, target: number | null = 1500, now = 0, habitId?: string): ApplyResult {
  const live = (h: Habit) => !h.archived;
  const habit =
    state.records.habits.find((h) => h.id === habitId) ??
    (habitId === undefined ? state.records.habits.find((h) => h.id === state.records.activeHabitId && live(h)) : undefined) ??
    (habitId === undefined ? state.records.habits.find((h) => live(h) && h.habitClass !== null) : undefined) ??
    (habitId === undefined && state.game.mode === "upgrade" ? habitOf(state, applyIn(state, { type: "createHabit", name: "Piano", habitClass: "engineer" })) : undefined);
  const awaiting = habit !== undefined && habit.habitClass === null;
  if (habit && awaiting) habit.habitClass = "engineer";
  const result = applyIn(state, { type: "startSession", habitId: habit?.id ?? habitId ?? "none", target: target ?? 1500, now });
  if (habit && awaiting) state.records.habits.find((h) => h.id === habit.id)!.habitClass = null;
  if (result.ok && target === null) state.game.session!.target = null;
  return result;
}

// The same, for tests that pass states along: starts on `state` and
// returns it.
export function started(state: GameState, now = 0, target: number | null = 1500): GameState {
  const result = begin(state, target, now);
  if (!result.ok) throw new Error(`fixture session failed: ${result.reason}`);
  return state;
}

// Class credit at the lowest level of `habitClass` whose derived grants
// (engine/levels.ts, issue #38) satisfy `enough`: allowance and types come
// from levels alone, so a test reaches them by credit.
function creditUntil(state: GameState, habitClass: HabitClass, enough: (grants: Grants) => boolean): void {
  for (let guard = 0; !enough(grantsOf(state)); guard++) {
    if (guard > 100) throw new Error(`no ${habitClass} level grants that`);
    state.records.classCredit[habitClass] = classLevel(state, habitClass).next;
  }
}

// Oscillator allowance and arrived types beyond the opening: Engineer
// credit at the lowest level that grants them (an Engineer level changes
// no rate). The allowance is at least the one asked for.
export function giveOscillators(state: GameState, grant: { allowance?: number; arrive?: ModuleType[] }): void {
  creditUntil(state, "engineer", (g) => g.allowance.oscillator >= (grant.allowance ?? 0) && (grant.arrive ?? []).every((m) => g.arrived.includes(m)));
}

// Modulator and cable allowance and arrived modulators beyond the
// opening: Producer credit at the lowest level that grants them. Producer
// credit also raises a Flywheel's output (0.1 charge/s per hour).
export function giveProducer(state: GameState, grant: { modulators?: number; cables?: number; syncs?: number; arrive?: ModuleType[] }): void {
  creditUntil(
    state,
    "producer",
    (g) =>
      g.allowance.modulator >= (grant.modulators ?? 0) &&
      g.cableAllowance >= (grant.cables ?? 0) &&
      g.syncAllowance >= (grant.syncs ?? 0) &&
      (grant.arrive ?? []).every((m) => g.arrived.includes(m)),
  );
}

// Owned open cells beyond the opening, as chunk 05's conquest will add
// them (issue #26). Owning a cell is not a layout change: no module moves,
// so the rates stay as they are.
export function ownCells(state: GameState, cells: Cell[]): void {
  for (const cell of cells) if (!isOpen(state.game.board, cell)) state.game.board.open.push({ q: cell.q, r: cell.r });
}

// A wall already worn down to `hp`, as an earlier fight would leave it
// (issue #49's `board.walls` entry): a stand-in for hours of flow, so a
// test can make a wall fall in seconds. Not a layout change.
export function woundWall(state: GameState, cell: Cell, hp: number): void {
  state.game.board.walls = [...state.game.board.walls.filter((w) => w.cell.q !== cell.q || w.cell.r !== cell.r), { cell: { q: cell.q, r: cell.r }, hp: D(hp) }];
}

// Roadie open, as the conquest of Shale and then Basalt (0,−1) leaves it
// (issue #53): both cells owned, and Roadie among the open classes.
export function openRoadie(state: GameState): void {
  ownCells(state, [{ q: -1, r: 1 }, { q: 0, r: -1 }]);
  if (!state.game.openClasses.includes("roadie")) state.game.openClasses.push("roadie");
}

// A complete hand-built habit shape for tests that push habits directly.
export function plainHabit(id = "h1", name = "Piano"): Habit {
  return { id, name, seconds: 0, archived: false, color: DEFAULT_HABIT_COLOR, habitClass: null };
}

// The habit or Intention a create action made, read from the state.
export function habitOf(state: GameState, made: ApplyResult): Habit {
  const habit = state.records.habits.find((h) => h.id === made.id);
  if (!habit) throw new Error(`no habit was made: ${made.reason}`);
  return habit;
}

export function intentionOf(state: GameState, made: ApplyResult): Intention {
  const intention = state.records.intentions.find((g) => g.id === made.id);
  if (!intention) throw new Error(`no Intention was made: ${made.reason}`);
  return intention;
}

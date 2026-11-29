import { createInitialState } from "./state";
import { normalizeIntentions } from "./intentions";
import { normalizeHabitColor } from "./habits";
import { SAVE_VERSION } from "./constants";
import { D, fromSave, gte, isNum, lte, NumFault, toSave, type Num } from "./num";
import { ARCS, cellKind, openingBoard } from "./board";
import { poolFull, poolKey, wallAt } from "./map";
import { openMixer, openRecord } from "./conquest";
import { cellKey, isFacing, LIFETIME_RADIUS, ring, type Cell } from "./hex";
import { channelBaseOf, hasFacing, isEffect, isModuleCategory, isModuleType } from "./modules";
import { cableWith, isCableType, legCount, newCableRefusal, type CableRoom } from "./cables";
import { grantsOf } from "./levels";
import { emptyEncyclopedia, isEntryId, revealEntries } from "./encyclopedia";
import { computeBoardRates } from "./rates";
import { discloseConsole, emptyConsole, isMasterId, masterCap } from "./console";
import type { Arc, Board, BreatherState, Cable, ConsoleState, EncyclopediaState, EntryId, GameState, Habit, HabitClass, Placement, SessionAccounting, SessionRecord, SessionState, SessionSummary, SummaryWall, WallHp } from "./types";

// The save boundary. Save v16 (issue #18) writes the nested GameState
// (`records`, `game`) with every Decimal as num's save string, and reads it
// back exactly. The stale-tab guard (ADR-0032, shared-save.ts) and the
// explicit lost-money recovery (ADR-0082) stand: a v16 file whose Decimal
// figures are unreadable refuses an ordinary load and recovers by choice.
//
// A v15 save reads through `readV15`, the one-time v15 → v16 migration
// (issue #19): the real-life records come across, every habit awaits its
// class, and the game starts fresh apart from the Almanac's legacy line.
// SharedSave keeps the original v15 text under PRE_V16_ORIGINAL_SAVE_KEY.
// Saves older than v15 are refused (ADR-0017's pattern).

export interface SaveFile {
  app: "flowsynth";
  version: number;
  savedAt: number;
  // The GameState with every Decimal written as num's save string.
  state: unknown;
}

export interface LoadResult {
  state?: GameState;
  error?: string;
  // Lost money is not a rejected-version fresh start. Persistence must
  // leave the source in place until the explicit recovery choice (#494).
  recoveryRequired?: boolean;
  // The paths the refusal names: the recovery offer presents the same
  // list, so the explanation can never disagree with the detection.
  lost?: string[];
  // Present exactly when this load performed the player's chosen recovery.
  recovered?: RecoveryReport;
  // A save from a newer build: refused, and its bytes are never replaced.
  newerVersion?: boolean;
  // A save older than v15 (ADR-0017's pattern, issue #19): refused, kept
  // under the pre-v16 key, and the game starts fresh.
  olderVersion?: number;
}

// What the recovery could not read, stated as paths (ADR-0082). No figure
// is reconstructed: the recovered state carries the records alone.
export interface RecoveryReport {
  fromVersion: number;
  lost: string[];
}

// The serialization refusal (issue #486): JSON.stringify silently writes
// null for a nonfinite number. A save whose figures cannot land on disk
// refuses instead, naming the first figure that refused.
export class SaveRefusedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SaveRefusedError";
  }
}

function assertSerializable(value: unknown, path: string): void {
  if (typeof value === "number") {
    if (!Number.isFinite(value)) {
      throw new SaveRefusedError(`The save refuses to write "${path}" — its figure is not a finite number.`);
    }
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((item, index) => assertSerializable(item, `${path}[${index}]`));
    return;
  }
  if (isRecord(value)) {
    for (const [key, item] of Object.entries(value)) assertSerializable(item, `${path}.${key}`);
  }
}

// Decimals become their save strings; a NaN refuses the write.
function encode(value: unknown, path: string): unknown {
  if (isNum(value)) {
    try {
      return toSave(value);
    } catch (error) {
      if (!(error instanceof NumFault)) throw error;
      throw new SaveRefusedError(`The save refuses to write "${path}" — its figure is NaN.`);
    }
  }
  if (Array.isArray(value)) return value.map((item, index) => encode(item, `${path}[${index}]`));
  if (isRecord(value)) {
    const out: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value)) out[key] = encode(item, `${path}.${key}`);
    return out;
  }
  return value;
}

// `savedAt` is the caller's wall clock: the engine never reads one.
// The board's rates are derived from the layout (issue #26): the save
// holds the layout, never the rates, and the reader recomputes them.
export function serialize(state: GameState, savedAt: number): string {
  const { rates: _derived, ...game } = state.game;
  const saved = { records: state.records, game };
  const file: SaveFile = { app: "flowsynth", version: SAVE_VERSION, savedAt, state: encode(saved, "save.state") };
  assertSerializable(file, "save");
  return JSON.stringify(file, null, 2);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function finiteOr(value: unknown, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

// The v15 figures that survive the migration (ADR-0082): a running
// session's practice accounting and its provisional bucket nous. Every
// other v15 monetary figure stays behind with the retired game, so its loss
// costs the player nothing and never asks for the recovery. A pre-integrity
// build could write a nonfinite figure as null: a surviving figure that is
// present but unreadable is lost money, and loading refuses until the
// player chooses the recovery.
function lostV15Figures(session: Record<string, unknown>): string[] {
  // A session without its accounting lost its practice facts too: it
  // never loads as zeros.
  if (!isRecord(session.accounting)) return ["session.accounting"];
  const bucket = session.accounting.bucketNous;
  if (bucket === undefined || (typeof bucket === "number" && Number.isFinite(bucket))) return [];
  return ["session.accounting.bucketNous"];
}

export function deserialize(text: string): LoadResult {
  return readSave(text, false);
}

// The lost-money recovery's one door (ADR-0082): the same boundary read,
// with the explicit choice applied. The records load; the unreadable
// figures are named in the report, never invented.
export function recoverLostSave(text: string): LoadResult {
  return readSave(text, true);
}

const HABIT_CLASSES: readonly HabitClass[] = ["engineer", "producer", "mixer", "roadie"];

function readClass(value: unknown): HabitClass | null {
  return typeof value === "string" && (HABIT_CLASSES as readonly string[]).includes(value) ? (value as HabitClass) : null;
}

// A saved Decimal: v16 writes num's save string; v15 wrote a plain number. Anything else reads as the fallback.
function readNum(value: unknown, fallback: Num): Num {
  if (typeof value === "string") return fromSave(value);
  if (typeof value === "number" && Number.isFinite(value)) return D(value);
  return fallback;
}

// A v15 habit carries a retired `classId`: every v15 habit awaits its
// class (story 9). A v16 habit carries `habitClass`.
function readHabit(raw: Habit): Habit {
  return {
    id: raw.id,
    name: raw.name,
    seconds: finiteOr(raw.seconds, 0),
    archived: raw.archived === true,
    color: normalizeHabitColor(raw.color),
    habitClass: readClass(raw.habitClass),
  };
}

// A v15 session holds its provisional nous as `bucketNous`.
// An older save's held wall seconds are the pool's (issue #51): it banked
// provisional ν for the whole pool the same way.
function readAccounting(raw: Partial<SessionAccounting> & { bucketNous?: unknown }): SessionAccounting {
  const poolSeconds = finiteOr(raw.poolSeconds, 0);
  return {
    creditedSeconds: finiteOr(raw.creditedSeconds, 0),
    poolSeconds,
    pendingAwaySeconds: finiteOr(raw.pendingAwaySeconds, 0),
    events: Array.isArray(raw.events) ? raw.events : [],
    provisionalNous: readLostable(raw.provisionalNous ?? raw.bucketNous),
    wallSeconds: Math.max(0, finiteOr(raw.wallSeconds, poolSeconds)),
  };
}

function readSession(raw: Partial<SessionState>): SessionState {
  return {
    target: typeof raw.target === "number" && Number.isFinite(raw.target) ? raw.target : null,
    elapsed: finiteOr(raw.elapsed, 0),
    accounting: readAccounting(isRecord(raw.accounting) ? raw.accounting : {}),
    targetSignaled: raw.targetSignaled === true,
    startedAt: finiteOr(raw.startedAt, 0),
    goalSeconds: isRecord(raw.goalSeconds) ? raw.goalSeconds : {},
    nousMade: readLostable(raw.nousMade),
    walls: readTally(raw.walls).map(({ fought: _fought, ...tally }) => tally),
  };
}

// The session's and the summary's walls (issue #50), additive v16 fields
// that default to `[]`. An entry needs an authored wall's cell, its lost HP
// as a save string and a boolean `conquered` (and, in the summary,
// `fought`); otherwise, or for a second entry of one wall, it is dropped.
// Lost HP is a readout, not money, so dropping it raises no recovery.
function readTally(raw: unknown): SummaryWall[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const walls: SummaryWall[] = [];
  for (const item of raw) {
    if (!isRecord(item) || typeof item.lost !== "string" || !readableNum(item.lost) || typeof item.conquered !== "boolean") continue;
    const cell = readCell(item.cell);
    if (!cell || !wallAt(cell) || seen.has(cellKey(cell))) continue;
    seen.add(cellKey(cell));
    walls.push({ cell, lost: fromSave(item.lost), conquered: item.conquered, fought: item.fought === true && !item.conquered });
  }
  return walls;
}

function readSummary(raw: Partial<SessionSummary>): SessionSummary {
  return {
    sessionNumber: finiteOr(raw.sessionNumber, 0),
    seconds: finiteOr(raw.seconds, 0),
    nous: readLostable(raw.nous),
    habitClass: readClass(raw.habitClass),
    classSeconds: finiteOr(raw.classSeconds, 0),
    levelBefore: finiteOr(raw.levelBefore, 0),
    levelAfter: finiteOr(raw.levelAfter, 0),
    breather: positiveOr(raw.breather),
    plannedTarget: typeof raw.plannedTarget === "number" ? raw.plannedTarget : null,
    honestyEvents: Array.isArray(raw.honestyEvents) ? raw.honestyEvents : [],
    reflection: raw.reflection ?? null,
    seen: raw.seen === true,
    walls: readTally(raw.walls),
  };
}

// A saved length in seconds: a positive finite figure, or null.
function positiveOr(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : null;
}

// The Encyclopedia (issue #44): each set keeps only known entry ids, once
// each; seen keeps only revealed ones. Missing or unreadable, it is empty,
// and the load then adds what the state reveals.
function readEncyclopedia(raw: unknown): EncyclopediaState {
  const ids = (value: unknown): EntryId[] => (Array.isArray(value) ? [...new Set(value.filter(isEntryId))] : []);
  const revealed = isRecord(raw) ? ids(raw.revealed) : [];
  const seen = isRecord(raw) ? ids(raw.seen).filter((id) => revealed.includes(id)) : [];
  return { revealed, seen };
}

// The breather (issue #41): each part defaults to none when missing or
// unreadable. A running breather needs its length; a result its ν.
function readBreather(raw: unknown): BreatherState {
  const source = isRecord(raw) ? raw : {};
  const banked = isRecord(source.banked) ? positiveOr(source.banked.seconds) : null;
  const running = isRecord(source.running) ? source.running : null;
  const length = running ? positiveOr(running.seconds) : null;
  const result = isRecord(source.result) && readableNum(source.result.nous) ? source.result.nous : undefined;
  return {
    banked: banked === null ? null : { seconds: banked },
    running:
      running && length !== null
        ? { seconds: length, elapsed: Math.min(length, Math.max(0, finiteOr(running.elapsed, 0))), startedAt: finiteOr(running.startedAt, 0) }
        : null,
    result: result === undefined ? null : { nous: readNum(result, D(0)), walls: readTally(isRecord(source.result) ? source.result.walls : undefined) },
  };
}

function readRecord(raw: SessionRecord): SessionRecord {
  return {
    sessionNumber: raw.sessionNumber,
    startedAt: raw.startedAt,
    endedAt: raw.endedAt,
    habitId: raw.habitId ?? null,
    mode: raw.mode,
    plannedTarget: raw.plannedTarget ?? null,
    creditedSeconds: raw.creditedSeconds,
    honestyEvents: Array.isArray(raw.honestyEvents) ? raw.honestyEvents : [],
    reflection: raw.reflection ?? null,
    goalsAdvanced: Array.isArray(raw.goalsAdvanced) ? raw.goalsAdvanced : [],
  };
}

function readSave(text: string, recovery: boolean): LoadResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { error: "The save data is not valid JSON." };
  }
  if (!isRecord(parsed) || parsed.app !== "flowsynth" || typeof parsed.version !== "number") {
    return { error: "This file is not a FlowSynth save." };
  }
  if (parsed.version > SAVE_VERSION) {
    return {
      error: `Save version ${parsed.version} is newer than this build supports (${SAVE_VERSION}). The save is left untouched.`,
      newerVersion: true,
    };
  }
  if (parsed.version < LEGACY_VERSION) {
    return {
      error: `This save is from an older version of Flowsynth (v${parsed.version}) and can't be read here. It's kept as it was, and the game starts fresh.`,
      olderVersion: parsed.version,
    };
  }
  if (!isRecord(parsed.state)) return { error: "The save data is incomplete." };
  try {
    if (parsed.version === LEGACY_VERSION) return readV15(parsed.state, recovery);
    if (!isRecord(parsed.state.records) || !isRecord(parsed.state.game)) return { error: "The save data is incomplete." };
    return readNested(parsed.state.records, parsed.state.game, parsed.version, recovery);
  } catch (error) {
    if (!(error instanceof NumFault)) throw error;
    return { error: `The save data has an unreadable figure: ${error.detail}.` };
  }
}

// The one earlier version this build reads (issue #19 migrates it).
const LEGACY_VERSION = 15;

const MODES = ["upgrade", "flow", "paused", "breather"];

function readClassCredit(raw: unknown): Record<HabitClass, number> {
  const source = isRecord(raw) ? raw : {};
  return {
    engineer: finiteOr(source.engineer, 0),
    producer: finiteOr(source.producer, 0),
    mixer: finiteOr(source.mixer, 0),
    roadie: finiteOr(source.roadie, 0),
  };
}

// A saved Decimal the v16 shape can read: num's save string or a finite
// number. Absent reads as the fallback; anything else is lost.
function readableNum(value: unknown): boolean {
  if (value === undefined) return true;
  if (typeof value === "number") return Number.isFinite(value);
  if (typeof value !== "string") return false;
  try {
    fromSave(value);
    return true;
  } catch (error) {
    if (error instanceof NumFault) return false;
    throw error;
  }
}

// The v16 lost-money walk (ADR-0082): the game's Decimal figures, read raw
// before any default can hide a loss. Detection and repair are one walk:
// a lost figure reads as zero under recovery, and the report names exactly
// these paths.
function lostNestedFigures(game: Record<string, unknown>): string[] {
  const lost: string[] = [];
  if (!readableNum(game.nous)) lost.push("game.nous");
  if ((game.mode === "flow" || game.mode === "paused") && isRecord(game.session)) {
    // A session without its accounting lost its practice facts too.
    if (!isRecord(game.session.accounting)) lost.push("game.session.accounting");
    else if (!readableNum(game.session.accounting.provisionalNous)) lost.push("game.session.accounting.provisionalNous");
  }
  return lost;
}

// A figure that is never negative: absent, unreadable, non-finite or
// negative, it reads as the fallback. The era's nous (issue #61) falls back
// to the loaded balance: a save from before chunk 06 has none, and nothing
// was spendable then, so its balance is the era's nous. The banked Arete
// (issue #62) falls back to 0: a save from before the first prestige has
// none.
function readNonNegativeNum(value: unknown, fallback: Num): Num {
  if (value === undefined || !readableNum(value)) return fallback;
  const read = readNum(value, fallback);
  return Number.isFinite(read.mag) && gte(read, 0) ? read : fallback;
}

// The prestige count (issue #62): a non-negative whole number, else 0.
function readPrestiges(value: unknown): number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : 0;
}

// Under recovery a lost figure starts at zero; otherwise it was refused
// before this read.
function readLostable(value: unknown): Num {
  return readableNum(value) ? readNum(value, D(0)) : D(0);
}

// The nested GameState: save v16's shape.
function readNested(records: Record<string, unknown>, game: Record<string, unknown>, version: number, recovery: boolean): LoadResult {
  if (typeof game.mode !== "string" || !MODES.includes(game.mode)) {
    return { error: "The save data has an unknown session mode." };
  }
  for (const field of ["notes", "habits", "practiceLog", "sessionRecords", "intentions"]) {
    if (!Array.isArray(records[field])) return { error: "The save data is incomplete." };
  }
  const lost = lostNestedFigures(game);
  if (recovery && lost.includes("game.session.accounting")) {
    return { error: "The session's practice accounting is incomplete; recovery cannot reconstruct it. The original save is unchanged." };
  }
  if (lost.length && !recovery) return needsRecovery(lost);
  const fresh = createInitialState();
  const flowing = (game.mode === "flow" || game.mode === "paused") && isRecord(game.session);
  const breather = readBreather(game.breather);
  // A breather mode needs its running breather; without one the game
  // lands between sessions.
  const mode = flowing ? (game.mode as GameState["game"]["mode"]) : game.mode === "breather" && breather.running ? "breather" : "upgrade";
  if (mode !== "breather") breather.running = null;
  const intentions = records.intentions as GameState["records"]["intentions"];
  normalizeIntentions(intentions);
  const board = readBoard(game.board, readPrestiges(game.prestiges));
  const classCredit = readClassCredit(records.classCredit);
  const openClasses = Array.isArray(game.openClasses)
    ? game.openClasses.map(readClass).filter((c): c is HabitClass => c !== null)
    : fresh.game.openClasses;
  // A board with the marked Schist conquered has Mixer open (issue #68):
  // conquest's own rule, so a conquest from before Mixer existed counts.
  openMixer({ board, openClasses });
  // The allowance and arrived types are derived from class credit (issue
  // #38): a saved `allowance`, `arrived`, `cableAllowance` or
  // `arrivedCables` is ignored. They read the board being loaded, never the
  // opening one: a Corundum open brings the burst (issue #102).
  const { cableAllowance, syncAllowance, arrivedCables, arrived } = grantsOf({ records: { ...fresh.records, classCredit }, game: { ...fresh.game, openClasses, board } });
  // An Effect whose type hasn't arrived (Mixer isn't open) returns to
  // unplaced, as a live placement would refuse it (issue #68).
  board.placements = board.placements.filter((p) => !isEffect(p.module) || arrived.includes(p.module));
  board.cables = readCables(isRecord(game.board) ? game.board.cables : undefined, { board, cableAllowance, syncAllowance, arrivedCables });
  const console = readConsole(game.console);
  const nous = readLostable(game.nous);
  const state: GameState = {
    records: {
      habits: (records.habits as Habit[]).map(readHabit),
      activeHabitId: typeof records.activeHabitId === "string" ? records.activeHabitId : null,
      practiceLog: records.practiceLog as GameState["records"]["practiceLog"],
      sessionRecords: (records.sessionRecords as SessionRecord[]).map(readRecord),
      notes: records.notes as GameState["records"]["notes"],
      intentions,
      classCredit,
      sessionIndex: finiteOr(records.sessionIndex, fresh.records.sessionIndex),
      sessionsCompleted: finiteOr(records.sessionsCompleted, fresh.records.sessionsCompleted),
      nextId: finiteOr(records.nextId, fresh.records.nextId),
    },
    game: {
      nous,
      eraNous: readNonNegativeNum(game.eraNous, nous),
      arete: readNonNegativeNum(game.arete, D(0)),
      prestiges: readPrestiges(game.prestiges),
      mode,
      session: flowing ? readSession(game.session as Partial<SessionState>) : null,
      summary: isRecord(game.summary) ? readSummary(game.summary as Partial<SessionSummary>) : null,
      breather,
      encyclopedia: readEncyclopedia(game.encyclopedia),
      openClasses,
      legacyLine: typeof game.legacyLine === "string" ? game.legacyLine : null,
      board,
      console,
      // Recomputed once from the layout; a saved rate is never read.
      rates: computeBoardRates(board, classCredit.producer, console),
    },
  };
  revealEntries(state);
  discloseConsole(state);
  const recovered = recovery && lost.length > 0 ? { fromVersion: version, lost } : undefined;
  return { state, ...(recovered && { recovered }) };
}

// The console (issue #58): additive v16 fields. A level is kept only when
// it is a non-negative integer for a type with a channel fader; anything
// else is dropped and reads 0. The disclosure flag is kept only when it is
// `true`; the reader then recomputes it from the loaded state.
function readConsole(raw: unknown): ConsoleState {
  const console = emptyConsole();
  if (!isRecord(raw)) return console;
  for (const [type, level] of levelEntries(raw.channels)) {
    if (isModuleType(type) && channelBaseOf(type) !== null) console.channels[type] = level;
  }
  // The bus levels and their own flag (issue #60), read the same way.
  for (const [category, level] of levelEntries(raw.buses)) {
    if (isModuleCategory(category)) console.buses[category] = level;
  }
  // The master levels (issue #63): an unknown id is dropped, and a level
  // past its fader's cap reads as the cap.
  for (const [id, level] of levelEntries(raw.master)) {
    if (!isMasterId(id)) continue;
    const cap = masterCap(id);
    console.master[id] = cap === null ? level : Math.min(level, cap);
  }
  if (isRecord(raw.shown) && raw.shown.console === true) console.shown.console = true;
  if (isRecord(raw.shown) && raw.shown.buses === true) console.shown.buses = true;
  // The Auto toggle (issue #76): on only when saved `true`; absent, it
  // reads off.
  if (raw.autoBuy === true) console.autoBuy = true;
  return console;
}

// A saved level map's positive integer entries; anything else reads 0.
function levelEntries(raw: unknown): [string, number][] {
  if (!isRecord(raw) || Array.isArray(raw)) return [];
  return Object.entries(raw).filter((entry): entry is [string, number] => {
    const level = entry[1];
    return typeof level === "number" && Number.isInteger(level) && level > 0;
  });
}

function readCell(value: unknown): Cell | null {
  if (!isRecord(value) || !Number.isInteger(value.q) || !Number.isInteger(value.r)) return null;
  const cell = { q: value.q as number, r: value.r as number };
  return ring(cell) <= LIFETIME_RADIUS ? cell : null;
}

// The board (issue #24) is an additive v16 field: a save written before it
// has none and loads the opening board. Cells the lifetime board can't hold
// are dropped; a board with no readable cell is the opening board, never an
// invented one.
//
// The arc reads Demo when the save holds a prestige and says Sketch
// (spec chunk 07, issue #67): a chunk-06 save's ended eras count. This is
// the one place the prestige count, not `demoBegun` (era.ts), decides
// Demo: a save from before arcs carries no arc to read, and the first
// prestige is what begins Demo. Record follows from Demo and an open
// Obsidian (issue #92).
function readBoard(raw: unknown, prestiges: number): Board {
  const opening = openingBoard();
  if (prestiges >= 1) opening.arc = "demo";
  if (!isRecord(raw) || !Array.isArray(raw.open)) return opening;
  const seen = new Set<string>();
  const open: Cell[] = [];
  for (const item of raw.open) {
    const cell = readCell(item);
    if (cell === null || seen.has(cellKey(cell))) continue;
    seen.add(cellKey(cell));
    open.push(cell);
  }
  if (open.length === 0) return opening;
  const saved = typeof raw.arc === "string" && (ARCS as readonly string[]).includes(raw.arc) ? (raw.arc as Arc) : opening.arc;
  // Record is derived, never read (review of #90): a saved Record reads
  // as Demo, and Record comes back only through an open Obsidian.
  const arc: Arc = saved === "sketch" ? opening.arc : saved === "record" ? "demo" : saved;
  const board: Board = { open, arc, placements: readPlacements(raw.placements, seen), cables: [], walls: [] };
  // An Obsidian open means Record (issue #92), conquest's own rule, read
  // before the walls so a ring-4 wall's HP is inside the arc.
  openRecord(board);
  board.walls = readWalls(raw.walls, board);
  return board;
}

// Wall HP (issue #49), an additive v16 field: missing, every wall is at
// full HP. An entry is dropped, leaving its wall full, when its cell isn't
// a wall inside the arc (a conquered cell is open), when its HP isn't a
// finite figure, or when it is ≤ 0 or ≥ the kind's full HP (a twinned
// pool's, issue #85). A second entry for one wall (or pool) is dropped too.
function readWalls(raw: unknown, board: Board): WallHp[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const walls: WallHp[] = [];
  for (const item of raw) {
    if (!isRecord(item) || typeof item.hp !== "string" || !readableNum(item.hp)) continue;
    const read = readCell(item.cell);
    // A twinned wall's entry is its pool's (issue #85): held under the
    // pool's key, and below the pool's full.
    const cell = read && wallAt(read) ? poolKey(read) : null;
    if (!cell || cellKind(board, cell) !== "wall" || seen.has(cellKey(cell))) continue;
    const hp = fromSave(item.hp);
    if (!Number.isFinite(hp.toNumber()) || lte(hp, 0) || gte(hp, poolFull(cell))) continue;
    seen.add(cellKey(cell));
    walls.push({ cell, hp });
  }
  return walls;
}

// Placements (issue #25): a placement whose type is unknown, or whose cell
// isn't an owned open cell (or already holds a module), returns to
// unplaced rather than failing the load. Allowance is a count, so nothing
// is lost. A module with a facing (issue #31) reads it, NE when it is
// missing or invalid; a module without one never carries one.
function readPlacements(raw: unknown, owned: Set<string>): Placement[] {
  if (!Array.isArray(raw)) return [];
  const taken = new Set<string>();
  const placements: Placement[] = [];
  for (const item of raw) {
    if (!isRecord(item) || !isModuleType(item.module)) continue;
    const cell = readCell(item.cell);
    if (cell === null || !owned.has(cellKey(cell)) || taken.has(cellKey(cell))) continue;
    taken.add(cellKey(cell));
    const facing = isFacing(item.facing) ? item.facing : 0;
    placements.push({ cell, module: item.module, ...(hasFacing(item.module) && { facing }) });
  }
  return placements;
}

// Cables (issue #33), read in saved order onto the placed board: a cable
// whose type is unknown, whose source isn't a placed modulator or already
// carries an earlier cable, whose target is dark or its own source, that is
// longer than 3, crosses a cable read before it, or is over the allowance,
// is unplugged back to the allowance rather than failing the load: the
// rules a new cable is patched by. A wall in the current arc is a target
// like an open cell (issue #34). A Mult whose second leg is missing or
// fails a rule is dropped the same way (issue #71). Returns the cables kept; `game` is read,
// never changed.
function readCables(raw: unknown, game: CableRoom): Cable[] {
  if (!Array.isArray(raw)) return [];
  const cables: Cable[] = [];
  const reading = { ...game, board: { ...game.board, cables } };
  for (const item of raw) {
    if (!isRecord(item) || !isCableType(item.type)) continue;
    const source = readCell(item.source);
    // Its legs, as many as the type runs (a Mult's `second`, issue #71);
    // a missing or malformed one drops it.
    const legs = (legCount(item.type) === 2 ? [item.target, item.second] : [item.target]).map(readCell);
    if (source === null || legs.some((leg) => leg === null)) continue;
    const cable = cableWith(item.type, source, legs as Cell[])!;
    if (newCableRefusal(reading, cable) === null) cables.push(cable);
  }
  return cables;
}

function needsRecovery(lost: string[]): LoadResult {
  return {
    error: `This save needs explicit recovery: unreadable monetary state (${lost.join(", ")}). The original save is unchanged; loading repairs nothing — recovery is its own explained choice.`,
    recoveryRequired: true,
    lost,
  };
}

// The one-time v15 → v16 migration (issue #19): the retired build's save.
// The real-life records come across; every habit awaits its class; the
// game starts fresh apart from a running session's trust ledger and its
// provisional nous. The collection becomes the Almanac's legacy line.
function readV15(raw: Record<string, unknown>, recovery: boolean): LoadResult {
  if (typeof raw.mode !== "string" || !["upgrade", "flow", "paused", "breather"].includes(raw.mode)) {
    return { error: "The save data has an unknown session mode." };
  }
  for (const field of ["notes", "habits", "practiceLog", "sessionRecords", "goals"]) {
    if (!Array.isArray(raw[field])) return { error: "The save data is incomplete." };
  }
  // A legacy breather has nothing to resume in this build: it lands
  // between sessions, where a finished breather sits.
  const flowing = (raw.mode === "flow" || raw.mode === "paused") && isRecord(raw.session);
  const lost = flowing ? lostV15Figures(raw.session as Record<string, unknown>) : [];
  // A missing accounting object also lost practice-time facts; recovery
  // must not invent the minutes needed to rebuild it.
  if (recovery && lost.includes("session.accounting")) {
    return { error: "The session's practice accounting is incomplete; recovery cannot reconstruct it. The original save is unchanged." };
  }
  if (lost.length && !recovery) return needsRecovery(lost);
  const fresh = createInitialState();
  const intentions = raw.goals as GameState["records"]["intentions"];
  normalizeIntentions(intentions);
  const state: GameState = {
    records: {
      habits: (raw.habits as Habit[]).map((habit) => readHabit({ ...habit, habitClass: null })),
      activeHabitId: typeof raw.activeHabitId === "string" ? raw.activeHabitId : null,
      practiceLog: raw.practiceLog as GameState["records"]["practiceLog"],
      sessionRecords: (raw.sessionRecords as SessionRecord[]).map(readRecord),
      notes: raw.notes as GameState["records"]["notes"],
      intentions,
      classCredit: fresh.records.classCredit,
      sessionIndex: finiteOr(raw.sessionIndex, fresh.records.sessionIndex),
      sessionsCompleted: finiteOr(raw.sessionsCompleted, fresh.records.sessionsCompleted),
      nextId: finiteOr(raw.nextId, fresh.records.nextId),
    },
    game: {
      ...fresh.game,
      // The migration starts from the opening board, and its rates.
      rates: computeBoardRates(fresh.game.board, fresh.records.classCredit.producer, fresh.game.console),
      legacyLine: legacyLineOf(raw.modules),
      mode: flowing ? (raw.mode as GameState["game"]["mode"]) : "upgrade",
      session: flowing ? readSession(raw.session as Partial<SessionState>) : null,
      // Only a summary the player has yet to see carries its practice
      // facts across; a dismissed one is the retired game's leftover. The
      // retired game's breather allowance banks nothing here.
      summary: isRecord(raw.summary) && raw.summary.seen !== true ? { ...readSummary(raw.summary as Partial<SessionSummary>), breather: null } : null,
    },
  };
  // The retired game's Encyclopedia is not carried; the migrated state
  // reveals its own entries.
  state.game.encyclopedia = emptyEncyclopedia();
  revealEntries(state);
  const recovered = recovery && lost.length > 0 ? { fromVersion: LEGACY_VERSION, lost } : undefined;
  return { state, ...(recovered && { recovered }) };
}

// The Almanac's one line from the retired game (issue #19): the v15
// collection's size, placed and unplaced alike. A retired Mutator Forge is
// not a collection module (the v15 build itself dropped it at load).
function legacyLineOf(modules: unknown): string | null {
  if (!Array.isArray(modules)) return null;
  const n = modules.filter((module) => !(isRecord(module) && module.type === "mutatorForge")).length;
  return `Legacy era · ${n} ${n === 1 ? "module" : "modules"} · archived`;
}

export const STORAGE_KEY = "flowsynth.save.v1";

// The original save's slot (issue #486): the exact stored or imported
// bytes, retained before anything can replace them.
export const ORIGINAL_SAVE_KEY = "flowsynth.save.original.v1";
// An earlier lineage's original, archived when a recovery or import
// displaces it. The key keeps its historical spelling so existing backups
// stay where they are.
export const ARCHIVED_ORIGINAL_SAVE_KEY = "flowsynth.save.original.pre-v13";
// The one-time v15 → v16 migration's original (issue #19): the exact text
// of a save older than v16 — a migrated v15 save, or a refused older one —
// kept before the first v16 write can replace it. The retired build's
// pre-v13/v14/v15 keys set the spelling.
export const PRE_V16_ORIGINAL_SAVE_KEY = "flowsynth.save.original.pre-v16";

// Whether these bytes are a Flowsynth save older than v16: the text the
// pre-v16 key keeps.
export function isPreV16Save(text: string): boolean {
  try {
    const parsed: unknown = JSON.parse(text);
    return isRecord(parsed) && parsed.app === "flowsynth" && typeof parsed.version === "number" && parsed.version < SAVE_VERSION;
  } catch {
    return false;
  }
}

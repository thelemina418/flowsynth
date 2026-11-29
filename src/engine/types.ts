import type { Num } from "./num";
import type { Cell, Facing } from "./hex";

// The single serialisable GameState (spec chunk 01, issue #17). It has two
// parts: the real-life records, which nothing in the game ever resets, and
// the game state, which later chunks grow (board, walls, console,
// prestige). `apply` is the only way it changes and `advance` the only way
// time passes (engine/apply.ts, engine/advance.ts).

// The per-reconciliation honesty outcome (focus-tool spec §2).
export type HonestyOutcome = "missed" | "planned" | "full";

// One settled reconciliation's factual line (spec §9).
export interface HonestyEvent {
  awaySeconds: number;
  outcome: HonestyOutcome;
}

// Trust accounting for the running session (focus-tool spec §1–3,
// ADR-0019). Presence is always trusted; away time is trusted up to a
// planned target, and provisional past it (all provisional on open-ended,
// beyond the floor). The pool holds provisional minutes until the honesty
// report settles them. creditedSeconds is the seam every focus-side
// consumer keys off.
export interface SessionAccounting {
  creditedSeconds: number;
  poolSeconds: number;
  // Away time accumulated by the current contiguous absence, classified in
  // one pass when presence returns.
  pendingAwaySeconds: number;
  events: HonestyEvent[];
  // The provisional nous (story 27): what the board made during provisional
  // time, held aside until the honesty report settles it. Didn't-practice
  // drops it; either other answer banks it into nous.
  provisionalNous: Num;
  // The provisional wall seconds (issue #51): provisional time moves no
  // wall, so its seconds are held here beside the provisional ν. A
  // non-missed answer runs them through the wall step; `missed` drops them.
  wallSeconds: number;
}

export interface SessionState {
  target: number | null;
  elapsed: number;
  accounting: SessionAccounting;
  // Set at the first wake-up past the target (spec §4); persisted so a
  // reload never re-delivers the signals.
  targetSignaled: boolean;
  // Wall-clock epoch ms from the start gesture (§9).
  startedAt: number;
  // goalId → credited seconds accrued while the session ran (§9).
  goalSeconds: Record<string, number>;
  // The ν the session made (issue #40): banked from trusted flow time,
  // plus provisional ν once a non-missed honesty answer settles it.
  nousMade: Num;
  // The walls the session fought (issue #50): each wall's net HP lost
  // since it was first fought, and whether it fell. The conquered ones are
  // in conquest order.
  walls: WallTally[];
}

// One wall the session fought (issue #50). `lost` is net: a wall that
// healed after the fight stopped lost less.
export interface WallTally {
  cell: Cell;
  lost: Num;
  conquered: boolean;
}

// The summary's entry: `fought` marks the wall still being fought when
// the session ended, standing.
export interface SummaryWall extends WallTally {
  fought: boolean;
}

// The summary's reflection (spec §8).
export interface SessionReflection {
  text: string;
  slider: number;
}

// The session's closing summary (§5.7; spec chunk 04, issue #40).
export interface SessionSummary {
  sessionNumber: number;
  seconds: number;
  // The session's ν, its habit's class (null while awaiting one), the
  // credited seconds that went to the class, and the class level before
  // and after the session.
  nous: Num;
  habitClass: HabitClass | null;
  classSeconds: number;
  levelBefore: number;
  levelAfter: number;
  // The breather this session banked, in seconds, or null (issue #41).
  breather: number | null;
  plannedTarget: number | null;
  honestyEvents: HonestyEvent[];
  reflection: SessionReflection | null;
  seen: boolean;
  // The walls the session fought (issue #50), from its tally.
  walls: SummaryWall[];
}

export type SessionMode = "planned" | "open-ended";

// The goals-advanced snapshot (§9), captured at close. Saved fields keep
// their pre-Intention names (goalId, goal, goalsAdvanced, the session's
// goalSeconds): a v15 save writes them, and v16 reads them as written.
export interface IntentionAdvanceSnapshot {
  goal?: Intention;
  goalId: string;
  seconds: number;
}

// The session record (§9): written once at close, append-only, never pruned.
export interface SessionRecord {
  sessionNumber: number;
  startedAt: number;
  endedAt: number;
  habitId: string | null;
  mode: SessionMode;
  plannedTarget: number | null;
  creditedSeconds: number;
  honestyEvents: HonestyEvent[];
  reflection: SessionReflection | null;
  goalsAdvanced: IntentionAdvanceSnapshot[];
}

export interface NoteEntry {
  id: string;
  sessionId: number;
  atElapsed: number;
  text: string;
  // The habit-keyed tag (§9): the session's selected habit at capture.
  habitId: string | null;
  at: number;
}

export type HabitColor = "vermillion" | "amber" | "green" | "cyan" | "indigo" | "violet";

// The four habit classes (GLOSSARY). Each grants allowance of its craft.
export type HabitClass = "engineer" | "producer" | "mixer" | "roadie";

export interface Habit {
  id: string;
  name: string;
  seconds: number;
  archived: boolean;
  color: HabitColor;
  // The attuned class, or null while the habit awaits its class (a
  // migrated habit, or one created before its class was chosen).
  habitClass: HabitClass | null;
}

export interface PracticeEntry {
  id: string;
  habitId: string;
  seconds: number;
  source: "live" | "manual";
  at: number;
}

export interface IntentionCondition {
  kind: "habit-minutes";
  habitId: string | null;
  minutes: number;
}

export type IntentionSchedule = { kind: "once" } | { kind: "daily" } | { kind: "weekly" };

export interface Intention {
  // Retired intentions retain their facts for session history but never run.
  retired?: true;
  // A carried-over row awaiting the player's retain-one choice (issue #445).
  pendingChoice?: true;
  id: string;
  condition: IntentionCondition;
  schedule: IntentionSchedule;
  occurrenceKey: string;
  progressSeconds: number;
  completed: boolean;
  completedCount: number;
  createdAt: number;
}

export type Mode = "upgrade" | "flow" | "paused" | "breather";

// The way `advance` passes time. 'upgrade' freezes everything; 'breather'
// runs a taken breather to its deadline (issue #41).
export type AdvanceMode = "flow" | "breather" | "upgrade";

// The console's fixed-function instruments (ADR-0012).
export type FocusApp = "habit" | "time" | "notes";

// The breather (spec chunk 04, issue #41; ADR-0095): at most one banked,
// at most one running, and the last completed one's payout until the
// player dismisses it. Lengths and elapsed time are in seconds.
export interface BreatherState {
  banked: { seconds: number } | null;
  running: { seconds: number; elapsed: number; startedAt: number } | null;
  // The breather's ν and the walls it fought (issue #51).
  result: { nous: Num; walls: SummaryWall[] } | null;
}

// The Encyclopedia's entries (spec chunk 04, issue #44).
// A module type's own entry is keyed by its type (issue #96 widened this
// from oscillators to every type).
export type EntryId = "resonance" | ModuleType | "charge" | "cables" | "walls" | "pressure" | "arms" | "effects" | "classes" | "breather" | "prestige";

// Revealed and seen entries: unions that only grow (engine/encyclopedia.ts).
export interface EncyclopediaState {
  revealed: EntryId[];
  seen: EntryId[];
}

// The real-life records: nothing in the game ever resets them.
export interface Records {
  habits: Habit[];
  // The habit a session credits, locked for the session (ADR-0001).
  activeHabitId: string | null;
  practiceLog: PracticeEntry[];
  sessionRecords: SessionRecord[];
  notes: NoteEntry[];
  // The player's Intentions (the old goals) and their schedules.
  intentions: Intention[];
  // Class credit: credited flow seconds per class. Live credited time only;
  // manual log entries never add to it. Levels are chunk 04's.
  classCredit: Record<HabitClass, number>;
  // Session accounting: the session counter and the completed count.
  sessionIndex: number;
  sessionsCompleted: number;
  nextId: number;
}

// The macro stages (GLOSSARY: Arc). Each sets the board's reach.
export type Arc = "sketch" | "demo" | "record" | "master" | "encore";

// The module categories (GLOSSARY: Category). Oscillators and Modulators
// exist from chunk 03, Arms from chunk 05 (issue #53), Effects from chunk
// 07 (issue #68).
export type ModuleCategory = "oscillator" | "modulator" | "arm" | "effect";

// The oscillator types (mechanics-sketch.md). Square, Saw and Release are
// declared now; chunk 04 makes them arrive. Formant and Noise, the
// cross-category types, arrive alongside Engineer levels (issue #75).
export type OscillatorType = "sine" | "triangle" | "square" | "saw" | "release" | "formant" | "noise" | "drone" | "pad" | "supersaw" | "unison";

// The modulator types (mechanics-sketch.md, Modulators). The Flywheel
// arrives at the start (spec chunk 03, issue #31); the Pulsewell is
// declared as data (issue #32) and chunk 04 makes it arrive.
export type ModulatorType = "flywheel" | "pulsewell" | "sequencer" | "clock";

// The Arm types (mechanics-sketch.md, Arms): Roadie's Blade (issue #53)
// and Guard Plate (issue #54), the Striker and the Pulse (issue #73), the
// Maul (issue #74).
export type ArmType = "blade" | "guardPlate" | "striker" | "pulse" | "maul" | "lance" | "ram";

// The Effect types (mechanics-sketch.md, Effects): Mixer's Reverb (issue
// #68), Delay (issue #69) and Filter (issue #70).
export type EffectType = "reverb" | "delay" | "filter" | "chorus" | "looper";

// Every module type.
export type ModuleType = OscillatorType | ModulatorType | ArmType | EffectType;

// One module on one owned open cell (issue #25). A module whose type has a
// facing (issue #31) carries it: an index into hex.ts's DIRECTIONS; a type
// without one never does.
export interface Placement {
  cell: Cell;
  module: ModuleType;
  facing?: Facing;
}

// The board (spec chunk 02): the owned open cells, the current arc and the
// placements. Cell kinds are derived (engine/board.ts). An open cell holds
// at most one module; an unplaced module is simply absent.
export interface Board {
  open: Cell[];
  arc: Arc;
  placements: Placement[];
  // The placed cables (issue #33), in placement order. A cable occupies no
  // cell.
  cables: Cable[];
  // Every wall below its full HP (issue #49). A wall missing from the list
  // is at full HP; a conquered wall is in `open` and never here.
  walls: WallHp[];
}

// One wall's HP below full (issue #49): above 0 and below its kind's full HP.
export interface WallHp {
  cell: Cell;
  hp: Num;
}

// The cable types (GLOSSARY: Cable). Patch arrives at the start, Mult
// alongside Producer Lv 6 (issue #71), Inverter alongside Lv 7 (issue
// #72), Sync alongside Lv 8 (chunk 08, issue #93).
export type CableType = "patch" | "mult" | "inverter" | "sync";

// Which allowance a cable draws from: the cable allowance, or the Syncs'
// own (issue #93).
export type CablePool = "cable" | "sync";

// One cable (issue #33): from the jack of the modulator on `source` to its
// legs' cells, each within length 3 and crossing no other cable. A Patch
// carries the source's whole output to `target` in place of its reach; a
// Mult (issue #71) splits it between `target` (leg 0) and `second` (leg 1);
// an Inverter (issue #72) turns it against the wall on `target` as damage.
// A Sync (issue #93) runs from an oscillator to another and carries
// nothing: the far one stands in as the source's neighbour.
export type Cable =
  | { type: "patch" | "inverter" | "sync"; source: Cell; target: Cell }
  | { type: "mult"; source: Cell; target: Cell; second: Cell };

// One satisfied instance of an oscillator's pattern (issue #26): a distinct
// set of partner cells, each with the module it holds.
export interface ResonanceInstance {
  partners: ResonancePartner[];
}

// A partner of a resonance instance: the cell and the module the pattern's
// rule saw there. A stand-in (issue #91) says so: `via` is the oscillator
// whose Sync the path left through (chunk 08, #93), so the outline can
// follow that cord; `holds` is what the cell really holds when it counts
// as `module` (a Chorus, #98). Both are absent for a plain neighbour.
export interface ResonancePartner extends Placement {
  via?: Cell;
  holds?: ModuleType;
}

// One placed oscillator's rate (mechanics-sketch.md, Rates):
// rate = base × resonance × charge × faders × (1 − pressure). Faders are
// the type's channel multiplier (issue #58) × the Oscillators bus (#60) ×
// a shielding Guard Plate's channel (#59) × Drive (#63); pressure is the
// bordering walls' sum, capped at 60% (issue #52).
// One lift another module's channel offers a cell (GLOSSARY: Lift).
export interface Lift {
  from: ModuleType;
  by: Num;
}

export interface OscillatorRate {
  cell: Cell;
  module: OscillatorType;
  base: Num;
  // The pattern's R (0 for a type with no pattern).
  strength: Num;
  instances: ResonanceInstance[];
  // The resonance factor in flow, and in a breather (issue #94): a
  // breather-only pattern gives ×1 in flow, so its instances count only
  // in `breatherResonance`.
  resonance: Num;
  breatherResonance: Num;
  // charge/s received: the sum of every modulator's delivery to this cell.
  chargeReceived: Num;
  // The charge factor, 1 + ln(1 + chargeReceived) (issue #32).
  charge: Num;
  // Its own channel × its category's bus × Drive.
  faders: Num;
  // Its strongest lift (GLOSSARY: Lift; the stacking cap), 1 with none:
  // a Reverb's field, a shielding Guard Plate's channel or a relieving
  // Filter's, never a product. `liftFrom` names the module type that
  // gives it, and `liftsOffered` counts every lift offered, the winner's
  // included.
  lift: Num;
  liftFrom: ModuleType | null;
  liftsOffered: number;
  pressure: Num;
  rate: Num;
  // The same product with the breather base (issue #41): Release's 6 in
  // place of its flow base of 0, every other type its flow base.
  breatherRate: Num;
}

// What a reach cell holds when a modulator's charge arrives (issue #32): a
// module, an empty open cell, a wall or a dark cell. In chunk 03 only an
// oscillator takes anything from it.
export type ReachHolds = ModuleType | "empty" | "wall" | "dark";

export interface ChargeDelivery {
  cell: Cell;
  holds: ReachHolds;
  // Set on a cable leg into a wall that takes nothing from it: one with
  // `No damage from beside it`, from a jack bordering it (issue #83).
  dealsNothing?: true;
}

// One placed modulator's charge (issue #32): its output, charge/s to each
// target, and the cells its reach delivers to, in reach order. `facing` is
// null for a facing-free type.
export interface ModulatorRate {
  cell: Cell;
  module: ModulatorType;
  facing: Facing | null;
  output: Num;
  deliveries: ChargeDelivery[];
}

// One wall taking damage (issues #34, #53): the damage from Patches and
// Blades, its regen from the authored map (halved while a Maul deals it
// damage, issue #74) and net = damage − regen; its
// full HP; the pressure it exerts on each module bordering it (doubled for
// `Pressure ×2`, issue #52); and how many bordering oscillators that
// pressure reduces, so not one a Guard Plate shields (spec chunk 05).
export interface WallRate {
  cell: Cell;
  damage: Num;
  regen: Num;
  net: Num;
  full: Num;
  pressure: number;
  pressed: number;
  // Whether a Filter faces it (issue #70): it then presses on no module,
  // so `pressed` reads 0, while `pressure` stays what it would exert.
  filtered: boolean;
  // A wall that takes damage only in a breather (`Only in breathers`,
  // issue #99): `damage` reads 0 and `net` −regen, as in flow, and this is
  // what it takes per second before a breather's 2×. Absent on every other
  // wall.
  breatherDamage?: Num;
  // Its regen in a breather, where it takes damage, so a dealing Maul's
  // halving or Ram's stop holds (`regen` is flow's, whole). Present
  // exactly when `breatherDamage` is.
  breatherRegen?: Num;
  // A `One source counts` wall (issue #100): how many sources deal it,
  // of which only the largest counts in `damage`. Absent on every other
  // wall.
  sources?: number;
}

// One wall a striking Arm deals damage to, and how much.
export interface WallStrike {
  cell: Cell;
  damage: Num;
}

// One placed Arm, by the role its type's capabilities give it
// (modules.ts): a striking Arm (the Blade, issue #53; the Striker and the
// Pulse, issue #73) or a guarding one (the Guard Plate, issue #54). A
// striking Arm carries its facing (null for the facing-free Pulse), the
// charge/s it takes (what it receives, plus a Striker's bordering
// modulators' output), the walls it strikes with the damage to each, in
// direction order (none away from a wall), and their sum.
export interface StrikeRate {
  cell: Cell;
  role: "strike";
  module: ArmType;
  facing: Facing | null;
  chargeReceived: Num;
  struck: WallStrike[];
  damage: Num;
  // Whether it halves the regen of the wall it strikes (the Maul, issue
  // #74): only while it deals damage.
  halves: boolean;
  // Whether it strikes a wall other than the one it faces (issue #101):
  // from Record on, a faced Arm with nothing to fight strikes the weakest
  // wall beside it. `facing` stays the facing the player set.
  retargeted: boolean;
  // The direction it aims (issue #101): its facing, or where it
  // retargeted. Null for an Arm that strikes every bordering wall.
  aimed: Facing | null;
  // Whether it stops the regen of the wall it strikes (the Ram, issue
  // #102): only while it deals damage. A stop beats a halving.
  stops: boolean;
}

// A guarding Arm carries whether it's active (it borders at least one
// wall) and how many modules it shields: the oscillators beside it that a
// wall would otherwise press on, 0 while it's inactive. Charge delivered
// to it is wasted, so it carries none.
export interface GuardRate {
  cell: Cell;
  role: "guard";
  module: ArmType;
  active: boolean;
  shields: number;
}

export type ArmRate = StrikeRate | GuardRate;

// One placed Effect, by the role its type's capabilities give it
// (modules.ts; issue #68). An Effect makes neither ν nor charge: its rate
// is what it does to the cells around it. A field (the Reverb) carries its
// lift and the cells it lifts: each neighbour holding an oscillator, a
// modulator or a striking Arm, in direction order. A further role (Delay's
// echo, Filter's filter) joins this union.
export interface FieldRate {
  cell: Cell;
  role: "field";
  module: EffectType;
  lift: Num;
  lifted: Cell[];
}

// An echo (the Delay, issue #69): the modulator on `source` (the cell
// behind it) copied onto `landing` (2 steps ahead) as `copy` charge/s,
// its full output × the Delay's channel × the Effects bus. `from` is null
// and `copy` 0 when no modulator sits behind it. `holds` is what the
// landing cell holds, as a delivery reads it.
export interface EchoRate {
  cell: Cell;
  role: "echo";
  module: EffectType;
  facing: Facing;
  source: Cell;
  from: ModulatorType | null;
  landing: Cell;
  holds: ReachHolds;
  copy: Num;
}

// A filter (the Filter, issue #70) carries its facing, the cell it faces,
// whether that cell is a wall (it does nothing otherwise), and how many
// oscillators it relieves: those bordering the faced wall, which that
// wall would press on but for the Filter.
export interface FilterRate {
  cell: Cell;
  role: "filter";
  module: EffectType;
  facing: Facing;
  faces: Cell;
  facesWall: boolean;
  relieved: number;
}

// A chorus (the Chorus, issue #98) carries how many of the oscillators
// bordering it close their own pattern with its cell standing in for a
// copy of themselves. It offers no lift.
export interface ChorusRate {
  cell: Cell;
  role: "chorus";
  module: EffectType;
  closes: number;
}

// A loop (the Looper, issue #102): every placed modulator among its 6
// neighbours (`from`, in direction order) copied onto `landing`, 2 steps
// ahead, as `copy` charge/s in all: their full outputs × the Looper's
// channel × the Effects bus. `from` is empty and `copy` 0 with no
// modulator in its field. `holds` is what the landing cell holds.
export interface LoopRate {
  cell: Cell;
  role: "loop";
  module: EffectType;
  facing: Facing;
  landing: Cell;
  holds: ReachHolds;
  from: ModulatorType[];
  copy: Num;
}

export type EffectRate = FieldRate | EchoRate | FilterRate | ChorusRate | LoopRate;

// The board's rates (issue #26): one pure computation of the layout and
// the credited Producer time, cached on the game state. Recomputed after
// a layout or facing change, on load and when a flow session ends (issue
// #32); never persisted and never computed per tick. Oscillators and
// modulators are in placement order.
export interface BoardRates {
  oscillators: OscillatorRate[];
  modulators: ModulatorRate[];
  // In placement order (issue #53).
  arms: ArmRate[];
  // In placement order (issue #68).
  effects: EffectRate[];
  // Walls in the order a Patch first targets them.
  walls: WallRate[];
  total: Num;
  // 2 × the sum of breatherRate: what a breather makes per second.
  breatherTotal: Num;
}

// The master section's faders (issue #63), bought with Arete.
export type MasterId = "channelTaper" | "busTaper" | "drive";

// The console (spec chunk 06, issue #58; GLOSSARY: Console, Fader): each
// type's channel fader level and each category's bus level (issue #60),
// both absent = 0 and reset by prestige; the master levels (issue #63);
// and the console's monotonic disclosure: `shown.console` flips the first
// time any fader is affordable, `shown.buses` the first time a bus fader
// is, and neither flips back (engine/console.ts).
export interface ConsoleState {
  channels: Partial<Record<ModuleType, number>>;
  buses: Partial<Record<ModuleCategory, number>>;
  // The master levels (issue #63): prestige never resets them.
  master: Partial<Record<MasterId, number>>;
  shown: { console: boolean; buses: boolean };
  // The Auto toggle (issue #76): a preference, off until the player turns
  // it on, and offered only from Demo on.
  autoBuy: boolean;
}

// The game state.
export interface Game {
  nous: Num;
  // The era's ν (issue #61): everything made since the era began.
  // Spending never lowers it (engine/era.ts).
  eraNous: Num;
  // The Arete banked by prestiges (issue #62; ADR-0039), and how many
  // prestiges have ended an era. Prestige never resets either.
  arete: Num;
  prestiges: number;
  mode: Mode;
  session: SessionState | null;
  summary: SessionSummary | null;
  breather: BreatherState;
  encyclopedia: EncyclopediaState;
  // The classes a habit may attune to. Engineer and Producer open at the
  // start; later chunks open the others.
  openClasses: HabitClass[];
  // The Almanac's legacy line (`Legacy era · <n> modules · archived`),
  // written once by the v15 migration; null on a fresh start.
  legacyLine: string | null;
  // The allowance and the arrived types are derived from class credit and
  // the open classes (engine/levels.ts, issue #38), never stored.
  board: Board;
  console: ConsoleState;
  // Derived from the board, never saved (engine/rates.ts).
  rates: BoardRates;
}

export interface GameState {
  records: Records;
  game: Game;
}

export interface AdvanceResult {
  intentionsCompleted: number;
  // The numeric-fault refusal (issue #486): set when the update was
  // refused whole; names the figure that refused.
  fault?: string | undefined;
}

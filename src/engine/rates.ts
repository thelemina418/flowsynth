import { cellKind, wallHp } from "./board";
import { recordArc } from "./era";
import { addCell, cellKey, DIRECTIONS, distance, neighbours, sameCell, type Cell, type Facing } from "./hex";
import { add, D, div, gt, ln, lt, min, mul, pow, sub, type Num } from "./num";
import { armRole, baseRate, breatherOnly, breatherBaseRate, isBreatherOscillator, effectOf, hasFacing, isArm, isEffect, isModulator, isOscillator, outputOf, patternOf, reachOf, strikeOf, takesCharge, type Strike } from "./modules";
import { busMultiplier, channelMultiplier, driveMultiplier, emptyConsole, faderMultiplier } from "./console";
import { besideDeals, deliveredDeals, flowDeals, oneSourceCounts, poolCells, strikeDeals, poolFull, pressureOf, pressureReachOf, regenOf, wallOf } from "./map";
import { joinsOscillators, legCharges, legDamage, legShare, legsOf } from "./cables";
import { cableFrom, moduleAt, oscillatorAt } from "./placement";
import { instancesOf } from "./resonance";
import type { ArmRate, ArmType, Board, Lift, BoardRates, ConsoleState, ChargeDelivery, EffectRate, ModulatorRate, ModulatorType, OscillatorRate, Placement, ReachHolds, WallRate } from "./types";

// The board's rates (spec chunk 02, issue #26; mechanics-sketch.md,
// Rates). One pure function of the layout, the credited Producer time
// (issue #32) and the console's levels (issue #58). `apply` calls it once after a layout or facing change and
// once when a flow session ends, the save reader once on load; `advance`
// only reads the result cached on the game state.

// 1 + R × (1 + 0.5 + 0.25 + …) over n terms, i.e. 1 + R × (2 − 2^(1−n)),
// and 1 for no instance.
export function resonanceFactor(strength: number, instances: number): Num {
  if (instances === 0) return D(1);
  return add(1, mul(strength, sub(2, pow(2, 1 - instances))));
}

// The charge factor (mechanics-sketch.md): 1 + ln(1 + charge/s received).
function chargeFactor(received: Num): Num {
  return add(1, ln(add(1, received)));
}

// A modulator's output in charge/s, from the lifetime Producer class
// credit (live credited seconds; manual log entries never add to it),
// times its channel fader (issue #58) and the Modulators bus (#60): the cap bounds the class growth,
// never the fader.
function modulatorOutput(module: ModulatorType, producerSeconds: number, console: ConsoleState): Num {
  const output = outputOf(module);
  const grown = add(output.base, mul(output.perProducerHour ?? 0, div(producerSeconds, 3600)));
  return mul(output.max === undefined ? grown : min(grown, output.max), faderMultiplier(console, module));
}

// The cells a placed modulator's reach covers, in reach order: each path
// turned by the facing (a faced reach) and walked from the modulator. A
// line reach (issue #96) walks the facing over open cells, ending on the
// first wall or before the first dark cell (the arc's edge).
function reachCells(board: Board, placement: Placement): Cell[] {
  const reach = reachOf(placement.module);
  const turn = reach.faced ? (placement.facing ?? 0) : 0;
  if (reach.syncEnds) return syncEnds(board);
  if (reach.line === "toWall") {
    const cells: Cell[] = [];
    for (let cell = addCell(placement.cell, DIRECTIONS[turn]!); ; cell = addCell(cell, DIRECTIONS[turn]!)) {
      const kind = cellKind(board, cell);
      if (kind === "dark") return cells;
      cells.push(cell);
      if (kind === "wall") return cells;
    }
  }
  return reach.paths.map((path) => path.reduce<Cell>((cell, step) => addCell(cell, DIRECTIONS[(step + turn) % 6]!), placement.cell));
}

// Every oscillator at either end of a Sync (issue #103), once each, in
// cable order: a far end that has emptied takes nothing.
function syncEnds(board: Board): Cell[] {
  const ends = new Map<string, Cell>();
  for (const cable of board.cables) {
    if (!joinsOscillators(cable.type)) continue;
    for (const end of [cable.source, cable.target]) {
      if (oscillatorAt(board, end)) ends.set(cellKey(end), { q: end.q, r: end.r });
    }
  }
  return [...ends.values()];
}

function holdsAt(board: Board, cell: Cell): ReachHolds {
  const kind = cellKind(board, cell);
  if (kind !== "open") return kind;
  return moduleAt(board, cell)?.module ?? "empty";
}

// The pressure cap (mechanics-sketch.md, Rates): a crowded corner hurts
// but never shuts an oscillator off.
const PRESSURE_CAP = 0.6;

// The pressure one wall exerts on each module bordering it, its
// modifier's factor applied (`Pressure ×2`, issue #52).
function wallPressure(cell: Cell): number {
  return pressureOf(wallOf(cell));
}

// Pressure's reach geometry (issue #100), in direction order: each
// bordering cell of `cell`, and the cell two off along the straight line
// through it.
function pressureLines(cell: Cell): { near: Cell; far: Cell }[] {
  return DIRECTIONS.map((d) => {
    const near = addCell(cell, d);
    return { near, far: addCell(near, d) };
  });
}

// Whether the wall on `cell` presses two cells off.
const reachesTwo = (cell: Cell) => pressureReachOf(wallOf(cell)) >= 2;

// The cells a wall on `cell` presses on: its bordering cells and, for a
// wall whose pressure reaches 2, the cells two off along each straight
// line through a bordering cell.
function pressedCells(cell: Cell): Cell[] {
  const lines = pressureLines(cell);
  const near = lines.map((l) => l.near);
  return reachesTwo(cell) ? [...near, ...lines.map((l) => l.far)] : near;
}

// The walls inside the arc that press on `cell`: every bordering wall, and
// every wall two off in a straight line whose pressure reaches that far.
function pressingWalls(board: Board, cell: Cell): Cell[] {
  return pressureLines(cell).flatMap(({ near, far }) => {
    const walls = cellKind(board, near) === "wall" ? [near] : [];
    return cellKind(board, far) === "wall" && reachesTwo(far) ? [...walls, far] : walls;
  });
}

// A wall's rate at `damage`, read against the oscillators' rates: the one
// owner of a wall's full HP, pressure and pressed count. An oscillator is
// pressed while its pressure leg isn't identity, so one a Guard Plate
// shields isn't counted, and nor is a modulator or an Arm. A wall a
// Filter faces presses on nothing, so it counts none (issue #70). A wall a
// dealing Maul strikes regenerates at half (issue #74), once however many
// Mauls strike it; one a dealing Ram strikes regenerates nothing (issue
// #102), and the stop beats a halving.
export type RegenMode = "full" | "half" | "none";

// The cascade: a stop beats a halving beats nothing.
const REGEN_STRENGTH: readonly RegenMode[] = ["none", "half", "full"];

function strongestRegen(modes: readonly RegenMode[]): RegenMode {
  return REGEN_STRENGTH.find((mode) => modes.includes(mode)) ?? "full";
}

// A wall's regen under `mode`.
function regenUnder(mode: RegenMode, regen: Num): Num {
  return mode === "none" ? D(0) : mode === "half" ? div(regen, 2) : regen;
}

function wallRateOf(cell: Cell, damageAt: (cell: Cell) => Num, oscillators: readonly OscillatorRate[], filteredWalls: ReadonlySet<string>, regenModeAt: (cell: Cell) => RegenMode): WallRate {
  const around = pressedCells(cell);
  const filtered = filteredWalls.has(cellKey(cell));
  const pressed = filtered ? 0 : oscillators.filter((o) => gt(o.pressure, 0) && around.some((n) => sameCell(n, o.cell))).length;
  // Its modifier's factor applies first (`Regen ×4`, issue #82), then a
  // Maul's halving or a Ram's stop.
  const regenAt = (c: Cell) => regenUnder(regenModeAt(c), regenOf(wallOf(c)));
  const damage = damageAt(cell);
  const pool = poolCells(cell);
  if (pool.length === 1) {
    const regen = regenAt(cell);
    return { cell, damage, regen, net: sub(damage, regen), full: wallOf(cell).hp, pressure: wallPressure(cell), pressed, filtered };
  }
  // A twinned pair (issue #85) shares one pool: both walls' damage comes
  // off it, and it regenerates by each wall's regen only from a wall that
  // takes no damage. `regen` and `net` are the pool's, `damage` this
  // wall's own.
  const pooledDamage = pool.map(damageAt).reduce((a, b) => add(a, b));
  const regen = pool.filter((c) => !gt(damageAt(c), 0)).map(regenAt).reduce((a, b) => add(a, b), D(0));
  return { cell, damage, regen, net: sub(pooledDamage, regen), full: poolFull(cell), pressure: wallPressure(cell), pressed, filtered };
}

// The walls a Filter faces (issue #70), by cell key.
function filteredWalls(effects: readonly EffectRate[]): Set<string> {
  return new Set(effects.flatMap((e) => (e.role === "filter" && e.facesWall ? [cellKey(e.faces)] : [])));
}

// Any wall's rate from the cached rates: its `rates.walls` entry while it
// takes damage, otherwise the same reading at no damage. The Hex detail
// reads a wall through this. A wall a Maul halves takes damage, so it's
// always among `rates.walls`.
export function wallRateAt(rates: BoardRates, cell: Cell): WallRate {
  const damageAt = (c: Cell) => rates.walls.find((w) => sameCell(w.cell, c))?.damage ?? D(0);
  return rates.walls.find((w) => sameCell(w.cell, cell)) ?? wallRateOf({ q: cell.q, r: cell.r }, damageAt, rates.oscillators, filteredWalls(rates.effects), () => "full");
}

// Whether a cell holds an oscillator that a bordering wall would press on,
// a Guard Plate aside: what a Guard Plate shields (issue #54).
function isPressed(board: Board, cell: Cell): boolean {
  const module = moduleAt(board, cell)?.module;
  return module !== undefined && isOscillator(module) && pressingWalls(board, cell).length > 0;
}

function bordersWall(board: Board, cell: Cell): boolean {
  return neighbours(cell).some((n) => cellKind(board, n) === "wall");
}

// The pressure on a cell: the sum over the walls inside the arc that
// press on it (its bordering walls, and a wall two off whose pressure
// reaches 2, issue #100), capped. A pure derivation from the board's cell kinds, so a dark
// cell presses on nothing and a conquered (open) cell stops pressing at
// once (issue #52). A cell beside an active Guard Plate takes none (issue
// #54). A wall a Filter faces adds nothing (issue #70).
function pressureOn(board: Board, cell: Cell, guarded: ReadonlySet<string>, filtered: ReadonlySet<string>): Num {
  if (guarded.has(cellKey(cell))) return D(0);
  let sum = 0;
  for (const n of pressingWalls(board, cell)) if (!filtered.has(cellKey(n))) sum += wallPressure(n);
  return D(Math.min(sum, PRESSURE_CAP));
}

// One source of damage on a wall (issue #100): one Arm's strike, one cable
// leg or one copy. `order` is its giver's index in placement order (a
// giver deals any one wall once), and `regen` what it does to the wall's
// regen while it counts (a Maul's halving, a Ram's stop).
interface DamageSource {
  amount: Num;
  order: number;
  regen: RegenMode;
}

// Damage per wall cell, kept per source.
type WallDamage = Map<string, { cell: Cell; sources: DamageSource[] }>;

// Adds one source to the damage the wall on `cell` takes.
function deal(damage: WallDamage, cell: Cell, amount: Num, order: number, regen: RegenMode = "full"): void {
  const key = cellKey(cell);
  const wall = damage.get(key) ?? { cell: { q: cell.q, r: cell.r }, sources: [] };
  damage.set(key, { ...wall, sources: [...wall.sources, { amount, order, regen }] });
}

// The sources that count on a wall: every one, or on a `One source counts`
// wall (issue #100) its largest, the earliest placed on a tie.
function countedSources(cell: Cell, sources: readonly DamageSource[]): readonly DamageSource[] {
  if (!oneSourceCounts(wallOf(cell)) || sources.length < 2) return sources;
  const byOrder = [...sources].sort((a, b) => a.order - b.order);
  return [byOrder.reduce((best, source) => (gt(source.amount, best.amount) ? source : best))];
}

// Whether a delivery that isn't an Arm's (a cable leg, a Delay's copy)
// damages what it lands on: a wall, unless it is `Only Arm damage`
// (issue #48), or a leg whose jack (`from`) borders a wall nothing beside
// damages (`No damage from beside it`, issue #83). A copy has no jack:
// it lands in full. A wall only a Pulse damages (`Only Pulse damage`,
// issue #99) takes nothing delivered.
function takesDelivered(holds: ReachHolds, cell: Cell, from: Cell | null): boolean {
  if (holds !== "wall") return false;
  const wall = wallOf(cell);
  return deliveredDeals(wall) && (from === null || distance(from, cell) > 1 || besideDeals(wall));
}

// Whether a striking Arm's strike damages the wall on `cell`. An Arm is
// always beside what it strikes, so a wall nothing beside damages takes
// nothing from it (issue #83); that holds for a Lance's pierced wall too,
// though it stands two cells off: `Arms deal it nothing`. Every struck
// wall, faced, bordering or pierced, is read here one by one (issue #97).
// A wall only one kind of strike damages (`Only Pulse damage`, issue #99)
// reads the Arm's Strike row, never its name.
export function armDeals(module: ArmType, cell: Cell): boolean {
  const wall = wallOf(cell);
  return besideDeals(wall) && strikeDeals(wall, strikeOf(module).walls);
}

// The walls a striking Arm on `from` strikes, given the cells it aims at
// (the faced cell, or every neighbour): those that are walls, and for a
// piercing Arm (the Lance, issue #97) the wall directly behind each, in the
// line from `from` through it. Read from the struck cell, not the facing,
// so an Arm aimed off its facing pierces along its own line.
export function struckWalls(board: Board, strike: Strike, from: Cell, aimed: readonly Cell[]): Cell[] {
  const walls = aimed.filter((n) => cellKind(board, n) === "wall");
  if (!strike.pierce) return walls;
  return walls.flatMap((wall) => {
    const behind = { q: 2 * wall.q - from.q, r: 2 * wall.r - from.r };
    return cellKind(board, behind) === "wall" ? [wall, behind] : [wall];
  });
}

// A wall's regen mode from the sources that count on it: a dealing Ram's
// stop beats a dealing Maul's halving, each counted once however many
// strike. On a `One source counts` wall only the counted source's rule
// holds (issue #100).
function regenModeOf(sources: readonly DamageSource[]): RegenMode {
  return strongestRegen(sources.map((s) => s.regen));
}

// Where a faced striking Arm on `cell` aims (issue #101): its faced cell,
// unless the board is in Record and that cell isn't a wall it can damage.
// Then the bordering wall it can damage with the fewest HP left (read now,
// at recompute time), ties going clockwise from its facing; with none, its
// faced cell still. "Can damage" is `armDeals`, the strike's own rule, so
// every modifier that refuses an Arm's strike refuses the retarget too.
export function aimOf(board: Board, module: ArmType, cell: Cell, facing: Facing): { aimed: Cell; direction: Facing; retargeted: boolean } {
  const faced = addCell(cell, DIRECTIONS[facing]!);
  const damages = (n: Cell) => cellKind(board, n) === "wall" && armDeals(module, n);
  const unturned = { aimed: faced, direction: facing, retargeted: false };
  if (!recordArc(board) || damages(faced)) return unturned;
  let pick: { cell: Cell; direction: Facing; hp: Num } | null = null;
  for (let k = 0; k < DIRECTIONS.length; k++) {
    const direction = ((facing + k) % DIRECTIONS.length) as Facing;
    const n = addCell(cell, DIRECTIONS[direction]!);
    if (!damages(n)) continue;
    const hp = wallHp(board, n);
    if (pick === null || lt(hp, pick.hp)) pick = { cell: n, direction, hp };
  }
  return pick === null ? unturned : { aimed: pick.cell, direction: pick.direction, retargeted: true };
}

// A board with no module placed.
export function noRates(): BoardRates {
  return { oscillators: [], modulators: [], arms: [], effects: [], walls: [], total: D(0), breatherTotal: D(0) };
}

// Whether a field lifts the module on a cell: an oscillator, a modulator
// or a striking Arm (issue #68). Walls, empty cells, Effects and a
// guarding Arm are never lifted.
function liftable(board: Board, cell: Cell): boolean {
  if (cellKind(board, cell) !== "open") return false;
  const module = moduleAt(board, cell)?.module;
  if (module === undefined) return false;
  return isOscillator(module) || isModulator(module) || (isArm(module) && armRole(module) === "strike");
}

// The lifts on each cell (GLOSSARY: Lift): every multiplier another
// module's channel gives the module there, a Reverb's field, a Guard
// Plate's shielding or a Filter's relief, in placement order.
type Lifts = Map<string, Lift[]>;

function offer(lifts: Lifts, cell: Cell, lift: Lift): void {
  const key = cellKey(cell);
  lifts.set(key, [...(lifts.get(key) ?? []), lift]);
}

// The stacking cap (mechanics-sketch.md, Rates): a module takes only its
// strongest lift, never a product, the first offered on a tie. Each lift
// rides its giver's channel alone (×1.1 a level), so the most an
// oscillator's ν climbs per level of every fader is its channel, its bus
// and one lift, 1.1 × 1.05 × 1.1 ≈ 1.27, under the 1.30 a level costs at
// the Tapers' cap: ν can't outgrow the costs.
function strongest(lifts: Lifts, cell: Cell): { lift: Num; from: Lift["from"] | null; offered: number } {
  const offered = lifts.get(cellKey(cell)) ?? [];
  let best: Lift | null = null;
  for (const lift of offered) if (best === null || gt(lift.by, best.by)) best = lift;
  return { lift: best?.by ?? D(1), from: best?.from ?? null, offered: offered.length };
}

// The Effects (issue #68), first in the pass: each placed Effect's rate
// by its role, and the lift it offers: a field's on every cell it
// reaches, a Filter's (issue #70) on every oscillator it relieves; and
// the walls Filters face.
function effectRates(board: Board, console: ConsoleState, lifts: Lifts): { effects: EffectRate[]; filtered: Set<string> } {
  const effects: EffectRate[] = [];
  for (const placement of board.placements) {
    const module = placement.module;
    if (!isEffect(module)) continue;
    const spec = effectOf(module);
    const cell = { q: placement.cell.q, r: placement.cell.r };
    switch (spec.role) {
      case "field": {
        // 1 + its lift × its channel (the Effects bus doesn't reach it,
        // the stacking cap).
        const lift = add(1, mul(spec.lift, channelMultiplier(console, module)));
        const lifted = neighbours(cell).filter((n) => liftable(board, n));
        for (const n of lifted) offer(lifts, n, { from: module, by: lift });
        effects.push({ cell, role: "field", module, lift, lifted });
        break;
      }
      case "echo": {
        // Its geometry only: the copy needs the modulators' outputs, so
        // `echoCopies` fills it after the modulator pass (issue #69).
        const facing = placement.facing ?? 0;
        const source = addCell(cell, DIRECTIONS[(facing + 3) % 6]!);
        const landing = Array.from({ length: spec.steps }).reduce<Cell>((at) => addCell(at, DIRECTIONS[facing]!), cell);
        effects.push({ cell, role: "echo", module, facing, source, from: null, landing, holds: holdsAt(board, landing), copy: D(0) });
        break;
      }
      case "filter": {
        // It relieves the oscillators bordering the wall it faces, which
        // that wall would press on but for it; its channel alone (the
        // Guard Plate's shielding is the model) is the lift it offers
        // their ν. A Guard Plate beside them doesn't change what it
        // relieves.
        const facing = placement.facing ?? 0;
        const faces = addCell(cell, DIRECTIONS[facing]!);
        const facesWall = cellKind(board, faces) === "wall";
        const relieved = facesWall ? pressedCells(faces).filter((n) => isPressed(board, n)) : [];
        const multiplier = channelMultiplier(console, module);
        for (const n of relieved) offer(lifts, n, { from: module, by: multiplier });
        effects.push({ cell, role: "filter", module, facing, faces, facesWall, relieved: relieved.length });
        break;
      }
      case "loop": {
        // Its geometry only, as an echo's: `loopCopies` fills what it
        // copies after the modulator pass (issue #102). No lift: a field
        // role would offer one and break the stacking cap.
        const facing = placement.facing ?? 0;
        const landing = Array.from({ length: spec.steps }).reduce<Cell>((at) => addCell(at, DIRECTIONS[facing]!), cell);
        effects.push({ cell, role: "loop", module, facing, landing, holds: holdsAt(board, landing), from: [], copy: D(0) });
        break;
      }
      case "chorus":
        // Geometry only (issue #98): the matcher reads it; `chorusCloses`
        // counts what it closes once the oscillators are known. No lift.
        effects.push({ cell, role: "chorus", module, closes: 0 });
        break;
    }
  }
  return { effects, filtered: filteredWalls(effects) };
}

// What each Chorus closes (issue #98), once the oscillators' instances
// are known: the bordering oscillators with an instance whose partner on
// its cell is the stand-in copy, not the Chorus as an Effect.
function chorusCloses(effects: readonly EffectRate[], oscillators: readonly OscillatorRate[]): EffectRate[] {
  return effects.map((effect) => {
    if (effect.role !== "chorus") return effect;
    const closes = oscillators.filter((o) => o.instances.some((i) => i.partners.some((p) => p.holds !== undefined && sameCell(p.cell, effect.cell)))).length;
    return { ...effect, closes };
  });
}

// The Delays' copies (issue #69), once every modulator's output is known:
// a modulator behind an echo lands its full output × the Delay's channel
// × the Effects bus on the landing cell, as one more delivery: charge to
// a cell that takes it, damage at 1:1 to a wall that isn't `Only Arm
// damage`, nothing elsewhere. Copies are never sources, so only a placed
// modulator behind it counts.
function echoCopies(
  effects: readonly EffectRate[],
  modulators: readonly ModulatorRate[],
  console: ConsoleState,
  received: Map<string, Num>,
  damage: WallDamage,
  orderOf: (cell: Cell) => number,
): EffectRate[] {
  return effects.map((effect) => {
    if (effect.role !== "echo") return effect;
    const behind = modulators.find((m) => sameCell(m.cell, effect.source));
    if (!behind) return effect;
    const copy = mul(behind.output, faderMultiplier(console, effect.module));
    const key = cellKey(effect.landing);
    if (takesDelivered(effect.holds, effect.landing, null)) deal(damage, effect.landing, copy, orderOf(effect.cell));
    if (takesCharge(effect.holds)) received.set(key, add(received.get(key) ?? 0, copy));
    return { ...effect, from: behind.module, copy };
  });
}

// The Loopers' copies (issue #102), after the modulator pass and with the
// echoes, before the Arms read their charge: every placed modulator among
// a Looper's 6 neighbours lands its full output × the Looper's channel ×
// the Effects bus on the landing cell, under the echo's rules (charge to a
// cell that takes it, damage at 1:1 to a wall that takes a copy). Copies
// are never sources: only a placed modulator is copied.
function loopCopies(
  effects: readonly EffectRate[],
  modulators: readonly ModulatorRate[],
  console: ConsoleState,
  received: Map<string, Num>,
  damage: WallDamage,
  orderOf: (cell: Cell) => number,
): EffectRate[] {
  return effects.map((effect) => {
    if (effect.role !== "loop") return effect;
    const field = neighbours(effect.cell).flatMap((n) => modulators.filter((m) => sameCell(m.cell, n)));
    if (field.length === 0) return effect;
    // One copy per modulator copied, each its own source (a `One source
    // counts` wall takes the largest, review of #90).
    const copies = field.map((m) => mul(m.output, faderMultiplier(console, effect.module)));
    const copy = copies.reduce<Num>((sum, c) => add(sum, c), D(0));
    const key = cellKey(effect.landing);
    if (takesDelivered(effect.holds, effect.landing, null)) for (const c of copies) deal(damage, effect.landing, c, orderOf(effect.cell));
    if (takesCharge(effect.holds)) received.set(key, add(received.get(key) ?? 0, copy));
    return { ...effect, from: field.map((m) => m.module), copy };
  });
}

export function computeBoardRates(board: Board, producerSeconds: number, console: ConsoleState = emptyConsole()): BoardRates {
  const lifts: Lifts = new Map();
  const { effects: placed, filtered } = effectRates(board, console, lifts);
  // A modulator or a striking Arm can only be lifted by a field, so this
  // is the strongest field's lift. Guard Plates offer theirs below, which
  // only oscillators read.
  const liftOn = (cell: Cell): Num => strongest(lifts, cell).lift;
  // Every module in a reach (or at a Patch's target) receives the full
  // output; only an oscillator or a Blade takes anything from it, and
  // several deliveries sum (before the log, for an oscillator).
  const modulators: ModulatorRate[] = [];
  const received = new Map<string, Num>();
  // Damage per wall cell, from Patches (issue #34) and Blades (issue #53):
  // reach onto a wall does nothing.
  const damage: WallDamage = new Map();
  // A source's giver's place in placement order: a `One source counts`
  // tie goes to the earliest placed (issue #100).
  const orderOf = (cell: Cell) => board.placements.findIndex((p) => sameCell(p.cell, cell));
  for (const [order, placement] of board.placements.entries()) {
    const module = placement.module;
    if (!isModulator(module)) continue;
    // A field's lift lands before the deliveries, so reach, cables and
    // wall damage all see it (issue #68).
    const output = mul(modulatorOutput(module, producerSeconds, console), liftOn(placement.cell));
    // A patched modulator delivers to its cable's legs alone, in place of
    // its reach (issue #33): a Patch its whole (lifted) output to one
    // target, a Mult 0.6 × lifted output on each of its two legs (issue #71).
    const cable = cableFrom(board, placement.cell);
    const cells = cable ? legsOf(cable).map((cell) => ({ q: cell.q, r: cell.r })) : reachCells(board, placement);
    const each = cable ? mul(output, legShare(cable.type)) : output;
    const deliveries: ChargeDelivery[] = cells.map((cell) => {
      const holds = holdsAt(board, cell);
      // A leg into a wall that takes nothing from it (issue #83) says so.
      return cable && holds === "wall" && !takesDelivered(holds, cell, placement.cell) ? { cell, holds, dealsNothing: true } : { cell, holds };
    });
    for (const delivery of deliveries) {
      // A cable leg into a wall deals its share as damage, at 1:1 (an
      // Inverter's at ×5, issue #72), except into an `Only Arm damage`
      // wall (the route rule refuses one, issue #48) or, from beside it,
      // a `No damage from beside it` wall (issue #83); reach onto a wall
      // does nothing.
      if (cable && takesDelivered(delivery.holds, delivery.cell, placement.cell)) deal(damage, delivery.cell, mul(each, legDamage(cable.type)), order);
      if (!takesCharge(delivery.holds) || (cable && !legCharges(cable.type))) continue;
      const key = cellKey(delivery.cell);
      received.set(key, add(received.get(key) ?? 0, each));
    }
    modulators.push({
      cell: { q: placement.cell.q, r: placement.cell.r },
      module,
      facing: hasFacing(module) ? (placement.facing ?? 0) : null,
      output,
      deliveries,
    });
  }
  // The Delays' copies land before the Arms read their charge (issue #69).
  const effects = loopCopies(echoCopies(placed, modulators, console, received, damage, orderOf), modulators, console, received, damage, orderOf);
  // Arms (issue #53): a striking Arm deals its damage per charge × its
  // charge to each wall it strikes, by its capability (modules.ts,
  // Strike; issue #73): the faced cell when that is a wall (the Blade,
  // the Striker), or every bordering wall (the Pulse). Away from a wall it
  // does nothing. A guarding Arm (the Guard Plate)
  // bordering a wall guards its neighbours from pressure (issue #54).
  const arms: ArmRate[] = [];
  const guarded = new Set<string>();
  // The Guard Plate's channel fader (issue #59) is the lift it offers each
  // oscillator it shields: its channel alone, as the Arms bus multiplies
  // Blade damage, not shielding.
  // A dealing Maul's strike halves its wall's regen (issue #74), a dealing
  // Ram's stops it (issue #102): each rides its source, so it holds only
  // while that source counts (issue #100).
  for (const [order, placement] of board.placements.entries()) {
    const module = placement.module;
    if (!isArm(module)) continue;
    const cell = { q: placement.cell.q, r: placement.cell.r };
    if (armRole(module) === "guard") {
      const active = bordersWall(board, cell);
      if (active) for (const n of neighbours(cell)) guarded.add(cellKey(n));
      // It shields the oscillators beside it that a wall would press on.
      const shielded = active ? neighbours(cell).filter((n) => isPressed(board, n)) : [];
      const multiplier = channelMultiplier(console, module);
      for (const n of shielded) offer(lifts, n, { from: module, by: multiplier });
      const shields = shielded.length;
      arms.push({ cell, role: "guard", module, active, shields });
      continue;
    }
    const strike = strikeOf(module);
    const facing = hasFacing(module) ? (placement.facing ?? 0) : null;
    // A Striker (issue #73) also takes the full output of every modulator
    // bordering it, which leaves their own deliveries alone.
    const bordering = neighbours(cell);
    const feeders = strike.feed === "adjacent" ? modulators.filter((m) => bordering.some((n) => sameCell(n, m.cell))) : [];
    const chargeReceived = feeders.reduce<Num>((sum, m) => add(sum, m.output), received.get(cellKey(cell)) ?? D(0));
    // The faced cell (or, in Record, the weakest wall beside it: `aimOf`),
    // or every neighbour (the Pulse): those that are walls.
    const aim = strike.walls === "faced" ? aimOf(board, module, cell, facing ?? 0) : null;
    const walls = aim ? [aim.aimed] : bordering;
    // Its damage per charge × charge, times its channel fader (issue #59)
    // and the Arms bus (issue #60), times a field's lift (issue #68), to
    // each wall it strikes.
    const each = mul(mul(mul(strike.perCharge, chargeReceived), faderMultiplier(console, module)), liftOn(cell));
    // Each struck wall takes it if an Arm deals it anything (`armDeals`);
    // where it takes nothing, a Maul halves it nothing.
    const struck = struckWalls(board, strike, cell, walls).map((n) => ({ cell: { q: n.q, r: n.r }, damage: armDeals(module, n) ? each : D(0) }));
    const regen: RegenMode = strike.regen ?? "full";
    for (const hit of struck.filter((h) => gt(h.damage, 0))) deal(damage, hit.cell, hit.damage, order, regen);
    const total = struck.reduce<Num>((sum, hit) => add(sum, hit.damage), D(0));
    // `halves` and `stops` are read once every source is in.
    arms.push({ cell, role: "strike", module, facing, chargeReceived, struck, damage: total, halves: false, stops: false, aimed: aim?.direction ?? null, retargeted: aim?.retargeted ?? false });
  }
  // The sources that count on each wall (issue #100). A Maul halves, and a
  // Ram stops, only while it deals damage that counts: on a `One source
  // counts` wall where a larger source counts, its rule doesn't hold.
  const counted = new Map([...damage].map(([key, { cell, sources }]) => [key, countedSources(cell, sources)]));
  const counts = (cell: Cell, order: number) => (counted.get(cellKey(cell)) ?? []).some((s) => s.order === order);
  for (const [i, arm] of arms.entries()) {
    if (arm.role !== "strike") continue;
    const strike = strikeOf(arm.module);
    const order = orderOf(arm.cell);
    // An `Only in breathers` wall (issue #99) takes nothing in flow, so the
    // rates (read in flow) never claim a stop or a halving on it; its
    // breather regen carries them (`breatherRegen`).
    const holds = arm.struck.some((h) => gt(h.damage, 0) && flowDeals(wallOf(h.cell)) && counts(h.cell, order));
    arms[i] = { ...arm, halves: strike.regen === "half" && holds, stops: strike.regen === "none" && holds };
  }
  const oscillators: OscillatorRate[] = [];
  let total = D(0);
  let breatherSum = D(0);
  // The master section's Drive (issue #63) multiplies every oscillator's ν.
  const drive = driveMultiplier(console);
  for (const placement of board.placements) {
    const module = placement.module;
    if (!isOscillator(module)) continue;
    const pattern = patternOf(module);
    const strength = pattern?.strength ?? 0;
    const instances = instancesOf(board, placement);
    const base = D(baseRate(module));
    // A breather-only pattern (issue #94) resonates in the breather
    // product alone: ×1 in flow.
    const breatherResonance = resonanceFactor(strength, instances.length);
    const resonance = breatherOnly(module) ? D(1) : breatherResonance;
    const chargeReceived = received.get(cellKey(placement.cell)) ?? D(0);
    const charge = chargeFactor(chargeReceived);
    // The type's channel fader (issue #58) times its category bus (#60),
    // times Drive (#63).
    // Pressure (issue #52) reduces ν only: modulator output and wall
    // damage ignore it.
    // A breather oscillator's channel raises its breather ν only (issue
    // #94), so in flow it rides the bus and Drive alone.
    const breatherFaders = mul(faderMultiplier(console, module), drive);
    const faders = isBreatherOscillator(module) ? mul(busMultiplier(console, "oscillator"), drive) : breatherFaders;
    const pressure = pressureOn(board, placement.cell, guarded, filtered);
    // Its strongest lift: a Reverb's field (issue #68), a shielding Guard
    // Plate's channel (#59) or a relieving Filter's (#70), never a product.
    const { lift, from: liftFrom, offered: liftsOffered } = strongest(lifts, placement.cell);
    const product = (b: Num, r: Num, f: Num): Num => mul(mul(mul(mul(mul(b, r), charge), f), lift), sub(1, pressure));
    const rate = product(base, resonance, faders);
    // The same product on the breather base (issue #41), with the breather
    // resonance and faders (issue #94).
    const breatherRate = product(D(breatherBaseRate(module)), breatherResonance, breatherFaders);
    oscillators.push({
      cell: { q: placement.cell.q, r: placement.cell.r },
      module,
      base,
      strength: D(strength),
      instances,
      resonance,
      breatherResonance,
      chargeReceived,
      charge,
      faders,
      lift,
      liftFrom,
      liftsOffered,
      pressure,
      rate,
      breatherRate,
    });
    total = add(total, rate);
    breatherSum = add(breatherSum, breatherRate);
  }
  // A wall that takes damage only in a breather (issue #99) reads none in
  // flow, so nothing a Maul or a Ram does to it touches its regen there.
  // What it takes in a breather, and its regen there under a Maul's
  // halving or a Ram's stop, ride along as `breatherDamage` and
  // `breatherRegen`.
  const countedAt = (c: Cell) => counted.get(cellKey(c)) ?? [];
  const dealt = (c: Cell) => countedAt(c).reduce<Num>((sum, source) => add(sum, source.amount), D(0));
  const damageAt = (c: Cell) => (flowDeals(wallOf(c)) ? dealt(c) : D(0));
  const regenAt = (c: Cell): RegenMode => (flowDeals(wallOf(c)) ? regenModeOf(countedAt(c)) : "full");
  const walls: WallRate[] = [...damage.values()].map(({ cell, sources }) => {
    const rate = wallRateOf(cell, damageAt, oscillators, filtered, regenAt);
    // A `One source counts` wall says how many sources it chose among.
    const chosen = oneSourceCounts(wallOf(cell)) ? { ...rate, sources: sources.length } : rate;
    if (flowDeals(wallOf(cell))) return chosen;
    const breather = wallRateOf(cell, dealt, oscillators, filtered, (c) => regenModeOf(countedAt(c)));
    return { ...chosen, breatherDamage: dealt(cell), breatherRegen: breather.regen };
  });
  // The board runs ×2 in a breather (issue #41).
  return { oscillators, modulators, arms, effects: chorusCloses(effects, oscillators), walls, total, breatherTotal: mul(2, breatherSum) };
}

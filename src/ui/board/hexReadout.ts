import { cellKind, wallHp } from "../../engine/board";
import { BREATHER_DAMAGE } from "../../engine/breather";
import { FACING_NAMES, ring, sameCell, type Cell, type Facing } from "../../engine/hex";
import { className } from "../../engine/habits";
import { modifierName, twinOf, wallOf } from "../../engine/map";
import { categoryName, categoryOf, moduleName, patternOf, reachOf, strikeOf, takesCharge } from "../../engine/modules";
import { cableFrom, moduleAt } from "../../engine/placement";
import { D, eq, fmtHp, fmtPercent, fmtRate, gt, mul } from "../../engine/num";
import { cableName, joinsOscillators, legCharges, legCount, legDamage, legShare } from "../../engine/cables";
import { wallRateAt } from "../../engine/rates";
import type { ArmRate, Board, BoardRates, EffectRate, ModulatorRate, ModuleType, OscillatorRate, OscillatorType, ReachHolds } from "../../engine/types";

// The Hex detail's readout (issue #27; philosophy.md, Words rule 2): the
// full readout of one clicked cell, in `name · number · effect` lines. It
// reads the cached BoardRates, never recomputes them, so in flow the
// numbers are the ones ν rises by. At most five lines, one of them the
// effect line. A leg shows only while it isn't identity: resonance while
// resonating, charge while charge is received (issue #32), pressure while
// a wall presses on it (issue #52), faders while the console raises it
// (issue #58), each a `×N word` leg on the one legs line.

export interface DetailLine {
  text: string;
  // The cell's one effect line: what it does for the board.
  effect?: true;
}

// What closes a resonance, said from the oscillator's side, and what it
// still needs when it isn't resonating.
const RESONANCE_WORDS: Record<OscillatorType, { verb: string; needs: string } | null> = {
  sine: { verb: "between", needs: "needs Triangles on opposite sides" },
  triangle: { verb: "closes", needs: "needs two touching oscillators beside it" },
  square: { verb: "held by", needs: "needs 4 sides occupied" },
  saw: { verb: "ends", needs: "needs two oscillators in a line from it" },
  release: null,
  // The Engineer's third type (issue #95).
  supersaw: { verb: "ends", needs: "needs three oscillators in a line from it" },
  // The cross-category types (issue #75).
  formant: { verb: "beside", needs: "needs an Effect beside it and a cable in" },
  noise: { verb: "between", needs: "needs a touching Arm and modulator beside it" },
  // The breather oscillators (issue #94) read what a breather wakes
  // instead (oscillatorLines).
  drone: null,
  pad: null,
  // The Engineer's capstone (issue #103): one instance per type it counts.
  unison: { verb: "with", needs: "needs an oscillator beside it or down its Sync" },
};

export function hexDetail(board: Board, rates: BoardRates, cell: Cell): DetailLine[] {
  const kind = cellKind(board, cell);
  if (kind === "dark") return [{ text: "Dark cell · beyond this arc" }];
  if (kind === "wall") return wallLines(board, rates, cell);
  const oscillator = rates.oscillators.find((o) => sameCell(o.cell, cell));
  if (oscillator) return oscillatorLines(board, oscillator);
  const modulator = rates.modulators.find((m) => sameCell(m.cell, cell));
  if (modulator) return modulatorLines(board, modulator);
  const arm = rates.arms.find((a) => sameCell(a.cell, cell));
  if (arm) return armLines(arm);
  const effect = rates.effects.find((e) => sameCell(e.cell, cell));
  if (effect) return effectLines(effect);
  const placed = moduleAt(board, cell);
  if (!placed) return [{ text: "Open cell" }];
  return [{ text: nameLine(placed.module) }];
}

// A wall's static lines (issue #48): its name, ring and the class it
// opens; its HP and regen; its modifier by name; its pressure, doubled for
// `Pressure ×2`, and the bordering oscillators it reduces (issue #52). Once
// a Patch targets it, the damage it takes is its effect line (issue #34).
// The HP is the board's, live in flow (issue #49); the rest is the wall's
// rate (spec chunk 05). A Twinned pair's HP and regen are its pool's.
function wallLines(board: Board, rates: BoardRates, cell: Cell): DetailLine[] {
  const wall = wallOf(cell);
  const rate = wallRateAt(rates, cell);
  const twin = twinOf(cell);
  const opens = wall.opens === null ? "" : ` · opens ${className(wall.opens)}`;
  const lines: DetailLine[] = [
    { text: `${wall.name} · Wall · ring ${ring(cell)}${opens}` },
    { text: `${fmtHp(wallHp(board, cell))} / ${fmtHp(rate.full)} HP${twin ? " shared" : ""} · regen ${fmtRate(rate.regen)}/s` },
  ];
  // A Twinned wall (issue #85) names the wall it shares its pool with.
  if (wall.modifier !== null) {
    const name = modifierName(wall.modifier);
    lines.push({ text: twin ? `${name} with ${wallOf(twin).name} (${twin.q},${twin.r})` : name });
  }
  // A Filter facing it cancels its pressure on every module (issue #70).
  const on = rate.filtered ? " · filtered" : rate.pressed === 0 ? "" : ` on ${modules(rate.pressed)}`;
  lines.push({ text: `Pressure ${fmtPercent(rate.pressure)}%${on}` });
  // A `One source counts` wall (issue #100) taking from several sources
  // says the damage is its largest one's.
  const among = rate.sources !== undefined && rate.sources > 1 ? ` · largest of ${rate.sources}` : "";
  if (gt(rate.damage, 0)) lines.push({ text: `Taking ${fmtRate(rate.damage)}/s${among}`, effect: true });
  // A wall that takes damage only in a breather (issue #99) claims none in
  // flow; it reads what a breather deals it, at the breather's 2×.
  if (rate.breatherDamage && gt(rate.breatherDamage, 0)) lines.push({ text: `In breathers · taking ${fmtRate(mul(rate.breatherDamage, BREATHER_DAMAGE))}/s`, effect: true });
  return lines;
}

// `1 module`, `2 modules`.
function modules(count: number): string {
  return `${count} ${count === 1 ? "module" : "modules"}`;
}

// A modulator names its facing in compass words (issue #31), then its
// output and the oscillators its reach charges, nearest first (issue #32),
// or, once patched, its Patch's target (issue #33).
function modulatorLines(board: Board, m: ModulatorRate): DetailLine[] {
  const name = { text: facedName(m.module, m.facing) };
  const cable = cableFrom(board, m.cell);
  if (cable && legCount(cable.type) === 2) {
    // A Mult (issue #71) names both legs' targets and what each carries.
    const legs = m.deliveries.map(({ cell, holds }) => targetName(cell, holds)).join(", ");
    return [name, { text: `${fmtRate(m.output)} charge/s · ${cableName(cable.type)} → ${legs} · ${fmtRate(mul(m.output, legShare(cable.type)))} each`, effect: true }];
  }
  if (cable && !legCharges(cable.type)) {
    // An Inverter (issue #72) names its wall and the damage it deals
    // there: none into a wall that takes nothing from beside (issue #83).
    const { cell, holds, dealsNothing } = m.deliveries[0]!;
    const dealt = dealsNothing ? D(0) : mul(mul(m.output, legShare(cable.type)), legDamage(cable.type));
    return [name, { text: `${fmtRate(m.output)} charge/s · ${cableName(cable.type)} → ${targetName(cell, holds)} · ${fmtRate(dealt)}/s`, effect: true }];
  }
  if (cable) {
    const { cell, holds } = m.deliveries[0]!;
    return [name, { text: `${fmtRate(m.output)} charge/s · patched → ${targetName(cell, holds)}`, effect: true }];
  }
  const charged = m.deliveries.flatMap((d) => (takesCharge(d.holds) ? [moduleName(d.holds)] : []));
  if (reachOf(m.module).syncEnds) {
    // The Clock (issue #103) counts the Sync ends it charges, board-wide.
    const ends = charged.length === 0 ? "no Sync end" : `${charged.length} Sync ${charged.length === 1 ? "end" : "ends"}`;
    return [name, { text: `${moduleName(m.module)} · ${fmtRate(m.output)} charge/s → ${ends}`, effect: true }];
  }
  if (reachOf(m.module).line) {
    // A line reach (the Sequencer, issue #96) counts what it charges.
    const count = charged.length === 0 ? "nothing" : `${charged.length}`;
    return [name, { text: `${moduleName(m.module)} · ${fmtRate(m.output)} charge/s → ${count} in line`, effect: true }];
  }
  const reach = charged.length === 0 ? "no module in reach" : `reach → ${charged.join(", ")}`;
  return [name, { text: `${fmtRate(m.output)} charge/s · ${reach}`, effect: true }];
}

// A striking Arm names its facing, if it has one, the charge it takes,
// and as its effect `<Arm> · <damage>/s → <wall>` (issues #53, #73).
// Striking no wall, it does nothing. A Guard Plate's effect is the modules it
// shields from pressure, while it borders a wall (issue #54).
function armLines(a: ArmRate): DetailLine[] {
  if (a.role === "guard") {
    if (!a.active) return idle(nameLine(a.module), NO_WALL);
    return [{ text: nameLine(a.module) }, { text: `Cancels pressure on ${modules(a.shields)}`, effect: true }];
  }
  // One wall by name, several by count (the Pulse, issue #73), with the
  // damage each takes. A Lance's walls, faced then behind, read by name
  // (issue #97).
  const [first] = a.struck;
  const named = a.struck.length === 1 || strikeOf(a.module).pierce === true;
  const target = named ? a.struck.map((w) => wallOf(w.cell).name).join(", ") : `${a.struck.length} walls`;
  // A dealing Maul names the regen it halves (issue #74), a dealing Ram
  // the regen it stops (issue #102).
  const halves = a.stops ? " · regen stopped" : a.halves ? " · regen ÷2" : "";
  // A retargeted Arm says it chose (issue #101).
  const chose = a.retargeted ? " · weakest beside it" : "";
  const effect = first ? `${moduleName(a.module)} · ${fmtRate(first.damage)}/s → ${target}${halves}${chose}` : NO_WALL;
  return [
    { text: facedName(a.module, a.facing) },
    { text: `${fmtRate(a.chargeReceived)} charge/s received` },
    { text: effect, effect: true },
  ];
}

// An Effect reads by its role (issue #68), as one `name · number ·
// effect` line. A field names its lift and how many modules it lifts. An
// echo names its copy and where it lands (issue #69); idle, it names its
// facing and says it has no modulator behind. A filter names the wall it
// faces and how many oscillators it relieves, or, facing no wall, its
// facing and that it does nothing (issue #70). A chorus names how many
// bordering oscillators close their pattern through it (issue #98).
function effectLines(e: EffectRate): DetailLine[] {
  switch (e.role) {
    case "field":
      return [{ text: `${moduleName(e.module)} · ×${fmtRate(e.lift)} · ${e.lifted.length} in field`, effect: true }];
    case "echo":
      if (e.from === null) return idle(facedName(e.module, e.facing), "No modulator behind");
      return [{ text: `${moduleName(e.module)} · ${fmtRate(e.copy)} charge/s → ${landingName(e.landing, e.holds)}`, effect: true }];
    case "filter":
      if (!e.facesWall) return idle(facedName(e.module, e.facing), NO_WALL);
      return [{ text: `${moduleName(e.module)} · ${wallOf(e.faces).name} · ${e.relieved} relieved`, effect: true }];
    case "loop":
      // A loop names how many modulators it copies and where they land
      // (issue #102); idle, its facing and that nothing is beside it.
      if (e.from.length === 0) return idle(facedName(e.module, e.facing), "No modulator beside it");
      return [{ text: `${moduleName(e.module)} · ${e.from.length} copied → ${landingName(e.landing, e.holds)}`, effect: true }];
    case "chorus":
      if (e.closes === 0) return idle(nameLine(e.module), "Closes no pattern beside it");
      return [{ text: `${moduleName(e.module)} · closes ${e.closes} ${e.closes === 1 ? "pattern" : "patterns"}`, effect: true }];
  }
}

// Where a copy lands: a Patch's target names, and a dark cell, which a
// copy can land on and waste.
function landingName(cell: Cell, holds: ReachHolds): string {
  return holds === "dark" ? "Dark cell" : targetName(cell, holds);
}

// A Patch's target: an open cell, a module, or a wall by its name (issue
// #34). A dark cell is refused as a target.
function targetName(cell: Cell, holds: ReachHolds): string {
  switch (holds) {
    case "empty": return "Open cell";
    case "wall": return wallOf(cell).name;
    case "dark": throw new Error("a cable never targets a dark cell");
    default: return moduleName(holds);
  }
}

function nameLine(module: ModuleType): string {
  return `${moduleName(module)} · ${categoryName(categoryOf(module))}`;
}

// The name line with its facing in compass words, for a module that has one.
function facedName(module: ModuleType, facing: Facing | null): string {
  return facing === null ? nameLine(module) : `${nameLine(module)} · facing ${FACING_NAMES[facing]}`;
}

// What a module with nothing to act on says, under its name line.
const NO_WALL = "No wall in reach";

function idle(name: string, effect: string): DetailLine[] {
  return [{ text: name }, { text: effect, effect: true }];
}

// A Sync from the oscillator on `cell` (issue #93): the far partner it
// stands in, `Sync → Saw (2,-1)`, or, with its far cell emptied, that it
// does nothing. Null without one.
function syncLine(board: Board, cell: Cell): DetailLine | null {
  const cable = cableFrom(board, cell);
  if (!cable || !joinsOscillators(cable.type)) return null;
  const far = moduleAt(board, cable.target);
  if (!far || categoryOf(far.module) !== "oscillator") return { text: "No oscillator at the far end" };
  return { text: `${cableName(cable.type)} → ${moduleName(far.module)} (${cable.target.q},${cable.target.r})` };
}

function oscillatorLines(board: Board, o: OscillatorRate): DetailLine[] {
  const words = RESONANCE_WORDS[o.module];
  const lines: DetailLine[] = [{ text: nameLine(o.module) }];
  const count = o.instances.length;
  const pattern = patternOf(o.module);
  if (pattern?.when === "breather") {
    // A breather-only pattern (issue #94): the Hex detail opens in flow and
    // upgrade mode, never in a breather (no board is drawn then), so it says
    // what a breather wakes: its factor while resonating, else one
    // instance's.
    const factor = count > 0 ? o.breatherResonance : D(1 + pattern.strength);
    lines.push({ text: `Wakes in breathers · ×${fmtRate(factor)} when it resonates`, effect: true });
  } else if (words === null) {
    lines.push({ text: "No resonance pattern", effect: true });
  } else if (count === 0) {
    lines.push({ text: `Not resonating · ${words.needs}`, effect: true });
  } else {
    // A distinct-type pattern (Unison, issue #103) names each type it counts once.
    const shape = (i: OscillatorRate["instances"][number]) =>
      pattern?.distinct === "type" ? moduleName(i.partners[0]!.module) : i.partners.map((p) => moduleName(p.holds ?? p.module)).sort().join("–");
    const shapes = [...new Set(o.instances.map(shape))];
    lines.push({ text: `Resonating ×${count} · ${words.verb} ${shapes.join(", ")}`, effect: true });
  }
  const sync = syncLine(board, o.cell);
  if (sync) lines.push(sync);
  // The legs line: base, then each leg that isn't identity. The charge leg
  // appears only when charge is received (issue #32), the faders leg only
  // while the console raises it (issue #58), the pressure leg only while a
  // wall presses on it (issue #52).
  const legs = [`${fmtRate(o.base)} ν/s base`];
  if (count > 0 && !eq(o.resonance, 1)) legs.push(`×${fmtRate(o.resonance)} resonance`);
  if (gt(o.chargeReceived, 0)) legs.push(`×${fmtRate(o.charge)} charge`);
  // What the console raises it by, while that isn't ×1 (issue #58).
  if (!eq(o.faders, 1)) legs.push(`×${fmtRate(o.faders)} faders`);
  // Its strongest lift, named by the module that gives it, while it isn't
  // ×1; when several are offered it says the winner is the strongest, as
  // lifts never multiply (the stacking cap).
  if (o.liftFrom !== null && !eq(o.lift, 1)) {
    const of = o.liftsOffered > 1 ? ` (strongest of ${o.liftsOffered})` : "";
    legs.push(`×${fmtRate(o.lift)} ${moduleName(o.liftFrom)} lift${of}`);
  }
  if (gt(o.pressure, 0)) legs.push(`−${fmtPercent(o.pressure)}% pressure`);
  if (legs.length > 1) lines.push({ text: legs.join(" · ") });
  lines.push({ text: `${fmtRate(o.rate)} ν/s` });
  return lines;
}

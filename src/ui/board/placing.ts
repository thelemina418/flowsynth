import { computed, signal, type ReadonlySignal } from "@preact/signals";
import type { Action, ApplyResult } from "../../engine/apply";
import { allowanceOf, cablePool, cableRefusal, cablesIn, firstLegRefusal, jackRefusal, legCount, type Leg } from "../../engine/cables";
import { cellKey, lifetimeCells, sameCell, type Cell } from "../../engine/hex";
import { grantsOf } from "../../engine/levels";
import { hasFacing } from "../../engine/modules";
import { cableFrom, moduleAt, placementRefusal, trayRefusal, type Turn } from "../../engine/placement";
import type { CableType, GameState, ModuleType } from "../../engine/types";

// The pick (issue #25): what the player is holding between a click on a
// tray entry or a placed module and the click (or drop) that places it.
// Drag, click-to-pick and keyboard all end in `commit`, the shell's one
// `apply` path. A target's validity is the engine's `placementRefusal`,
// the rules `apply` itself runs first, so the outlines can never disagree
// with what a click would do, and holding a pick never recomputes rates.
//
// A cable (issue #33) is three clicks: the tray's cable entry (`cable`),
// a modulator's jack (`jack`), then a target. A placed cable is picked by
// its plug (`plug`), then re-aimed at a new target or unplugged on the
// tray. Its outlines read the engine's `cableRefusal` the same way.
//
// A Mult (issue #71) takes one click more: after the jack, its first leg's
// cell is held (`first`), and the click after that places the second leg
// and patches both. Each leg has its own plug, picked with its `leg`.

export type Pick =
  | { from: "tray"; module: ModuleType }
  | { from: "cell"; cell: Cell }
  | { from: "cable"; cable: CableType }
  | { from: "jack"; cable: CableType; source: Cell; first?: Cell }
  | { from: "plug"; source: Cell; leg: Leg };

export type Target = "valid" | "invalid";

export class Placing {
  private readonly held = signal<Pick | null>(null);
  // The last refusal's reason, cleared by the next pick or placement.
  readonly note = signal<string | null>(null);

  // The layout is locked outside upgrade mode (ADR-0001): no pick survives.
  readonly locked = computed(() => this.state.value.game.mode !== "upgrade");
  readonly pick = computed<Pick | null>(() => (this.locked.value ? null : this.held.value));

  // Every cell's standing as a target for the pick: open, wall or dark.
  readonly targets = computed<ReadonlyMap<string, Target>>(() => {
    const pick = this.pick.value;
    const targets = new Map<string, Target>();
    if (!pick) return targets;
    const state = this.state.value;
    for (const cell of lifetimeCells()) targets.set(cellKey(cell), refusalOnto(state, pick, cell) === null ? "valid" : "invalid");
    return targets;
  });

  // The jack a held cable runs from, while one is plugged or picked.
  readonly source = computed<Cell | null>(() => {
    const pick = this.pick.value;
    return pick?.from === "jack" || pick?.from === "plug" ? pick.source : null;
  });

  // A held Mult's first leg, placed while its second is still to come.
  readonly firstLeg = computed<Cell | null>(() => {
    const pick = this.pick.value;
    return pick?.from === "jack" ? (pick.first ?? null) : null;
  });

  // The leg of the plug being re-aimed, while one is picked.
  readonly plugLeg = computed<Leg | null>(() => {
    const pick = this.pick.value;
    return pick?.from === "plug" ? pick.leg : null;
  });

  constructor(
    private readonly state: ReadonlySignal<GameState>,
    private readonly commit: (action: Action) => ApplyResult,
  ) {}

  // A tray entry is available while its category has allowance left, or as
  // the place a picked module (or plug) returns to.
  canTake(module: ModuleType): boolean {
    if (this.locked.value) return false;
    const pick = this.pick.value;
    if (pick?.from === "cell" || pick?.from === "plug") return true;
    return trayRefusal(this.state.value, module) === null;
  }

  // The allowance `cable` draws from not yet patched (issue #33): the
  // cable allowance, or a Sync's own (issue #93).
  unusedCables(cable: CableType = "patch"): number {
    const state = this.state.value;
    const pool = cablePool(cable);
    return Math.max(0, allowanceOf(grantsOf(state), pool) - cablesIn(state.game.board, pool));
  }

  // A cable entry is available while its allowance is left, or as the
  // place a picked plug (or module) returns to.
  canTakeCable(cable: CableType = "patch"): boolean {
    if (this.locked.value) return false;
    const pick = this.pick.value;
    return pick?.from === "cell" || pick?.from === "plug" || this.unusedCables(cable) > 0;
  }

  clear(): void {
    this.held.value = null;
  }

  // A tray entry: returns a picked module to unplaced, unplugs a picked
  // plug, or picks (and un-picks) its type.
  clickTray(module: ModuleType): void {
    if (this.locked.value) return;
    const pick = this.pick.value;
    if (pick?.from === "cell" || pick?.from === "plug") {
      this.returnToTray();
      return;
    }
    this.note.value = null;
    this.held.value = pick?.from === "tray" && pick.module === module ? null : { from: "tray", module };
  }

  // The cable entry: the same, for the cable.
  clickCable(cable: CableType): void {
    if (this.locked.value) return;
    const pick = this.pick.value;
    if (pick?.from === "cell" || pick?.from === "plug") {
      this.returnToTray();
      return;
    }
    this.note.value = null;
    const holding = pick?.from === "cable" || pick?.from === "jack";
    this.held.value = holding || this.unusedCables(cable) === 0 ? null : { from: "cable", cable };
  }

  // A drop or click on the tray: a picked module returns to unplaced, a
  // picked plug unplugs; anything else is let go.
  returnToTray(): void {
    const pick = this.pick.value;
    if (pick?.from === "cell") this.run({ type: "removeModule", cell: pick.cell });
    else if (pick?.from === "plug") this.run({ type: "unplugCable", source: pick.source });
    else this.clear();
  }

  // A cell: places, moves or patches the pick there, or picks the module
  // it holds.
  clickCell(cell: Cell): void {
    if (this.locked.value) return;
    const pick = this.pick.value;
    if (!pick) {
      if (moduleAt(this.state.value.game.board, cell)) this.pickCell(cell);
      return;
    }
    if (pick.from === "cable") {
      // The second click: a modulator's jack takes the cable (a Sync, an
      // oscillator's).
      const refused = jackRefusal(this.state.value.game.board, cell, pick.cable);
      if (refused === null) this.held.value = { from: "jack", cable: pick.cable, source: { q: cell.q, r: cell.r } };
      this.note.value = refused;
      return;
    }
    if (pick.from === "jack" && sameCell(pick.source, cell)) {
      // A click on the plugged jack lets the cable go.
      this.clear();
      return;
    }
    if (pick.from === "jack" && needsFirstLeg(pick)) {
      // A Mult's third click: its first leg is held, not yet patched.
      const refused = firstLegRefusal(this.state.value, pick.cable, pick.source, cell);
      if (refused === null) this.held.value = { ...pick, first: { q: cell.q, r: cell.r } };
      this.note.value = refused;
      return;
    }
    if (pick.from === "cell" && sameCell(pick.cell, cell)) {
      // A click on the picked modulator turns it and keeps the pick
      // (issue #31); on any other module it drops the pick.
      const module = moduleAt(this.state.value.game.board, cell)?.module;
      if (module && hasFacing(module)) this.rotate(cell, "clockwise");
      else this.clear();
      return;
    }
    this.run(actionOnto(pick, cell)!);
  }

  // The drag's start: the dragged thing is picked as a click would pick it.
  pickModule(module: ModuleType): void {
    if (this.locked.value || !this.canTake(module) || this.pick.value?.from === "plug") return;
    this.note.value = null;
    this.held.value = { from: "tray", module };
  }

  pickCell(cell: Cell): void {
    if (this.locked.value || !moduleAt(this.state.value.game.board, cell)) return;
    this.note.value = null;
    this.held.value = { from: "cell", cell: { q: cell.q, r: cell.r } };
  }

  // A placed cable's plug (issue #33), one per leg (issue #71): a click
  // picks it, or lets it go when it is already picked; a drag picks it on
  // its start.
  clickPlug(source: Cell, leg: Leg = 0): void {
    const pick = this.pick.value;
    if (pick?.from === "plug" && sameCell(pick.source, source) && pick.leg === leg) this.clear();
    else this.pickPlug(source, leg);
  }

  pickPlug(source: Cell, leg: Leg = 0): void {
    const cable = cableFrom(this.state.value.game.board, source);
    if (this.locked.value || !cable || leg >= legCount(cable.type)) return;
    this.note.value = null;
    this.held.value = { from: "plug", source: { q: source.q, r: source.r }, leg };
  }

  // Turns the module on the cell (issue #31): the picked modulator by click
  // or R, or with nothing picked the one in the Hex detail. The pick, if
  // any, stays; a refusal (an oscillator, an empty cell) only leaves its
  // note when something was picked, so a stray R stays quiet.
  rotate(cell: Cell, turn: Turn): void {
    if (this.locked.value) return;
    const result = this.commit({ type: "rotateModule", cell, turn });
    this.note.value = result.ok || !this.pick.value ? null : (result.reason ?? null);
  }

  // The cell R turns: the picked placed module, else the inspected one.
  rotationCell(inspected: Cell | null): Cell | null {
    const pick = this.pick.value;
    if (pick?.from === "cell") return pick.cell;
    return pick ? null : inspected;
  }

  private run(action: Action): void {
    const result = this.commit(action);
    if (result.ok) {
      this.note.value = null;
      this.clear();
    } else {
      this.note.value = result.reason ?? null;
    }
  }
}

// The action a click on `cell` would take with this pick; a held cable
// entry takes none until a jack is plugged.
type OntoAction = Extract<Action, { type: "placeModule" | "moveModule" | "patchCable" | "repatchCable" }>;

// A held Mult whose first leg isn't placed yet.
function needsFirstLeg(pick: Extract<Pick, { from: "jack" }>): boolean {
  return legCount(pick.cable) === 2 && pick.first === undefined;
}

function actionOnto(pick: Pick, cell: Cell): OntoAction | null {
  switch (pick.from) {
    case "tray": return { type: "placeModule", module: pick.module, cell };
    case "cell": return { type: "moveModule", from: pick.cell, to: cell };
    case "cable": return null;
    case "jack":
      if (pick.first) return { type: "patchCable", cable: pick.cable, source: pick.source, target: pick.first, second: cell };
      return { type: "patchCable", cable: pick.cable, source: pick.source, target: cell };
    case "plug": return { type: "repatchCable", source: pick.source, target: cell, leg: pick.leg };
  }
}

// Why a click on `cell` would be refused: the placement or cable rules
// `apply` runs first, or, with the cable entry held, whether that cell's
// jack can take a cable.
function refusalOnto(state: GameState, pick: Pick, cell: Cell): string | null {
  if (pick.from === "jack" && needsFirstLeg(pick)) return firstLegRefusal(state, pick.cable, pick.source, cell);
  const action = actionOnto(pick, cell);
  if (action === null) return jackRefusal(state.game.board, cell, (pick as Extract<Pick, { from: "cable" }>).cable);
  switch (action.type) {
    case "patchCable":
    case "repatchCable":
      return cableRefusal(state, action);
    case "placeModule":
    case "moveModule":
      return placementRefusal(state, action);
    default: {
      const unknown: never = action;
      throw new Error(`no refusal for ${JSON.stringify(unknown)}`);
    }
  }
}

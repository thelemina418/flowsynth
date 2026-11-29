import { describe, expect, it } from "vitest";
import { applyIn, fresh, openRoadie, ownCells } from "./fixtures";
import { lifetimeCells, neighbours, ring, sameCell, type Cell } from "./hex";
import { wallAt, wallOf } from "./map";
import { wallRateAt } from "./rates";
import type { GameState, ModuleType } from "./types";

// `No damage from beside it` (spec 07 addendum, issue #83), through the
// GameState seam: Arms deal it nothing, and nor does a cable leg from a
// modulator bordering it. Cable legs from farther away and Delay copies
// land in full. A Maul beside it deals nothing, so it halves nothing.

const HOUR = 3600;
// The wall, the ring-2 Schist beside it (where an Arm or a bordering
// modulator stands), the Shale two cells off (a far modulator, or a
// Delay facing it) and the opening cell behind that Delay.
const WALL = { q: -3, r: 1 };
const BESIDE = { q: -2, r: 1 };
const FAR = { q: -1, r: 1 };
const BEHIND = { q: 0, r: 1 };
// From BESIDE, and from FAR, the wall is NW (DIRECTIONS index 4).
const NW = 4;

function must(s: GameState, action: Parameters<typeof applyIn>[1]): void {
  const done = applyIn(s, action);
  if (!done.ok) throw new Error(`fixture ${action.type} failed: ${done.reason}`);
}

function place(s: GameState, module: ModuleType, cell: Cell, facing = 0): void {
  must(s, { type: "placeModule", module, cell });
  for (let i = 0; i < facing; i++) must(s, { type: "rotateModule", cell, turn: "clockwise" });
}

// Demo, Roadie at 12 h (the Maul and Pulse have arrived), Producer at
// 17 h (the Inverter has), Mixer at 1.5 h (the Delay has), an empty
// board, and the stand's cells owned.
function demo(): GameState {
  const s = fresh();
  openRoadie(s);
  s.game.board.arc = "demo";
  s.game.openClasses.push("mixer");
  s.records.classCredit.roadie = 12 * HOUR;
  s.records.classCredit.producer = 17 * HOUR;
  s.records.classCredit.mixer = 1.5 * HOUR;
  for (const p of [...s.game.board.placements]) must(s, { type: "removeModule", cell: p.cell });
  ownCells(s, [BESIDE, FAR, BEHIND]);
  return s;
}

function strikerAt(s: GameState, cell: Cell) {
  const arm = s.game.rates.arms.find((a) => sameCell(a.cell, cell));
  if (arm?.role !== "strike") throw new Error("no striking Arm there");
  return arm;
}

const damageOn = (s: GameState, cell: Cell) => wallRateAt(s.game.rates, cell).damage.toNumber();

// A Flywheel on FAR patched into the Arm on BESIDE.
function feedArm(s: GameState, arm: ModuleType, facing = NW): void {
  place(s, arm, BESIDE, facing);
  place(s, "flywheel", FAR);
  must(s, { type: "patchCable", cable: "patch", source: FAR, target: BESIDE });
}

describe("No damage from beside it", () => {
  it("sits on the ring-3 Gneiss (−3,1), which the ring-2 Schist (−2,1) borders", () => {
    const cells = lifetimeCells().filter((c) => wallAt(c)?.modifier === "noDamageBeside");
    expect(cells).toEqual([WALL]);
    expect(wallOf(WALL).kind).toBe("gneiss");
    expect(ring(WALL)).toBe(3);
    expect(neighbours(WALL).some((n) => sameCell(n, BESIDE))).toBe(true);
  });

  it("takes nothing from a fed Blade facing it", () => {
    const s = demo();
    feedArm(s, "blade");
    const arm = strikerAt(s, BESIDE);
    expect(arm.chargeReceived.toNumber()).toBeGreaterThan(0);
    expect(arm.damage.toNumber()).toBe(0);
    expect(damageOn(s, WALL)).toBe(0);
  });

  it("takes nothing from a fed Maul beside it, so its regen isn't halved", () => {
    const s = demo();
    feedArm(s, "maul");
    const arm = strikerAt(s, BESIDE);
    expect(arm.halves).toBe(false);
    expect(damageOn(s, WALL)).toBe(0);
    expect(wallRateAt(s.game.rates, WALL).regen.toNumber()).toBe(500);
  });

  it("takes nothing from a Pulse beside it, while the Pulse still strikes its other walls", () => {
    const s = demo();
    feedArm(s, "pulse", 0);
    expect(damageOn(s, WALL)).toBe(0);
    // (−3,2), a plain Gneiss, borders the Pulse too.
    expect(damageOn(s, { q: -3, r: 2 })).toBeGreaterThan(0);
  });

  it("takes nothing from a Patch or an Inverter from a modulator bordering it", () => {
    for (const cable of ["patch", "inverter"] as const) {
      const s = demo();
      place(s, "flywheel", BESIDE);
      must(s, { type: "patchCable", cable, source: BESIDE, target: WALL });
      expect(damageOn(s, WALL)).toBe(0);
    }
  });

  it("takes a Patch and an Inverter from two cells off in full", () => {
    const patched = demo();
    place(patched, "flywheel", FAR);
    must(patched, { type: "patchCable", cable: "patch", source: FAR, target: WALL });
    // A Flywheel at Producer 17 h puts out 1 + 0.1 × 17 = 2.7 charge/s.
    expect(damageOn(patched, WALL)).toBeCloseTo(2.7, 9);
    const inverted = demo();
    place(inverted, "flywheel", FAR);
    must(inverted, { type: "patchCable", cable: "inverter", source: FAR, target: WALL });
    expect(damageOn(inverted, WALL)).toBeCloseTo(13.5, 9);
  });

  it("takes a Delay's copy in full", () => {
    const s = demo();
    place(s, "flywheel", BEHIND);
    place(s, "delay", FAR, NW);
    const echo = s.game.rates.effects.find((e) => e.role === "echo")!;
    expect(echo.role === "echo" && sameCell(echo.landing, WALL)).toBe(true);
    expect(damageOn(s, WALL)).toBeGreaterThan(0);
    expect(damageOn(s, WALL)).toBeCloseTo(echo.role === "echo" ? echo.copy.toNumber() : NaN, 9);
  });

  it("leaves a plain wall's Arms alone: a Blade beside (−3,2) still deals", () => {
    const s = demo();
    // From BESIDE, (−3,2) is SW (index 3).
    feedArm(s, "blade", 3);
    expect(damageOn(s, { q: -3, r: 2 })).toBeGreaterThan(0);
  });
});

import { describe, expect, it } from "vitest";
import { applyIn, fresh, openRoadie, ownCells } from "./fixtures";
import { lifetimeCells, neighbours, ring, sameCell, type Cell } from "./hex";
import { wallAt, wallOf } from "./map";
import { wallRateAt } from "./rates";
import type { GameState, ModuleType } from "./types";

// `Only Pulse damage` (spec 08, issue #99), through the GameState seam:
// only a Pulse's strike damages it. A Blade facing it, a Patch into it
// (allowed) and a Delay's copy landing on it deal nothing.

const HOUR = 3600;
// The ring-4 Granite, the ring-3 Gneiss beside it (where the Arm stands),
// and the ring-2 cells behind that.
const WALL = { q: 1, r: 3 };
const BESIDE = { q: 1, r: 2 };
const NEAR = { q: 1, r: 1 };
const CENTRE_SIDE = { q: 1, r: 0 };
// From BESIDE (and NEAR), the wall is S (DIRECTIONS index 2).
const S = 2;

function must(s: GameState, action: Parameters<typeof applyIn>[1]): void {
  const done = applyIn(s, action);
  if (!done.ok) throw new Error(`fixture ${action.type} failed: ${done.reason}`);
}

function place(s: GameState, module: ModuleType, cell: Cell, facing = 0): void {
  must(s, { type: "placeModule", module, cell });
  for (let i = 0; i < facing; i++) must(s, { type: "rotateModule", cell, turn: "clockwise" });
}

// Record, Roadie at 12 h (the Pulse has arrived), Producer at 4 h, Mixer
// at 1.5 h (the Delay has), an empty board, and the stand's cells owned.
function record(): GameState {
  const s = fresh();
  openRoadie(s);
  s.game.board.arc = "record";
  s.game.openClasses.push("mixer");
  s.records.classCredit.roadie = 12 * HOUR;
  s.records.classCredit.producer = 4 * HOUR;
  s.records.classCredit.mixer = 1.5 * HOUR;
  for (const p of [...s.game.board.placements]) must(s, { type: "removeModule", cell: p.cell });
  ownCells(s, [CENTRE_SIDE, NEAR, BESIDE]);
  return s;
}

// A Flywheel on NEAR patched into the Arm on BESIDE.
function feedArm(s: GameState, arm: ModuleType, facing = S): void {
  place(s, arm, BESIDE, facing);
  place(s, "flywheel", NEAR);
  must(s, { type: "patchCable", cable: "patch", source: NEAR, target: BESIDE });
}

const damageOn = (s: GameState, cell: Cell) => wallRateAt(s.game.rates, cell).damage.toNumber();

describe("Only Pulse damage", () => {
  it("sits on the ring-4 Granite (1,3), which the ring-3 Gneiss (1,2) borders", () => {
    const cells = lifetimeCells().filter((c) => wallAt(c)?.modifier === "onlyPulse");
    expect(cells).toEqual([WALL]);
    expect(wallOf(WALL).kind).toBe("granite");
    expect(ring(WALL)).toBe(4);
    expect(neighbours(WALL).some((n) => sameCell(n, BESIDE))).toBe(true);
  });

  it("takes a Pulse's strike", () => {
    const s = record();
    feedArm(s, "pulse", 0);
    expect(damageOn(s, WALL)).toBeGreaterThan(0);
    // The Pulse deals each bordering wall the same: the plain Quartz (2,2) too.
    expect(damageOn(s, WALL)).toBeCloseTo(damageOn(s, { q: 2, r: 2 }), 9);
  });

  it("takes nothing from a fed Blade facing it", () => {
    const s = record();
    feedArm(s, "blade");
    const arm = s.game.rates.arms.find((a) => sameCell(a.cell, BESIDE));
    expect(arm?.role === "strike" && arm.chargeReceived.toNumber()).toBeGreaterThan(0);
    expect(damageOn(s, WALL)).toBe(0);
  });

  it("takes a Patch, which deals it nothing", () => {
    const s = record();
    place(s, "flywheel", NEAR);
    expect(applyIn(s, { type: "patchCable", cable: "patch", source: NEAR, target: WALL }).ok).toBe(true);
    expect(damageOn(s, WALL)).toBe(0);
    const flywheel = s.game.rates.modulators.find((m) => sameCell(m.cell, NEAR))!;
    expect(flywheel.deliveries).toEqual([expect.objectContaining({ cell: WALL, holds: "wall", dealsNothing: true })]);
  });

  it("takes nothing from a Delay's copy landing on it", () => {
    const s = record();
    place(s, "flywheel", CENTRE_SIDE);
    place(s, "delay", NEAR, S);
    const echo = s.game.rates.effects.find((e) => e.role === "echo");
    expect(echo?.role === "echo" && sameCell(echo.landing, WALL)).toBe(true);
    expect(damageOn(s, WALL)).toBe(0);
  });
});

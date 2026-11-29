import { describe, expect, it } from "vitest";
import { applyIn, fresh, openRoadie, ownCells } from "./fixtures";
import { lifetimeCells, neighbours, ring, sameCell, type Cell } from "./hex";
import { wallAt, wallOf } from "./map";
import { wallRateAt } from "./rates";
import type { GameState, ModuleType, StrikeRate } from "./types";

// `One source counts` (spec 08, issue #100), through the GameState seam:
// each second only the wall's largest single damage source counts (one
// Arm's strike, one cable leg, or one copy). Its rule is on the ring-4
// Corundum (−4,0). Its one ring-3 neighbour is the Obsidian (−3,0); the
// tests own the Granite (−3,−1) beside it too, for a second Arm.

const HOUR = 3600;
const WALL = { q: -4, r: 0 };
// The Obsidian (−3,0): the wall is NW of it (DIRECTIONS index 4).
const OBSIDIAN = { q: -3, r: 0 };
const NW = 4;
// The Granite (−3,−1): the wall is SW of it (index 3).
const GRANITE = { q: -3, r: -1 };
const SW = 3;
// Cells behind them: the Schist (−2,0), the Quartz (−2,−2).
const SCHIST = { q: -2, r: 0 };
const QUARTZ = { q: -2, r: -2 };
// The Gneiss (−2,−1), beside the Granite: a feeder's cell.
const OTHER_NEAR = { q: -2, r: -1 };
// The Basalt (−1,0), behind the Schist from the wall.
const BASALT = { q: -1, r: 0 };
// Another Corundum, owned so the burst (the Ram) has arrived.
const OTHER_CORUNDUM = { q: 4, r: 0 };

function must(s: GameState, action: Parameters<typeof applyIn>[1]): void {
  const done = applyIn(s, action);
  if (!done.ok) throw new Error(`fixture ${action.type} failed: ${done.reason}`);
}

function place(s: GameState, module: ModuleType, cell: Cell, facing = 0): void {
  must(s, { type: "placeModule", module, cell });
  for (let i = 0; i < facing; i++) must(s, { type: "rotateModule", cell, turn: "clockwise" });
}

function patch(s: GameState, source: Cell, target: Cell): void {
  must(s, { type: "patchCable", cable: "patch", source, target });
}

// Record after the burst: Roadie at 12 h (the Maul), Producer at `hours`,
// Mixer at 1.5 h (the Delay), an empty board, the stand's cells owned.
function record(hours = 4, own: Cell[] = [OBSIDIAN, GRANITE, SCHIST, QUARTZ, OTHER_NEAR]): GameState {
  const s = fresh();
  openRoadie(s);
  s.game.board.arc = "record";
  s.game.openClasses.push("mixer");
  s.records.classCredit.roadie = 12 * HOUR;
  s.records.classCredit.producer = hours * HOUR;
  s.records.classCredit.mixer = 1.5 * HOUR;
  for (const p of [...s.game.board.placements]) must(s, { type: "removeModule", cell: p.cell });
  ownCells(s, [OTHER_CORUNDUM, ...own]);
  return s;
}

const rateOf = (s: GameState) => wallRateAt(s.game.rates, WALL);
const armAt = (s: GameState, cell: Cell) => s.game.rates.arms.find((a) => sameCell(a.cell, cell)) as StrikeRate;
const struckOn = (s: GameState, cell: Cell) => armAt(s, cell).struck.find((h) => sameCell(h.cell, WALL))!.damage.toNumber();

describe("One source counts", () => {
  it("sits on the ring-4 Corundum (−4,0), beside the Obsidian (−3,0)", () => {
    const cells = lifetimeCells().filter((c) => wallAt(c)?.modifier === "oneSource");
    expect(cells).toEqual([WALL]);
    expect(wallOf(WALL).kind).toBe("corundum");
    expect(ring(WALL)).toBe(4);
    expect(neighbours(WALL).some((n) => sameCell(n, OBSIDIAN))).toBe(true);
  });

  it("takes only its largest source: a fed Blade and a Patch into it count as the larger alone", () => {
    const s = record();
    place(s, "blade", OBSIDIAN, NW);
    place(s, "flywheel", SCHIST);
    patch(s, SCHIST, OBSIDIAN);
    const blade = struckOn(s, OBSIDIAN);
    // A Flywheel at Producer 4 h makes 1.4/s: 14/s from the Blade.
    expect(blade).toBeCloseTo(14, 9);
    place(s, "flywheel", QUARTZ);
    patch(s, QUARTZ, WALL);
    // The Patch's 1.4/s leg is a second source, and the smaller one.
    expect(rateOf(s).damage.toNumber()).toBeCloseTo(14, 9);
  });

  it("holds a Ram's stop only while the Ram is the source that counts; a larger Maul's halving holds instead", () => {
    const s = record();
    // A Maul on the Obsidian, fed 1.4/s by a Flywheel's Patch: 35/s.
    place(s, "maul", OBSIDIAN, NW);
    place(s, "flywheel", SCHIST);
    patch(s, SCHIST, OBSIDIAN);
    // A Ram on the Granite, fed 0.5/s by a Pulsewell beside it: 30/s.
    place(s, "ram", GRANITE, SW);
    place(s, "pulsewell", QUARTZ);
    expect(struckOn(s, OBSIDIAN)).toBeCloseTo(35, 9);
    expect(struckOn(s, GRANITE)).toBeCloseTo(30, 9);
    const full = wallOf(WALL).regen.toNumber();
    expect(rateOf(s).damage.toNumber()).toBeCloseTo(35, 9);
    expect(rateOf(s).regen.toNumber() / (full / 2)).toBeCloseTo(1, 9);
    expect(armAt(s, OBSIDIAN).halves).toBe(true);
    expect(armAt(s, GRANITE).stops).toBe(false);
    // A second Flywheel patched into the Ram: 1.9/s, 114/s, now the larger.
    place(s, "flywheel", OTHER_NEAR);
    patch(s, OTHER_NEAR, GRANITE);
    expect(rateOf(s).damage.toNumber()).toBeCloseTo(114, 9);
    expect(rateOf(s).regen.toNumber()).toBe(0);
    expect(armAt(s, GRANITE).stops).toBe(true);
    expect(armAt(s, OBSIDIAN).halves).toBe(false);
  });

  it("breaks a tie by placement order: the earliest placed source counts", () => {
    // At Producer 15 h a Flywheel makes 2.5/s, and its Inverter leg deals
    // the wall 12.5/s; a Maul fed 0.5/s by a Pulsewell beside it deals the
    // same. Only the Maul's would halve the wall's regen.
    const full = wallOf(WALL).regen.toNumber();
    const maul = (s: GameState) => {
      place(s, "maul", OBSIDIAN, NW);
      place(s, "pulsewell", SCHIST);
    };
    const inverter = (s: GameState) => {
      place(s, "flywheel", QUARTZ);
      must(s, { type: "patchCable", cable: "inverter", source: QUARTZ, target: WALL });
    };
    const maulFirst = record(15);
    maul(maulFirst);
    inverter(maulFirst);
    expect(struckOn(maulFirst, OBSIDIAN)).toBe(12.5);
    expect(rateOf(maulFirst).damage.toNumber()).toBe(12.5);
    expect(rateOf(maulFirst).regen.toNumber() / (full / 2)).toBeCloseTo(1, 9);
    expect(armAt(maulFirst, OBSIDIAN).halves).toBe(true);

    const inverterFirst = record(15);
    inverter(inverterFirst);
    maul(inverterFirst);
    expect(rateOf(inverterFirst).damage.toNumber()).toBe(12.5);
    expect(rateOf(inverterFirst).regen.toNumber()).toBe(full);
    expect(armAt(inverterFirst, OBSIDIAN).halves).toBe(false);
  });

  it("counts a Lance's pierce and a Delay's copy each as one source, and says how many it chose among", () => {
    // The Obsidian and the Granite stand. A Lance on the Quartz, facing the
    // Granite, pierces into the wall behind it; a Delay on the Schist copies
    // a Flywheel on the Basalt two cells on, onto the wall.
    const s = record(4, [SCHIST, QUARTZ, BASALT, OTHER_NEAR]);
    // Roadie Lv 9 brings the Lance.
    s.records.classCredit.roadie = 30 * HOUR;
    place(s, "lance", QUARTZ, SW);
    place(s, "flywheel", OTHER_NEAR);
    patch(s, OTHER_NEAR, QUARTZ);
    place(s, "flywheel", BASALT);
    place(s, "delay", SCHIST, NW);
    const lance = armAt(s, QUARTZ);
    expect(lance.struck.map((h) => h.cell)).toEqual([GRANITE, WALL]);
    // 8 × 1.4 to each wall it strikes: 11.2/s; the copy lands 1.4/s.
    expect(struckOn(s, QUARTZ)).toBeCloseTo(11.2, 9);
    expect(rateOf(s).damage.toNumber()).toBeCloseTo(11.2, 9);
    expect(rateOf(s).sources).toBe(2);
    // A plain wall still sums: the Granite takes the Lance's whole hit.
    expect(wallRateAt(s.game.rates, GRANITE).damage.toNumber()).toBeCloseTo(11.2, 9);
    expect(wallRateAt(s.game.rates, GRANITE).sources).toBeUndefined();
  });

  it("counts each Looper copy as its own source, one per modulator copied", () => {
    // A Looper on the Schist, facing NW, lands two cells on, on the wall;
    // it copies the Flywheels on the Basalt and the Gneiss beside it.
    const s = record(4, [SCHIST, BASALT, OTHER_NEAR]);
    place(s, "flywheel", BASALT);
    place(s, "flywheel", OTHER_NEAR);
    place(s, "looper", SCHIST, NW);
    // Each copy lands 1.4/s; only one counts.
    expect(rateOf(s).damage.toNumber()).toBeCloseTo(1.4, 9);
    expect(rateOf(s).sources).toBe(2);
  });
});

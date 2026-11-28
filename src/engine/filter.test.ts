import { describe, expect, it } from "vitest";
import { advanceIn, applyIn, begin, fresh, ownCells } from "./fixtures";
import { channelFaders, costOf, faderKey } from "./console";
import { entriesOf } from "./encyclopedia";
import { grantsOf } from "./levels";
import { SCHIST_CELL } from "./map";
import { wallRateAt } from "./rates";
import { deserialize, serialize } from "./save";
import { wallHp } from "./board";
import type { Cell } from "./hex";
import type { FilterRate, GameState, ModuleType } from "./types";

// The Filter (spec chunk 07, issue #70), through the GameState seam: an
// Effect with a facing. Facing a wall, that wall presses on no module (its
// `pressed` reads 0), while every other wall's pressure still adds up.
// Facing anything else, it does nothing. Its channel fader multiplies the
// ν of each oscillator it relieves, the strongest Filter's, never a
// product.

const HOUR = 3600;
const O = { q: 0, r: 0 };
const E = { q: 1, r: 0 };
const NE = { q: 1, r: -1 };
const SHALE = { q: -1, r: 1 };
// The `Pressure ×2` Basalt (16%) and the plain one (8%), both bordering
// the centre.
const BASALT_X2 = { q: -1, r: 0 };
const BASALT = { q: 0, r: -1 };

function must(s: GameState, action: Parameters<typeof applyIn>[1]): void {
  const done = applyIn(s, action);
  if (!done.ok) throw new Error(`fixture ${action.type} failed: ${done.reason}`);
}

function place(s: GameState, module: ModuleType, cell: Cell): void {
  must(s, { type: "placeModule", module, cell });
}

function turn(s: GameState, cell: Cell, times: number): void {
  const direction = times < 0 ? "counterclockwise" : "clockwise";
  for (let i = 0; i < Math.abs(times); i++) must(s, { type: "rotateModule", cell, turn: direction });
}

const same = (a: Cell, b: Cell) => a.q === b.q && a.r === b.r;
const oscillatorAt = (s: GameState, cell: Cell) => s.game.rates.oscillators.find((o) => same(o.cell, cell))!;
const filterAt = (s: GameState, cell: Cell) => s.game.rates.effects.find((e) => same(e.cell, cell)) as FilterRate;

// Mixer open (the marked Schist owned, and Shale) at Lv 4 (5 h): the
// Filter has arrived and 3 Effects are allowed.
function mixer(hours = 5): GameState {
  const s = fresh();
  ownCells(s, [SHALE, SCHIST_CELL]);
  s.game.openClasses.push("mixer");
  s.records.classCredit.mixer = hours * HOUR;
  return s;
}

// A Sine at the centre, pressed by both Basalts (16% + 8%), and a Filter
// on Shale's cell turned N to the `Pressure ×2` Basalt.
function filtered(): GameState {
  const s = mixer();
  place(s, "sine", O);
  place(s, "filter", SHALE);
  turn(s, SHALE, -1);
  return s;
}

describe("the Filter arrives", () => {
  it("at Mixer Lv 4, and not at Lv 3", () => {
    expect(grantsOf(mixer(3)).arrived).not.toContain("filter");
    expect(grantsOf(mixer(5)).arrived).toContain("filter");
  });

  it("with its channel fader at 2e4", () => {
    const s = mixer();
    expect(channelFaders(s).map(faderKey)).toContain("filter");
    expect(costOf(s, { kind: "channel", type: "filter" }).toNumber()).toBe(20000);
  });

  it("is refused before it arrives", () => {
    const s = mixer(3);
    expect(applyIn(s, { type: "placeModule", module: "filter", cell: SHALE }).ok).toBe(false);
  });
});

describe("a Filter facing a wall", () => {
  it("facing the Pressure ×2 Basalt, the Basalt presses on nothing, while the other Basalt still counts", () => {
    const s = mixer();
    place(s, "sine", O);
    expect(oscillatorAt(s, O).pressure.toNumber()).toBeCloseTo(0.24, 12);
    place(s, "filter", SHALE);
    turn(s, SHALE, -1);
    expect(oscillatorAt(s, O).pressure.toNumber()).toBeCloseTo(0.08, 12);
    expect(wallRateAt(s.game.rates, BASALT_X2)).toMatchObject({ pressed: 0, filtered: true });
    expect(wallRateAt(s.game.rates, BASALT)).toMatchObject({ pressed: 1, filtered: false });
  });

  it("reads the wall it faces and how many it relieves", () => {
    const s = filtered();
    expect(filterAt(s, SHALE)).toMatchObject({ role: "filter", module: "filter", facing: 5, faces: BASALT_X2, facesWall: true, relieved: 1 });
  });

  it("leaves the wall's HP, regen and full HP unchanged", () => {
    const s = mixer();
    place(s, "sine", O);
    const before = wallRateAt(s.game.rates, BASALT_X2);
    place(s, "filter", SHALE);
    turn(s, SHALE, -1);
    const after = wallRateAt(s.game.rates, BASALT_X2);
    expect(after.full.toNumber()).toBe(before.full.toNumber());
    expect(after.regen.toNumber()).toBe(before.regen.toNumber());
    expect(after.damage.toNumber()).toBe(0);
    expect(after.pressure).toBe(before.pressure);
    begin(s, null, 0);
    const hp = wallHp(s.game.board, BASALT_X2).toNumber();
    advanceIn(s, 600, "flow");
    expect(wallHp(s.game.board, BASALT_X2).toNumber()).toBe(hp);
  });
});

describe("a Filter facing no wall", () => {
  it("facing an open cell, does nothing", () => {
    const s = mixer();
    place(s, "sine", O);
    const before = oscillatorAt(s, O).rate.toNumber();
    // (1,0) turned SW faces (0,1), an opening cell.
    place(s, "filter", E);
    turn(s, E, 3);
    expect(filterAt(s, E)).toMatchObject({ facesWall: false, relieved: 0 });
    expect(oscillatorAt(s, O).rate.toNumber()).toBe(before);
    expect(wallRateAt(s.game.rates, BASALT_X2)).toMatchObject({ pressed: 1, filtered: false });
  });
});

describe("the Filter's channel fader", () => {
  it("raises only the oscillators it relieves", () => {
    const s = filtered();
    s.game.console.channels.filter = 1;
    // A Triangle on (1,0) borders no Basalt.
    place(s, "triangle", E);
    expect(oscillatorAt(s, O).faders.toNumber()).toBeCloseTo(1.1, 12);
    expect(oscillatorAt(s, E).faders.toNumber()).toBe(1);
  });

  it("two Filters on one oscillator give the higher multiplier, never a product", () => {
    const s = filtered();
    s.game.console.channels.filter = 1;
    // (1,−1) turned NW faces the plain Basalt (0,−1).
    place(s, "filter", NE);
    turn(s, NE, 4);
    expect(oscillatorAt(s, O).pressure.toNumber()).toBe(0);
    expect(oscillatorAt(s, O).faders.toNumber()).toBeCloseTo(1.1, 12);
  });
});

describe("the Effects entry", () => {
  it("gains the Filter's line when it arrives", () => {
    const line = "Filter · the wall it faces presses on nothing";
    // A placement commits, which reveals the entry Mixer opened.
    const effects = (hours: number) => {
      const s = mixer(hours);
      place(s, "sine", O);
      return entriesOf(s).find((e) => e.id === "effects")!.lines;
    };
    expect(effects(3)).not.toContain(line);
    expect(effects(5)).toContain(line);
  });
});

describe("a saved Filter", () => {
  it("keeps its facing through a round trip", () => {
    const s = deserialize(serialize(filtered(), 1_000)).state!;
    expect(filterAt(s, SHALE)).toMatchObject({ facing: 5, facesWall: true, relieved: 1 });
  });
});

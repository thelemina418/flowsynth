import { describe, expect, it } from "vitest";
import { applyIn, begin, fresh, giveHabit, giveOscillators, openRoadie, ownCells } from "./fixtures";
import { channelFaders, costOf, faderKey } from "./console";
import { entriesOf } from "./encyclopedia";
import { grantsOf } from "./levels";
import { deserialize, serialize } from "./save";
import { SCHIST_CELL } from "./map";
import { wallRateAt } from "./rates";
import type { Cell } from "./hex";
import type { EchoRate, GameState, ModuleType, StrikeRate } from "./types";

// The Delay (spec chunk 07, issue #69), through the GameState seam: a
// faced Effect that copies the modulator behind it (opposite its facing)
// onto the cell 2 steps ahead of it, × its channel × the Effects bus, on
// top of the modulator's own deliveries. Copies are never sources.

const HOUR = 3600;
const O = { q: 0, r: 0 };
const NE = { q: 1, r: -1 };
const SHALE = { q: -1, r: 1 };
// Two steps NE of the centre: a ring-2 Flint, owned here as an open cell.
const AHEAD = { q: 2, r: -2 };

function must(s: GameState, action: Parameters<typeof applyIn>[1]): void {
  const done = applyIn(s, action);
  if (!done.ok) throw new Error(`fixture ${action.type} failed: ${done.reason}`);
}

function place(s: GameState, module: ModuleType, cell: Cell): void {
  must(s, { type: "placeModule", module, cell });
}

const same = (a: Cell, b: Cell) => a.q === b.q && a.r === b.r;
const oscillatorAt = (s: GameState, cell: Cell) => s.game.rates.oscillators.find((o) => same(o.cell, cell))!;
const echoAt = (s: GameState, cell: Cell) => s.game.rates.effects.find((e) => same(e.cell, cell)) as EchoRate;

// Mixer open (the marked Schist owned), at `hours` on the class: Lv 2
// (1.5 h) brings the Delay and allows 2 Effects.
function mixer(hours = 1.5, own: Cell[] = []): GameState {
  const s = fresh();
  ownCells(s, [SCHIST_CELL, ...own]);
  s.game.openClasses.push("mixer");
  s.records.classCredit.mixer = hours * HOUR;
  giveOscillators(s, { allowance: 3 });
  return s;
}

describe("the Delay arrives", () => {
  it("not before Mixer Lv 2", () => {
    const s = mixer(0.5);
    expect(grantsOf(s).arrived).not.toContain("delay");
    expect(applyIn(s, { type: "placeModule", module: "delay", cell: O }).ok).toBe(false);
  });

  it("at Mixer Lv 2, with its channel fader at 2e4", () => {
    const s = mixer(1.5);
    expect(grantsOf(s).arrived).toContain("delay");
    expect(channelFaders(s).map(faderKey)).toContain("delay");
    expect(costOf(s, { kind: "channel", type: "delay" }).toNumber()).toBe(20000);
  });

  it("with its line in the Effects entry, absent before", () => {
    const line = "Delay · copies the modulator behind it 2 cells ahead";
    // Mixer's opening reveals the entry (mixer.test.ts); the fixture
    // opens it by hand, so it reveals it by hand too.
    const effects = (s: GameState) => {
      s.game.encyclopedia.revealed.push("effects");
      return entriesOf(s).find((e) => e.id === "effects")!.lines;
    };
    expect(effects(mixer(0.5))).not.toContain(line);
    expect(effects(mixer(1.5))).toContain(line);
  });
});

describe("a Delay relays the modulator behind it", () => {
  // A Flywheel on Shale (−1,1) facing NE reaches the centre and (1,−1);
  // a Delay at the centre facing NE has the Flywheel behind it and lands
  // on (2,−2).
  function relay(setup: (s: GameState) => void = () => {}): GameState {
    const s = mixer(1.5, [SHALE, AHEAD]);
    setup(s);
    place(s, "flywheel", SHALE);
    place(s, "sine", NE);
    place(s, "sine", AHEAD);
    place(s, "delay", O);
    return s;
  }

  it("lands the Flywheel's full output 2 cells ahead, and its own reach still delivers", () => {
    const s = relay();
    expect(oscillatorAt(s, AHEAD).chargeReceived.toNumber()).toBeCloseTo(1, 12);
    expect(oscillatorAt(s, NE).chargeReceived.toNumber()).toBeCloseTo(1, 12);
    const echo = echoAt(s, O);
    expect(echo.role).toBe("echo");
    expect(echo.source).toEqual(SHALE);
    expect(echo.from).toBe("flywheel");
    expect(echo.landing).toEqual(AHEAD);
    expect(echo.holds).toBe("sine");
    expect(echo.copy.toNumber()).toBeCloseTo(1, 12);
  });

  it("its copy rises with its channel and the Effects bus", () => {
    const s = relay((s) => {
      s.game.console.channels.delay = 1;
      s.game.console.buses.effect = 1;
    });
    expect(echoAt(s, O).copy.toNumber()).toBeCloseTo(1.1 * 1.05, 12);
    expect(oscillatorAt(s, AHEAD).chargeReceived.toNumber()).toBeCloseTo(1.1 * 1.05, 12);
  });

  it("turned off the line, it has nothing behind and copies nothing", () => {
    const s = relay();
    must(s, { type: "rotateModule", cell: O, turn: "clockwise" });
    const echo = echoAt(s, O);
    expect(echo.facing).toBe(1);
    expect(echo.from).toBeNull();
    expect(echo.copy.toNumber()).toBe(0);
    expect(oscillatorAt(s, AHEAD).chargeReceived.toNumber()).toBe(0);
  });

  it("a non-modulator behind gives no copy", () => {
    const s = mixer(1.5, [SHALE, AHEAD]);
    place(s, "sine", SHALE);
    place(s, "sine", AHEAD);
    place(s, "delay", O);
    expect(echoAt(s, O).from).toBeNull();
    expect(oscillatorAt(s, AHEAD).chargeReceived.toNumber()).toBe(0);
  });

  it("a Delay behind a Delay copies nothing", () => {
    // A Flywheel on (−2,2) facing NE; a Delay on Shale facing NE copies it
    // onto (1,−1); a second Delay at the centre has only that Delay behind.
    const FAR = { q: -2, r: 2 };
    const s = mixer(1.5, [SHALE, FAR, AHEAD]);
    place(s, "flywheel", FAR);
    place(s, "sine", NE);
    place(s, "sine", AHEAD);
    place(s, "delay", SHALE);
    place(s, "delay", O);
    expect(echoAt(s, SHALE).copy.toNumber()).toBeCloseTo(1, 12);
    expect(oscillatorAt(s, NE).chargeReceived.toNumber()).toBeCloseTo(1, 12);
    expect(echoAt(s, O).from).toBeNull();
    expect(oscillatorAt(s, AHEAD).chargeReceived.toNumber()).toBe(0);
  });

  it("makes no ν itself", () => {
    const s = mixer();
    place(s, "delay", O);
    expect(s.game.rates.total.toNumber()).toBe(0);
  });
});

describe("a Delay's copy onto a wall", () => {
  const turn = (s: GameState, cell: Cell, times: number, way: "clockwise" | "counterclockwise") => {
    for (let i = 0; i < times; i++) must(s, { type: "rotateModule", cell, turn: way });
  };

  it("damages Shale at 1:1", () => {
    // A Flywheel on (2,−2); a Delay on (1,−1) turned SW lands on Shale.
    const s = mixer(1.5, [AHEAD]);
    place(s, "flywheel", AHEAD);
    place(s, "delay", NE);
    turn(s, NE, 3, "clockwise");
    expect(echoAt(s, NE).landing).toEqual(SHALE);
    expect(echoAt(s, NE).holds).toBe("wall");
    const shale = s.game.rates.walls.find((w) => same(w.cell, SHALE))!;
    expect(shale.damage.toNumber()).toBeCloseTo(1, 12);
  });

  it("deals nothing to an `Only Arm damage` wall", () => {
    // A Flywheel on (0,1); a Delay at the centre turned N lands on the
    // marked Flint (0,−2).
    const SE = { q: 0, r: 1 };
    const s = mixer(1.5);
    place(s, "flywheel", SE);
    place(s, "delay", O);
    turn(s, O, 1, "counterclockwise");
    expect(echoAt(s, O).landing).toEqual({ q: 0, r: -2 });
    expect(echoAt(s, O).from).toBe("flywheel");
    expect(s.game.rates.walls.some((w) => same(w.cell, { q: 0, r: -2 }))).toBe(false);
  });
});

describe("a Delay's copy onto a Blade", () => {
  it("is charge the Blade strikes with", () => {
    // A Flywheel on (−2,2) facing NE; a Delay on Shale facing NE lands on
    // (1,−1), where a Blade faces the Flint (2,−2).
    const FAR = { q: -2, r: 2 };
    const s = mixer(1.5, [SHALE, FAR]);
    openRoadie(s);
    place(s, "flywheel", FAR);
    place(s, "delay", SHALE);
    place(s, "blade", NE);
    const blade = s.game.rates.arms[0] as StrikeRate;
    expect(blade.chargeReceived.toNumber()).toBeCloseTo(1, 12);
    expect(blade.damage.toNumber()).toBeCloseTo(10, 12);
  });
});

describe("a Delay's copy onto a Maul", () => {
  it("is charge the Maul strikes with at 25 ×, halving the faced wall's regen", () => {
    // The Blade case's layout with a Maul (Roadie Lv 5, issues #74, #81) on
    // (1,−1) facing the Flint (2,−2).
    const FAR = { q: -2, r: 2 };
    const FLINT = { q: 2, r: -2 };
    const s = mixer(1.5, [SHALE, FAR]);
    openRoadie(s);
    s.records.classCredit.roadie = 12 * HOUR;
    const unstruck = wallRateAt(s.game.rates, FLINT).regen;
    place(s, "flywheel", FAR);
    place(s, "delay", SHALE);
    place(s, "maul", NE);
    const maul = s.game.rates.arms.find((a) => same(a.cell, NE)) as StrikeRate;
    expect(maul.chargeReceived.toNumber()).toBeCloseTo(1, 12);
    expect(maul.damage.toNumber()).toBeCloseTo(25, 12);
    expect(maul.halves).toBe(true);
    const flint = wallRateAt(s.game.rates, FLINT);
    expect(flint.damage.toNumber()).toBeCloseTo(25, 12);
    expect(flint.regen.toNumber()).toBeCloseTo(unstruck.toNumber() / 2, 12);
  });
});

describe("a saved Delay", () => {
  it("keeps its facing and its copy", () => {
    const s = mixer(1.5, [SHALE, AHEAD]);
    place(s, "flywheel", SHALE);
    place(s, "sine", AHEAD);
    place(s, "delay", O);
    must(s, { type: "rotateModule", cell: O, turn: "clockwise" });
    must(s, { type: "rotateModule", cell: O, turn: "counterclockwise" });
    const loaded = deserialize(serialize(s, 1_000)).state!;
    expect(loaded.game.board.placements.find((p) => p.module === "delay")).toEqual({ cell: O, module: "delay", facing: 0 });
    expect(echoAt(loaded, O).copy.toNumber()).toBeCloseTo(1, 12);
  });
});

describe("rotating a Delay", () => {
  it("is refused outside upgrade mode", () => {
    const s = mixer();
    place(s, "delay", O);
    giveHabit(s, "Piano");
    begin(s, null, 0);
    expect(applyIn(s, { type: "rotateModule", cell: O, turn: "clockwise" }).ok).toBe(false);
    expect(echoAt(s, O).facing).toBe(0);
  });
});

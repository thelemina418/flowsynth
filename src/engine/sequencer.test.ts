import { describe, expect, it } from "vitest";
import { apply, type Action } from "./apply";
import { applyIn, begin, fresh, giveHabit, giveOscillators, giveProducer, openRoadie, ownCells } from "./fixtures";
import { arrivalOf, grantsOf } from "./levels";
import { channelFaders } from "./console";
import { cloneState } from "./state";
import { entriesOf, revealEntries } from "./encyclopedia";
import type { Cell } from "./hex";
import type { GameState, ModuleType } from "./types";

// The Sequencer (spec chunk 08, issue #96), through the GameState seam:
// a faced modulator whose reach is its whole facing line, out to the
// arc's edge, stopping at the first wall, which takes nothing.

const HOUR = 3600;
const O = { q: 0, r: 0 };
const E = { q: 1, r: 0 };
const SE = { q: 0, r: 1 };
// The ring-1 Basalt west of the centre, owned so the line can start there.
const W = { q: -1, r: 0 };
const FLINT = { q: 2, r: 0 };
const BEYOND = { q: 3, r: 0 };
// Facing 1 (SE) is the +q direction: (−1,0) → (0,0) → (1,0) → (2,0).
const ALONG = 1;

function must(s: GameState, action: Action): void {
  const done = applyIn(s, action);
  if (!done.ok) throw new Error(`fixture ${action.type} failed: ${done.reason}`);
}

function place(s: GameState, module: ModuleType, cell: Cell, facing = 0): void {
  must(s, { type: "placeModule", module, cell });
  for (let i = 0; i < facing; i++) must(s, { type: "rotateModule", cell, turn: "clockwise" });
}

// The Sequencer arrived, oscillator and arm room, and an empty board.
function ready(): GameState {
  const s = fresh();
  giveProducer(s, { arrive: ["sequencer"] });
  giveOscillators(s, { allowance: 3 });
  openRoadie(s);
  ownCells(s, [W]);
  for (const p of [...s.game.board.placements]) must(s, { type: "removeModule", cell: p.cell });
  return s;
}

function sequencer(s: GameState) {
  const rate = s.game.rates.modulators.find((m) => m.module === "sequencer");
  if (!rate) throw new Error("no Sequencer on the board");
  return rate;
}

function key(cell: Cell): string {
  return `${cell.q},${cell.r}`;
}

describe("the Sequencer arrives alongside Producer Lv 9's grant", () => {
  it("at 30 credited Producer hours, moving no allowance", () => {
    expect(arrivalOf("sequencer")).toEqual({ habitClass: "producer", level: 9, hours: 30 });
    const s = fresh();
    const at = (hours: number) => {
      s.records.classCredit.producer = hours * HOUR;
      return grantsOf(s);
    };
    const before = at(29.9);
    const after = at(30);
    expect(before.arrived).not.toContain("sequencer");
    expect(after.arrived).toContain("sequencer");
    expect(after.allowance.modulator).toBe(before.allowance.modulator);
    expect(after.cableAllowance).toBe(before.cableAllowance + 1);
  });

  it("brings its channel fader", () => {
    const types = channelFaders(ready()).map((f) => (f.kind === "channel" ? f.type : null));
    expect(types).toContain("sequencer");
  });
});

describe("the Sequencer's line", () => {
  it("delivers its full output to each oscillator and striking Arm on it, and stops at the first wall without damaging it", () => {
    const s = ready();
    place(s, "sequencer", W, ALONG);
    place(s, "sine", O);
    place(s, "blade", E);
    const seq = sequencer(s);
    expect(seq.output.toNumber()).toBe(4);
    expect(seq.deliveries.map((d) => `${key(d.cell)}:${d.holds}`)).toEqual(["0,0:sine", "1,0:blade", "2,0:wall"]);
    const sine = s.game.rates.oscillators.find((o) => key(o.cell) === key(O))!;
    expect(sine.chargeReceived.toNumber()).toBe(4);
    const blade = s.game.rates.arms.find((a) => key(a.cell) === key(E))!;
    expect(blade.role === "strike" && blade.chargeReceived.toNumber()).toBe(4);
    // The Blade strikes the Schist it faces; the Flint at the line's end
    // takes nothing from the line.
    expect(s.game.rates.walls.find((w) => key(w.cell) === key(FLINT))?.damage.toNumber() ?? 0).toBe(0);
  });

  it("reaches nothing past the first wall", () => {
    const s = ready();
    ownCells(s, [BEYOND]);
    place(s, "sequencer", W, ALONG);
    place(s, "sine", BEYOND);
    expect(sequencer(s).deliveries.map((d) => key(d.cell))).toEqual(["0,0", "1,0", "2,0"]);
    const beyond = s.game.rates.oscillators.find((o) => key(o.cell) === key(BEYOND))!;
    expect(beyond.chargeReceived.toNumber()).toBe(0);
  });

  it("runs out to the arc's edge when no wall stands in the line", () => {
    const s = ready();
    ownCells(s, [FLINT]);
    place(s, "sequencer", W, ALONG);
    place(s, "sine", FLINT);
    // In Sketch the arc's radius is 2: (3,0) is dark, so the line ends at (2,0).
    expect(sequencer(s).deliveries.map((d) => `${key(d.cell)}:${d.holds}`)).toEqual(["0,0:empty", "1,0:empty", "2,0:sine"]);
  });
});

describe("turning the Sequencer", () => {
  it("changes the line", () => {
    const s = ready();
    place(s, "sequencer", O);
    // Facing NE from the centre: (1,−1) open, then (2,−2), a Flint.
    expect(sequencer(s).deliveries.map((d) => `${key(d.cell)}:${d.holds}`)).toEqual(["1,-1:empty", "2,-2:wall"]);
    must(s, { type: "rotateModule", cell: O, turn: "clockwise" });
    expect(sequencer(s).deliveries.map((d) => `${key(d.cell)}:${d.holds}`)).toEqual(["1,0:empty", "2,0:wall"]);
    must(s, { type: "rotateModule", cell: O, turn: "clockwise" });
    expect(sequencer(s).deliveries.map((d) => key(d.cell))).toEqual([key(SE), "0,2"]);
  });

  it("is refused outside upgrade mode", () => {
    const s = ready();
    place(s, "sequencer", O);
    giveHabit(s, "Piano", "producer");
    begin(s, null, 1_000);
    const before = cloneState(s);
    const result = apply(s, { type: "rotateModule", cell: O, turn: "clockwise" });
    expect(result.ok).toBe(false);
    expect(s).toEqual(before);
  });
});

describe("the Sequencer's Encyclopedia entry", () => {
  it("is revealed when the Sequencer arrives, with one effect line", () => {
    const s = fresh();
    giveProducer(s, { cables: 3 });
    revealEntries(s);
    expect(entriesOf(s).map((e) => e.id)).not.toContain("sequencer");
    giveProducer(s, { arrive: ["sequencer"] });
    revealEntries(s);
    expect(entriesOf(s).find((e) => e.id === "sequencer")).toEqual({
      id: "sequencer",
      title: "Sequencer",
      lines: ["Output · 4 charge/s", "Line · every cell down its facing, stopping at the first wall", "Producer Lv 9"],
    });
  });
});

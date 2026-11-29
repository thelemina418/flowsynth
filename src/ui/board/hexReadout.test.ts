import { describe, expect, it } from "vitest";
import { apply } from "../../engine/apply";
import { giveOscillators, openRoadie } from "../../engine/fixtures";
import { lifetimeCells, type Cell } from "../../engine/hex";
import { D } from "../../engine/num";
import { createInitialState } from "../../engine/state";
import type { GameState, ModuleType } from "../../engine/types";
import { hexDetail } from "./hexReadout";

// The Hex detail's readout (issue #27): a pure function of the board and
// its BoardRates, so the numbers are whatever the cached rates say. At
// most five lines in `name · number · effect` form, one of them the
// effect line; only legs that exist are shown.

function laid(placements: [ModuleType, number, number][], allowance = 3): GameState {
  let s = createInitialState();
  giveOscillators(s, { allowance, arrive: ["sine", "triangle", "square", "saw", "release"] });
  for (const [module, q, r] of placements) {
    const result = apply(s, { type: "placeModule", module, cell: { q, r } });
    expect(result.ok, `${module} at ${q},${r}`).toBe(true);
    s = result.state;
  }
  return s;
}

const ACCEPTANCE: [ModuleType, number, number][] = [
  ["sine", 0, 0],
  ["triangle", 1, 0],
  ["triangle", 0, 1],
];

const T = "\u2009";
const read = (s: GameState, cell: Cell) => hexDetail(s.game.board, s.game.rates, cell);
const texts = (s: GameState, cell: Cell) => read(s, cell).map((line) => line.text);

describe("the Hex detail readout", () => {
  it("reads the acceptance layout's Triangle at ×1.75 resonance, under the opening's 34% pressure", () => {
    expect(texts(laid(ACCEPTANCE), { q: 1, r: 0 })).toEqual([
      "Triangle · Oscillator",
      "Resonating ×1 · closes Sine–Triangle",
      "1.0 ν/s base · ×1.75 resonance · −34% pressure",
      "1.15 ν/s",
    ]);
  });

  it("reads a non-resonating Sine with what it needs, its base and its pressure leg (issue #52)", () => {
    expect(texts(laid(ACCEPTANCE), { q: 0, r: 0 })).toEqual([
      "Sine · Oscillator",
      "Not resonating · needs Triangles on opposite sides",
      "1.0 ν/s base · −29% pressure",
      "0.71 ν/s",
    ]);
  });

  it("shows a faders leg on the legs line while the channel isn't ×1 (issue #58)", () => {
    let s = laid(ACCEPTANCE);
    s.game.nous = D(26);
    for (const max of [false, false]) s = apply(s, { type: "buyFader", fader: { kind: "channel", type: "sine" }, max }).state;
    expect(s.game.console.channels.sine).toBe(2);
    // 0.71 × 1.1² = 0.859…
    expect(texts(s, { q: 0, r: 0 })).toEqual([
      "Sine · Oscillator",
      "Not resonating · needs Triangles on opposite sides",
      "1.0 ν/s base · ×1.21 faders · −29% pressure",
      "0.85 ν/s",
    ]);
    // A Triangle with no channel level shows none.
    expect(texts(s, { q: 1, r: 0 }).some((t) => t.includes("faders"))).toBe(false);
  });

  it("folds the Oscillators bus into the faders leg: channel 2 and bus 1 read ×1.1² × 1.05 (issue #60)", () => {
    let s = laid(ACCEPTANCE);
    s.game.nous = D(5026);
    for (const fader of [{ kind: "channel", type: "sine" }, { kind: "channel", type: "sine" }, { kind: "bus", category: "oscillator" }] as const) {
      s = apply(s, { type: "buyFader", fader }).state;
    }
    expect(s.game.console.buses.oscillator).toBe(1);
    // 1.1² × 1.05 = 1.2705, shown to 3 figures rounded down; 0.71 × that
    // is 0.902….
    expect(texts(s, { q: 0, r: 0 }).slice(2)).toEqual(["1.0 ν/s base · ×1.27 faders · −29% pressure", "0.9 ν/s"]);
    // The Triangle has the bus alone.
    expect(texts(s, { q: 1, r: 0 })).toContain("1.0 ν/s base · ×1.75 resonance · ×1.05 faders · −34% pressure");
  });

  it("leaves the pressure leg out of an oscillator no wall presses on", () => {
    // (0,1)'s bordering walls owned, as a conquest leaves them, all but none.
    const s = createInitialState();
    for (const [q, r] of [[1, 1], [0, 2], [-1, 2], [-1, 1]]) s.game.board.open.push({ q, r });
    const placed = apply(s, { type: "placeModule", module: "sine", cell: { q: 0, r: 1 } }).state;
    expect(texts(placed, { q: 0, r: 1 })).toEqual(["Sine · Oscillator", "Not resonating · needs Triangles on opposite sides", "1.0 ν/s"]);
  });

  it("reads a wall's pressure on the modules it reduces: Shale on 2, the doubled Basalt on 1 (issue #52)", () => {
    const s = laid(ACCEPTANCE);
    expect(texts(s, { q: -1, r: 1 })).toEqual(["Shale · Wall · ring 1", "600 / 600 HP · regen 0.1/s", "Pressure 5% on 2 modules"]);
    expect(texts(s, { q: -1, r: 0 })).toEqual(["Basalt · Wall · ring 1", `6${T}000 / 6${T}000 HP · regen 1.0/s`, "Pressure ×2", "Pressure 16% on 1 module"]);
    // A modulator beside a wall isn't reduced, so it isn't counted.
    const flywheel = laid([["flywheel", 0, 0]]);
    expect(texts(flywheel, { q: -1, r: 1 })).toContain("Pressure 5%");
  });

  it("reads an empty open cell and a dark cell in one terse line each, and a dark cell names no kind", () => {
    const s = laid([]);
    expect(texts(s, { q: 1, r: -1 })).toEqual(["Open cell"]);
    expect(texts(s, { q: 3, r: 0 })).toEqual(["Dark cell · beyond this arc"]);
    expect(texts(s, { q: 0, r: -3 })).toEqual(["Dark cell · beyond this arc"]);
  });

  it("reads a full-HP Shale's static lines (issue #48)", () => {
    expect(read(laid([]), { q: -1, r: 1 })).toEqual([
      { text: "Shale · Wall · ring 1" },
      { text: "600 / 600 HP · regen 0.1/s" },
      { text: "Pressure 5%" },
    ]);
  });

  it("names a wall's modifier, and counts a doubled pressure twice", () => {
    expect(texts(laid([]), { q: -1, r: 0 })).toEqual(["Basalt · Wall · ring 1", `6${T}000 / 6${T}000 HP · regen 1.0/s`, "Pressure ×2", "Pressure 16%"]);
    // The word itself is never copy, only the modifiers' names.
    for (const cell of lifetimeCells()) expect(texts(laid([]), cell).join("\n")).not.toMatch(/modifier/i);
  });

  it("reads a Regen ×4 Gneiss's regen four times over, under its modifier's name (issue #82)", () => {
    const s = laid([]);
    s.game.board.arc = "demo";
    expect(texts(s, { q: -2, r: -1 })).toEqual(["Gneiss · Wall · ring 3", `3e7 / 3e7 HP · regen 2${T}000/s`, "Regen ×4", "Pressure 15%"]);
  });

  it("names No damage from beside it on its Gneiss, under its plain regen (issue #83)", () => {
    const s = laid([]);
    s.game.board.arc = "demo";
    expect(texts(s, { q: -3, r: 1 })).toEqual(["Gneiss · Wall · ring 3", "3e7 / 3e7 HP · regen 500.0/s", "No damage from beside it", "Pressure 15%"]);
  });

  it("reads what beside a No damage from beside it wall deals: nothing (issue #83)", () => {
    let s = createInitialState();
    openRoadie(s);
    s.game.board.arc = "demo";
    s.records.classCredit.producer = 17 * 3600;
    s.game.board.open.push({ q: -2, r: 1 });
    const steps: Parameters<typeof apply>[1][] = [
      { type: "placeModule", module: "flywheel", cell: { q: -2, r: 1 } },
      { type: "patchCable", cable: "inverter", source: { q: -2, r: 1 }, target: { q: -3, r: 1 } },
    ];
    for (const step of steps) {
      const result = apply(s, step);
      expect(result.ok, result.reason).toBe(true);
      s = result.state;
    }
    expect(texts(s, { q: -2, r: 1 })).toEqual(["Flywheel · Modulator · facing NE", "2.7 charge/s · Inverter → Gneiss · 0.0/s"]);
    expect(texts(s, { q: -3, r: 1 })).not.toContainEqual(expect.stringMatching(/^Taking/));
  });

  it("names No cables on its Gneiss, under its plain regen (issue #84)", () => {
    const s = laid([]);
    s.game.board.arc = "demo";
    expect(texts(s, { q: 2, r: -3 })).toEqual(["Gneiss · Wall · ring 3", "3e7 / 3e7 HP · regen 500.0/s", "No cables", "Pressure 15%"]);
  });

  it("reads a Twinned Gneiss's shared pool and names its twin, from either cell (issue #85)", () => {
    const s = laid([]);
    s.game.board.arc = "demo";
    expect(texts(s, { q: 3, r: -2 })).toEqual(["Gneiss · Wall · ring 3", `6e7 / 6e7 HP shared · regen 1${T}000/s`, "Twinned with Gneiss (3,-1)", "Pressure 15%"]);
    expect(texts(s, { q: 3, r: -1 })).toEqual(["Gneiss · Wall · ring 3", `6e7 / 6e7 HP shared · regen 1${T}000/s`, "Twinned with Gneiss (3,-2)", "Pressure 15%"]);
  });

  it("names Only Pulse damage on its ring-4 Granite, under its plain regen (issue #99)", () => {
    const s = laid([]);
    s.game.board.arc = "record";
    expect(texts(s, { q: 1, r: 3 })).toEqual(["Granite · Wall · ring 4", "1e18 / 1e18 HP · regen 1e13/s", "Only Pulse damage", "Pressure 25%"]);
  });

  it("names Only in breathers on its ring-4 Quartz, and reads what a Blade deals it as breather damage, never as flow damage (issue #99)", () => {
    let s = createInitialState();
    openRoadie(s);
    s.game.board.arc = "record";
    s.records.classCredit.producer = 4 * 3600;
    s.game.board.open.push({ q: -3, r: 2 }, { q: -2, r: 2 });
    expect(texts(s, { q: -4, r: 2 })).toEqual(["Quartz · Wall · ring 4", "1e150 / 1e150 HP · regen 1e145/s", "Only in breathers", "Pressure 30%"]);
    const steps: Parameters<typeof apply>[1][] = [
      { type: "placeModule", module: "blade", cell: { q: -3, r: 2 } },
      ...Array.from({ length: 4 }, () => ({ type: "rotateModule", cell: { q: -3, r: 2 }, turn: "clockwise" }) as const),
      { type: "placeModule", module: "flywheel", cell: { q: -2, r: 2 } },
      { type: "patchCable", cable: "patch", source: { q: -2, r: 2 }, target: { q: -3, r: 2 } },
    ];
    for (const step of steps) {
      const result = apply(s, step);
      expect(result.ok, result.reason).toBe(true);
      s = result.state;
    }
    const lines = read(s, { q: -4, r: 2 });
    expect(lines.map((l) => l.text)).not.toContainEqual(expect.stringMatching(/^Taking/));
    // A Flywheel at Producer 4 h puts out 1.4 charge/s; a Blade deals 10
    // per charge, 14/s, doubled in a breather.
    expect(lines.at(-1)).toEqual({ text: "In breathers · taking 28.0/s", effect: true });
  });

  it("names One source counts on its ring-4 Corundum, and reads the largest source it takes among how many (issue #100)", () => {
    let s = createInitialState();
    s.game.board.arc = "record";
    expect(texts(s, { q: -4, r: 0 })).toEqual(["Corundum · Wall · ring 4", "1e280 / 1e280 HP · regen 1e275/s", "One source counts", "Pressure 40%"]);
    openRoadie(s);
    s.records.classCredit.producer = 4 * 3600;
    // Another Corundum owned (the burst's +1 cable), the Obsidian (−3,0)
    // beside this one, and the Schist (−2,0) and Quartz (−2,−2) behind.
    s.game.board.open.push({ q: 4, r: 0 }, { q: -3, r: 0 }, { q: -2, r: 0 }, { q: -2, r: -2 });
    const steps: Parameters<typeof apply>[1][] = [
      { type: "placeModule", module: "blade", cell: { q: -3, r: 0 } },
      ...Array.from({ length: 4 }, () => ({ type: "rotateModule", cell: { q: -3, r: 0 }, turn: "clockwise" }) as const),
      { type: "placeModule", module: "flywheel", cell: { q: -2, r: 0 } },
      { type: "patchCable", cable: "patch", source: { q: -2, r: 0 }, target: { q: -3, r: 0 } },
      { type: "placeModule", module: "flywheel", cell: { q: -2, r: -2 } },
      { type: "patchCable", cable: "patch", source: { q: -2, r: -2 }, target: { q: -4, r: 0 } },
    ];
    for (const step of steps) {
      const result = apply(s, step);
      expect(result.ok, result.reason).toBe(true);
      s = result.state;
    }
    // The Blade's 14/s counts; the Patch's 1.4/s doesn't.
    expect(read(s, { q: -4, r: 0 }).at(-1)).toEqual({ text: "Taking 14.0/s · largest of 2", effect: true });
  });

  it("names Pressure reaches 2 on its ring-4 Granite, and counts the module two cells off it presses on (issue #100)", () => {
    let s = createInitialState();
    s.game.board.arc = "record";
    // The Flint (−1,−1) and its ring of neighbours owned: only the
    // Granite's reach, through the Gneiss (−1,−2), presses on it.
    s.game.board.open.push({ q: -1, r: -1 }, { q: -1, r: -2 }, { q: 0, r: -2 }, { q: 0, r: -1 }, { q: -1, r: 0 }, { q: -2, r: 0 }, { q: -2, r: -1 });
    for (const p of [...s.game.board.placements]) s = apply(s, { type: "removeModule", cell: p.cell }).state;
    const result = apply(s, { type: "placeModule", module: "sine", cell: { q: -1, r: -1 } });
    expect(result.ok, result.reason).toBe(true);
    s = result.state;
    expect(texts(s, { q: -1, r: -3 })).toEqual(["Granite · Wall · ring 4", "1e18 / 1e18 HP · regen 1e13/s", "Pressure reaches 2", "Pressure 25% on 1 module"]);
  });

  it("names the class a marked wall opens", () => {
    expect(texts(laid([]), { q: 0, r: -2 })).toEqual(["Flint · Wall · ring 2 · opens Roadie", `60${T}000 / 60${T}000 HP · regen 10.0/s`, "Only Arm damage", "Pressure 10%"]);
    expect(texts(laid([]), { q: -2, r: 1 })).toEqual(["Schist · Wall · ring 2 · opens Mixer", "3e6 / 3e6 HP · regen 15.0/s", "Pressure 12%"]);
  });

  it("adds the damage a patched wall takes as its effect line", () => {
    const s = laid([["flywheel", 0, 0]]);
    const done = apply(s, { type: "patchCable", cable: "patch", source: { q: 0, r: 0 }, target: { q: -1, r: 1 } });
    expect(read(done.state, { q: -1, r: 1 })).toEqual([
      { text: "Shale · Wall · ring 1" },
      { text: "600 / 600 HP · regen 0.1/s" },
      { text: "Pressure 5%" },
      { text: "Taking 1.0/s", effect: true },
    ]);
  });

  it("reads the spec's wall detail: Shale at 412 / 600 HP, pressing on 2 oscillators, taking 1.4/s (spec chunk 05)", () => {
    // Two Sines beside Shale, and a Flywheel at 4 h of Producer credit
    // (1.0 + 0.1 × 4 charge/s) patched into it from across the opening.
    const s = laid([["sine", 0, 0], ["sine", 0, 1]]);
    s.game.board.walls.push({ cell: { q: -1, r: 1 }, hp: D(412) });
    s.records.classCredit.producer = 4 * 3600;
    const placed = apply(s, { type: "placeModule", module: "flywheel", cell: { q: 1, r: 0 } });
    expect(placed.ok, placed.reason).toBe(true);
    const done = apply(placed.state, { type: "patchCable", cable: "patch", source: { q: 1, r: 0 }, target: { q: -1, r: 1 } });
    expect(done.ok, done.reason).toBe(true);
    expect(read(done.state, { q: -1, r: 1 })).toEqual([
      { text: "Shale · Wall · ring 1" },
      { text: "412 / 600 HP · regen 0.1/s" },
      { text: "Pressure 5% on 2 modules" },
      { text: "Taking 1.4/s", effect: true },
    ]);
  });

  it("rounds a wall's HP up, so it reads 0 only at the conquest", () => {
    const s = laid([]);
    s.game.board.walls.push({ cell: { q: -1, r: 1 }, hp: D(0.4) });
    expect(texts(s, { q: -1, r: 1 })[1]).toBe("1 / 600 HP · regen 0.1/s");
    s.game.board.walls[0]!.hp = D(411.2);
    expect(texts(s, { q: -1, r: 1 })[1]).toBe("412 / 600 HP · regen 0.1/s");
  });

  it("reads a Release as making nothing in flow", () => {
    // Its pressure still shows: breather rates take it (issue #52).
    expect(texts(laid([["release", 0, 0]]), { q: 0, r: 0 })).toEqual(["Release · Oscillator", "No resonance pattern", "0.0 ν/s base · −29% pressure", "0.0 ν/s"]);
  });

  it("keeps every cell kind to five lines with at most one effect line, and no charge leg or fader leg on a module", () => {
    const s = laid(ACCEPTANCE);
    const cells: Cell[] = [
      { q: 1, r: 0 },
      { q: 0, r: 0 },
      { q: -1, r: 1 },
      { q: 0, r: -2 },
      { q: -1, r: 0 },
      { q: 1, r: -1 },
      { q: 3, r: 0 },
    ];
    for (const cell of cells) {
      const lines = read(s, cell);
      expect(lines.length).toBeGreaterThanOrEqual(1);
      expect(lines.length).toBeLessThanOrEqual(5);
      expect(lines.filter((l) => l.effect).length).toBeLessThanOrEqual(1);
      if (s.game.board.open.some((o) => o.q === cell.q && o.r === cell.r)) expect(lines.map((l) => l.text).join("\n")).not.toMatch(/charge|fader/i);
    }
  });
});

describe("a patched modulator's readout (issue #33)", () => {
  function patched(target: Cell): GameState {
    const s = laid([["flywheel", 0, 0], ["triangle", 0, 1]]);
    const result = apply(s, { type: "patchCable", cable: "patch", source: { q: 0, r: 0 }, target });
    expect(result.ok, result.reason).toBe(true);
    return result.state;
  }

  it("names the Patch's target in place of the reach", () => {
    expect(texts(patched({ q: 0, r: 1 }), { q: 0, r: 0 })).toEqual(["Flywheel · Modulator · facing NE", "1.0 charge/s · patched → Triangle"]);
  });

  it("names an empty target as an open cell", () => {
    expect(texts(patched({ q: 1, r: 0 }), { q: 0, r: 0 })).toEqual(["Flywheel · Modulator · facing NE", "1.0 charge/s · patched → Open cell"]);
  });
});

// Channel levels in the Arm and modulator lines (issue #59): the Hex
// detail reads the multiplied figures from the cached rates.
describe("the multiplied figures in the Hex detail (issue #59)", () => {
  // A Blade on the centre turned to NW (Basalt (−1,0)), fed through a
  // Patch by a Flywheel on (0,1) at 1.4 charge/s (4 credited Producer
  // hours), with these channel levels.
  function fedBlade(levels: Partial<Record<ModuleType, number>>): GameState {
    let s = createInitialState();
    openRoadie(s);
    s.game.console.channels = { ...levels };
    s.records.classCredit.producer = 4 * 3600;
    const steps: Parameters<typeof apply>[1][] = [
      { type: "placeModule", module: "blade", cell: { q: 0, r: 0 } },
      ...Array.from({ length: 4 }, () => ({ type: "rotateModule", cell: { q: 0, r: 0 }, turn: "clockwise" }) as const),
      { type: "placeModule", module: "flywheel", cell: { q: 0, r: 1 } },
      { type: "patchCable", cable: "patch", source: { q: 0, r: 1 }, target: { q: 0, r: 0 } },
    ];
    for (const step of steps) {
      const result = apply(s, step);
      expect(result.ok, result.reason).toBe(true);
      s = result.state;
    }
    return s;
  }

  it("a Blade at channel level 1 reads 1.4 × 10 × 1.1 = 15.4/s → Basalt", () => {
    expect(texts(fedBlade({ blade: 1 }), { q: 0, r: 0 })).toEqual(["Blade · Arm · facing NW", "1.4 charge/s received", "Blade · 15.4/s → Basalt"]);
  });

  it("a Flywheel at channel level 1 reads 1.4 × 1.1 = 1.54 charge/s, and the Blade receives it", () => {
    const s = fedBlade({ flywheel: 1 });
    expect(texts(s, { q: 0, r: 1 })).toEqual(["Flywheel · Modulator · facing NE", "1.54 charge/s · patched → Blade"]);
    expect(texts(s, { q: 0, r: 0 })).toEqual(["Blade · Arm · facing NW", "1.54 charge/s received", "Blade · 15.4/s → Basalt"]);
  });
});

// The Striker and the Pulse (issue #73): one `name · damage/s → wall`
// effect line, or `→ N walls` for a Pulse striking several.
describe("the Hex detail of a Striker and a Pulse (issue #73)", () => {
  // Roadie at 5 h (both arrived) and Producer at 4 h (a Flywheel makes
  // 1.4 charge/s), then these steps.
  function armed(steps: Parameters<typeof apply>[1][]): GameState {
    let s = createInitialState();
    openRoadie(s);
    s.records.classCredit.roadie = 5 * 3600;
    s.records.classCredit.producer = 4 * 3600;
    for (const step of steps) {
      const result = apply(s, step);
      expect(result.ok, result.reason).toBe(true);
      s = result.state;
    }
    return s;
  }
  const turns = (cell: Cell, n: number) => Array.from({ length: n }, () => ({ type: "rotateModule", cell, turn: "clockwise" }) as const);
  const O = { q: 0, r: 0 };
  const SE = { q: 0, r: 1 };
  const N = { q: 0, r: -1 };

  it("a Striker fed by a bordering Flywheel reads 1.4 × 6 = 8.4/s → Basalt", () => {
    const s = armed([{ type: "placeModule", module: "striker", cell: O }, ...turns(O, 4), { type: "placeModule", module: "flywheel", cell: SE }]);
    expect(read(s, O)).toEqual([
      { text: "Striker · Arm · facing NW" },
      { text: "1.4 charge/s received" },
      { text: "Striker · 8.4/s → Basalt", effect: true },
    ]);
  });

  it("a Striker facing an open cell reads No wall in reach", () => {
    const s = armed([{ type: "placeModule", module: "striker", cell: O }, { type: "placeModule", module: "flywheel", cell: SE }]);
    expect(texts(s, O)).toEqual(["Striker · Arm · facing NE", "1.4 charge/s received", "No wall in reach"]);
  });

  it("a Pulse bordering four walls reads the damage to each", () => {
    const s = armed([
      { type: "placeModule", module: "pulse", cell: N },
      { type: "placeModule", module: "flywheel", cell: O },
      { type: "patchCable", cable: "patch", source: O, target: N },
    ]);
    expect(texts(s, N)).toEqual(["Pulse · Arm", "1.4 charge/s received", "Pulse · 4.2/s → 4 walls"]);
  });

  it("a Pulse bordering one wall names it", () => {
    const s = armed([{ type: "placeModule", module: "pulse", cell: O }, { type: "placeModule", module: "flywheel", cell: SE }, ...turns(SE, 5)]);
    expect(texts(s, O)).toEqual(["Pulse · Arm", "1.4 charge/s received", "Pulse · 4.2/s → Basalt"]);
  });
});

// The Maul (issue #74): `Maul · damage/s → wall · regen ÷2`, and the wall
// it strikes reads its halved regen.
describe("the Hex detail of a Maul and its wall (issue #74)", () => {
  // Roadie at 12 h (the Maul has arrived) and Producer at 4 h (a Flywheel
  // makes 1.4 charge/s); a Maul on the centre facing NW onto Basalt, and a
  // Flywheel on (0,1).
  function mauled(patched: boolean): GameState {
    let s = createInitialState();
    openRoadie(s);
    s.records.classCredit.roadie = 12 * 3600;
    s.records.classCredit.producer = 4 * 3600;
    const O = { q: 0, r: 0 };
    const SE = { q: 0, r: 1 };
    const steps: Parameters<typeof apply>[1][] = [
      { type: "placeModule", module: "maul", cell: O },
      ...Array.from({ length: 4 }, () => ({ type: "rotateModule", cell: O, turn: "clockwise" }) as const),
      { type: "placeModule", module: "flywheel", cell: SE },
      ...(patched ? [{ type: "patchCable", cable: "patch", source: SE, target: O } as const] : []),
    ];
    for (const step of steps) {
      const result = apply(s, step);
      expect(result.ok, result.reason).toBe(true);
      s = result.state;
    }
    return s;
  }

  it("a fed Maul reads 25 × 1.4 = 35/s → Basalt · regen ÷2", () => {
    expect(read(mauled(true), { q: 0, r: 0 })).toEqual([
      { text: "Maul · Arm · facing NW" },
      { text: "1.4 charge/s received" },
      { text: "Maul · 35.0/s → Basalt · regen ÷2", effect: true },
    ]);
  });

  it("its wall reads the halved regen", () => {
    expect(texts(mauled(true), { q: -1, r: 0 })[1]).toBe(`6${T}000 / 6${T}000 HP · regen 0.5/s`);
  });

  it("an unfed Maul facing a wall names no halving, and its wall's regen stays whole", () => {
    const s = mauled(false);
    expect(texts(s, { q: 0, r: 0 })[2]).toBe("Maul · 0.0/s → Basalt");
    expect(texts(s, { q: -1, r: 0 })[1]).toBe(`6${T}000 / 6${T}000 HP · regen 1.0/s`);
  });
});

describe("the Hex detail of a Reverb and what it lifts (issue #68)", () => {
  // The acceptance layout, Mixer open, and a Reverb on (1,−1): it borders
  // the Sine (0,0) and the Triangle (1,0).
  function reverbed(): GameState {
    const s = laid(ACCEPTANCE);
    s.game.openClasses.push("mixer");
    const result = apply(s, { type: "placeModule", module: "reverb", cell: { q: 1, r: -1 } });
    expect(result.ok, result.reason).toBe(true);
    return result.state;
  }

  it("a Reverb reads its lift and how many modules it lifts", () => {
    expect(read(reverbed(), { q: 1, r: -1 })).toEqual([{ text: "Reverb · ×1.2 · 2 in field", effect: true }]);
  });

  it("an oscillator in its field shows a ×1.2 Reverb lift leg", () => {
    // 1 × 1.2 × (1 − 0.29) = 0.852.
    expect(texts(reverbed(), { q: 0, r: 0 })).toEqual([
      "Sine · Oscillator",
      "Not resonating · needs Triangles on opposite sides",
      "1.0 ν/s base · ×1.2 Reverb lift · −29% pressure",
      "0.85 ν/s",
    ]);
  });

  it("an oscillator offered several lifts names the strongest, and that it is the strongest of them (the stacking cap)", () => {
    let s = reverbed();
    openRoadie(s);
    s.records.classCredit.roadie = 1.5 * 3600;
    s.game.console.channels.guardPlate = 3;
    const result = apply(s, { type: "placeModule", module: "guardPlate", cell: { q: -1, r: 1 } });
    expect(result.ok, result.reason).toBe(true);
    s = result.state;
    // The Plate's ×1.331 beats the field's ×1.2; shielded, no pressure.
    expect(texts(s, { q: 0, r: 0 })).toEqual([
      "Sine · Oscillator",
      "Not resonating · needs Triangles on opposite sides",
      "1.0 ν/s base · ×1.33 Guard Plate lift (strongest of 2)",
      "1.33 ν/s",
    ]);
  });

  it("an oscillator outside it shows no lift leg", () => {
    expect(texts(reverbed(), { q: 0, r: 1 })).toEqual([
      "Triangle · Oscillator",
      "Resonating ×1 · closes Sine–Triangle",
      "1.0 ν/s base · ×1.75 resonance · −39% pressure",
      "1.06 ν/s",
    ]);
  });
});

describe("the Hex detail of a Delay (issue #69)", () => {
  // Mixer at Lv 2, Shale (−1,1), the marked Schist and (2,−2) owned. A
  // Delay at the centre facing NE, a Triangle 2 steps ahead on (2,−2),
  // and `behind` on Shale.
  function delayed(behind: ModuleType | null): GameState {
    let s = laid([]);
    s.game.board.open.push({ q: -1, r: 1 }, { q: -2, r: 1 }, { q: 2, r: -2 });
    s.game.openClasses.push("mixer");
    s.records.classCredit.mixer = 1.5 * 3600;
    const placements: [ModuleType, Cell][] = [["triangle", { q: 2, r: -2 }], ["delay", { q: 0, r: 0 }]];
    if (behind) placements.push([behind, { q: -1, r: 1 }]);
    for (const [module, cell] of placements) {
      const result = apply(s, { type: "placeModule", module, cell });
      expect(result.ok, result.reason).toBe(true);
      s = result.state;
    }
    return s;
  }

  it("relaying a Flywheel, it reads the copy and where it lands", () => {
    expect(read(delayed("flywheel"), { q: 0, r: 0 })).toEqual([{ text: "Delay · 1.0 charge/s → Triangle", effect: true }]);
  });

  it("with no modulator behind, it says so", () => {
    expect(read(delayed(null), { q: 0, r: 0 })).toEqual([{ text: "Delay · Effect · facing NE" }, { text: "No modulator behind", effect: true }]);
  });

  it("with an oscillator behind, it is idle too", () => {
    expect(read(delayed("sine"), { q: 0, r: 0 })[1]).toEqual({ text: "No modulator behind", effect: true });
  });
});

// The Lance (issue #97): `Lance · damage/s → wall, wall behind`, the two
// struck walls joined by name.
describe("the Hex detail of a Lance (issue #97)", () => {
  // Roadie at 30 h (the Lance has arrived) and Producer at 4 h; a Lance on
  // the centre facing NW onto Basalt, the Schist (−2,0) behind it, and a
  // Flywheel on (0,1) patched into it.
  function lanced(ownBehind: boolean): GameState {
    let s = createInitialState();
    openRoadie(s);
    if (ownBehind) s.game.board.open.push({ q: -2, r: 0 });
    s.records.classCredit.roadie = 30 * 3600;
    s.records.classCredit.producer = 4 * 3600;
    const O = { q: 0, r: 0 };
    const SE = { q: 0, r: 1 };
    const steps: Parameters<typeof apply>[1][] = [
      { type: "placeModule", module: "lance", cell: O },
      ...Array.from({ length: 4 }, () => ({ type: "rotateModule", cell: O, turn: "clockwise" }) as const),
      { type: "placeModule", module: "flywheel", cell: SE },
      { type: "patchCable", cable: "patch", source: SE, target: O },
    ];
    for (const step of steps) {
      const result = apply(s, step);
      expect(result.ok, result.reason).toBe(true);
      s = result.state;
    }
    return s;
  }

  it("names both walls it strikes, at 8 × 1.4 = 11.2/s each", () => {
    expect(read(lanced(false), { q: 0, r: 0 })).toEqual([
      { text: "Lance · Arm · facing NW" },
      { text: "1.4 charge/s received" },
      { text: "Lance · 11.2/s → Basalt, Schist", effect: true },
    ]);
  });

  it("with no wall behind, names the faced wall alone", () => {
    expect(texts(lanced(true), { q: 0, r: 0 })[2]).toBe("Lance · 11.2/s → Basalt");
  });
});

// Arms retarget (issue #101): in Record, a Blade on (1,−1) turned SW onto
// the open centre strikes the Flint (2,−2), the weakest wall beside it.
describe("the Hex detail of a retargeted Arm (issue #101)", () => {
  function retargeted(arc: "demo" | "record"): GameState {
    let s = createInitialState();
    openRoadie(s);
    s.game.board.arc = arc;
    s.records.classCredit.producer = 4 * 3600;
    const A = { q: 1, r: -1 };
    const O = { q: 0, r: 0 };
    const steps: Parameters<typeof apply>[1][] = [
      { type: "placeModule", module: "blade", cell: A },
      ...Array.from({ length: 3 }, () => ({ type: "rotateModule", cell: A, turn: "clockwise" }) as const),
      { type: "placeModule", module: "flywheel", cell: O },
      { type: "patchCable", cable: "patch", source: O, target: A },
    ];
    for (const step of steps) {
      const result = apply(s, step);
      expect(result.ok, result.reason).toBe(true);
      s = result.state;
    }
    return s;
  }

  it("names the wall it chose, and keeps its facing", () => {
    expect(texts(retargeted("record"), { q: 1, r: -1 })).toEqual([
      "Blade · Arm · facing SW",
      "1.4 charge/s received",
      "Blade · 14.0/s → Flint · weakest beside it",
    ]);
  });

  it("in Demo, strikes nothing", () => {
    expect(texts(retargeted("demo"), { q: 1, r: -1 })[2]).toBe("No wall in reach");
  });
});

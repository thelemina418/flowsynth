// @vitest-environment happy-dom
import { h, render } from "preact";
import { act } from "preact/test-utils";
import { afterEach, describe, expect, it } from "vitest";
import { apply } from "../../engine/apply";
import { openRoadie, ownCells } from "../../engine/fixtures";
import { createInitialState } from "../../engine/state";
import type { GameState } from "../../engine/types";
import { memorySaveStorage } from "../shared-save";
import { App } from "../shell/App";
import { Shell } from "../shell/shell";

// Arms on screen (issue #53): once Roadie opens, the tray's `Arms <n>`
// group follows the cables entry; a Blade wears the Arm category with its
// glyph and a facing pointer, turns like a Flywheel, and its Hex detail
// reads its facing, the charge it receives and the damage it deals.

let host: HTMLElement;
afterEach(() => {
  render(null, host);
  host.remove();
});

function mount(state?: GameState): Shell {
  const shell = new Shell(memorySaveStorage(), () => 5_000_000_000_000);
  shell.boot();
  host = document.createElement("main");
  document.body.append(host);
  act(() => render(h(App, { shell }), host));
  if (state) act(() => { shell.state.value = state; });
  return shell;
}

const groups = () => [...host.querySelectorAll<HTMLElement>(".tray [data-group]")].map((g) => g.getAttribute("data-group"));
const chip = (category: string) => host.querySelector<HTMLElement>(`.tray [data-chip="${category}"]`);
const entry = (name: string) => [...host.querySelectorAll<HTMLButtonElement>(".tray button[data-module]")].find((b) => b.textContent === name)!;
const cell = (key: string) => host.querySelector<SVGGElement>(`[data-cell="${key}"]`)!;
const click = (el: Element) => act(() => { el.dispatchEvent(new MouseEvent("click", { bubbles: true })); });
const press = (k: string, shiftKey = false) => act(() => { document.dispatchEvent(new KeyboardEvent("keydown", { key: k, shiftKey, bubbles: true })); });
const lines = () => [...host.querySelectorAll(".hex-detail-line")].map((l) => l.textContent);
const facing = (key: string) => cell(key).querySelector("[data-facing]")?.getAttribute("data-facing");

// A completed session behind the player, and Roadie open.
function roadie(): GameState {
  const s = createInitialState();
  s.records.sessionsCompleted = 1;
  openRoadie(s);
  return s;
}

// A Blade at the centre turned to NW (Basalt (−1,0)), fed by a Flywheel on
// (0,1) at 1.4 charge/s (4 credited Producer hours) through a Patch.
function fedBlade(turns = 4): GameState {
  let s = roadie();
  s.records.classCredit.producer = 4 * 3600;
  s = apply(s, { type: "placeModule", module: "blade", cell: { q: 0, r: 0 } }).state;
  for (let i = 0; i < turns; i++) s = apply(s, { type: "rotateModule", cell: { q: 0, r: 0 }, turn: "clockwise" }).state;
  s = apply(s, { type: "placeModule", module: "flywheel", cell: { q: 0, r: 1 } }).state;
  return apply(s, { type: "patchCable", cable: "patch", source: { q: 0, r: 1 }, target: { q: 0, r: 0 } }).state;
}

describe("the Arms tray group", () => {
  it("is absent before Roadie opens", () => {
    const s = createInitialState();
    s.records.sessionsCompleted = 1;
    mount(s);
    expect(groups()).toEqual(["oscillator", "modulator", "cable"]);
    expect(chip("arm")).toBeNull();
  });

  it("reads Arms 1 after the cables entry once Roadie opens, with the Blade", () => {
    mount(roadie());
    expect(groups()).toEqual(["oscillator", "modulator", "cable", "arm"]);
    expect(chip("arm")!.textContent).toBe("Arms 1");
    expect(entry("Blade").querySelector('svg[data-glyph="blade"]')).not.toBeNull();
  });
});

describe("the Blade's face", () => {
  it("wears the Arm category, its glyph and nameplate, and a pointer toward NE, with no jack", () => {
    mount(roadie());
    click(entry("Blade"));
    click(cell("0,0"));
    const face = cell("0,0").querySelector('[data-module="blade"]')!;
    expect(face.getAttribute("data-category")).toBe("arm");
    expect(face.querySelector('[data-glyph="blade"]')).not.toBeNull();
    expect(face.textContent).toBe("Blade");
    expect(facing("0,0")).toBe("NE");
    expect(face.querySelector("[data-jack]")).toBeNull();
    expect(chip("arm")!.textContent).toBe("Arms 0");
  });

  it("turns on a click on the picked Blade, and with R and Shift+R", () => {
    mount(roadie());
    click(entry("Blade"));
    click(cell("0,0"));
    click(cell("0,0"));
    click(cell("0,0"));
    expect(facing("0,0")).toBe("SE");
    press("r");
    expect(facing("0,0")).toBe("S");
    press("R", true);
    press("R", true);
    press("R", true);
    expect(facing("0,0")).toBe("N");
  });
});

describe("the Blade's Hex detail", () => {
  it("names its facing, the charge it receives, and the damage it deals to the wall it faces", () => {
    mount(fedBlade());
    click(cell("0,0"));
    expect(lines()).toEqual(["Blade · Arm · facing NW", "1.4 charge/s received", "Blade · 14.0/s → Basalt"]);
  });

  it("facing an open cell, reads No wall in reach", () => {
    mount(fedBlade(0));
    click(cell("0,0"));
    expect(lines()).toEqual(["Blade · Arm · facing NE", "1.4 charge/s received", "No wall in reach"]);
  });
});

// Roadie at Lv 2 (1.5 credited hours) brings the Guard Plate (issue #54).
function plated(): GameState {
  const s = roadie();
  s.records.classCredit.roadie = 1.5 * 3600;
  return s;
}

describe("the Guard Plate", () => {
  it("joins the Arms group, and on the board wears the Arm category and its glyph with no facing pointer", () => {
    mount(plated());
    expect(chip("arm")!.textContent).toBe("Arms 2");
    click(entry("Guard Plate"));
    click(cell("0,0"));
    const face = cell("0,0").querySelector('[data-module="guardPlate"]')!;
    expect(face.getAttribute("data-category")).toBe("arm");
    expect(face.querySelector('[data-glyph="guardPlate"]')).not.toBeNull();
    expect(face.textContent).toBe("Guard Plate");
    // Its two-word nameplate breaks onto two lines, to fit inside its hex.
    expect([...face.querySelectorAll(".module-name tspan")].map((line) => line.textContent!.trim())).toEqual(["Guard", "Plate"]);
    expect(facing("0,0")).toBeUndefined();
  });

  it("bordering a wall, its Hex detail counts the modules it shields", () => {
    let s = plated();
    s = apply(s, { type: "placeModule", module: "guardPlate", cell: { q: 0, r: 0 } }).state;
    s = apply(s, { type: "placeModule", module: "sine", cell: { q: 0, r: 1 } }).state;
    s = apply(s, { type: "placeModule", module: "triangle", cell: { q: 1, r: -1 } }).state;
    mount(s);
    click(cell("0,0"));
    expect(lines()).toEqual(["Guard Plate · Arm", "Cancels pressure on 2 modules"]);
  });

  it("bordering no wall, reads No wall in reach", () => {
    const s = plated();
    // (1,0)'s three ring-2 walls owned, as if conquered.
    ownCells(s, [{ q: 2, r: 0 }, { q: 2, r: -1 }, { q: 1, r: 1 }]);
    mount(apply(s, { type: "placeModule", module: "guardPlate", cell: { q: 1, r: 0 } }).state);
    click(cell("1,0"));
    expect(lines()).toEqual(["Guard Plate · Arm", "No wall in reach"]);
  });
});

// Roadie at Lv 4 (5 credited hours) brings the Striker and the Pulse
// (issue #73).
describe("the Striker and the Pulse on the board", () => {
  function struck(): GameState {
    const s = roadie();
    s.records.classCredit.roadie = 5 * 3600;
    return s;
  }

  it("the Striker wears the Arm category, its glyph and a facing pointer, with no jack", () => {
    mount(struck());
    click(entry("Striker"));
    click(cell("0,0"));
    const face = cell("0,0").querySelector('[data-module="striker"]')!;
    expect(face.getAttribute("data-category")).toBe("arm");
    expect(face.querySelector('[data-glyph="striker"]')).not.toBeNull();
    expect(face.textContent).toBe("Striker");
    expect(facing("0,0")).toBe("NE");
    expect(face.querySelector("[data-jack]")).toBeNull();
  });

  it("the Pulse wears the Arm category and its glyph, with no facing pointer", () => {
    mount(struck());
    click(entry("Pulse"));
    click(cell("0,0"));
    const face = cell("0,0").querySelector('[data-module="pulse"]')!;
    expect(face.getAttribute("data-category")).toBe("arm");
    expect(face.querySelector('[data-glyph="pulse"]')).not.toBeNull();
    expect(facing("0,0")).toBeUndefined();
  });
});

// Roadie at Lv 5 (8 credited hours) brings the Maul (issues #74, #81).
describe("the Maul on the board", () => {
  it("wears the Arm category, its glyph and a facing pointer, with no jack", () => {
    const s = roadie();
    s.records.classCredit.roadie = 12 * 3600;
    mount(s);
    click(entry("Maul"));
    click(cell("0,0"));
    const face = cell("0,0").querySelector('[data-module="maul"]')!;
    expect(face.getAttribute("data-category")).toBe("arm");
    expect(face.querySelector('[data-glyph="maul"]')).not.toBeNull();
    expect(face.textContent).toBe("Maul");
    expect(facing("0,0")).toBe("NE");
    expect(face.querySelector("[data-jack]")).toBeNull();
  });
});

// Roadie at Lv 9 (30 credited hours) brings the Lance (issue #97).
describe("the Lance on the board", () => {
  const struck = () => [...host.querySelectorAll("[data-struck]")].map((m) => m.getAttribute("data-struck"));

  it("wears the Arm category, its glyph and a facing pointer, with no jack", () => {
    const s = roadie();
    s.records.classCredit.roadie = 30 * 3600;
    mount(s);
    click(entry("Lance"));
    click(cell("0,0"));
    const face = cell("0,0").querySelector('[data-module="lance"]')!;
    expect(face.getAttribute("data-category")).toBe("arm");
    expect(face.querySelector('[data-glyph="lance"]')).not.toBeNull();
    expect(face.textContent).toBe("Lance");
    expect(facing("0,0")).toBe("NE");
    expect(face.querySelector("[data-jack]")).toBeNull();
  });

  it("marks both walls it strikes only while it is inspected", () => {
    let s = roadie();
    s.records.classCredit.roadie = 30 * 3600;
    s.records.classCredit.producer = 4 * 3600;
    const O = { q: 0, r: 0 };
    s = apply(s, { type: "placeModule", module: "lance", cell: O }).state;
    for (let i = 0; i < 4; i++) s = apply(s, { type: "rotateModule", cell: O, turn: "clockwise" }).state;
    s = apply(s, { type: "placeModule", module: "flywheel", cell: { q: 0, r: 1 } }).state;
    s = apply(s, { type: "patchCable", cable: "patch", source: { q: 0, r: 1 }, target: O }).state;
    mount(s);
    expect(struck()).toEqual([]);
    click(cell("0,0"));
    expect(lines()).toEqual(["Lance · Arm · facing NW", "1.4 charge/s received", "Lance · 11.2/s → Basalt, Schist"]);
    expect(struck()).toEqual(["-1,0", "-2,0"]);
    press("Escape");
    expect(struck()).toEqual([]);
  });
});

// Arms retarget (issue #101): in Record, a Blade on (1,−1) turned SW onto
// the open centre strikes the Flint (2,−2), the weakest wall beside it. A
// thin mark on the edge it shares with the Flint shows the target, and its
// pointer stays on its facing.
describe("a retargeted Arm on the board", () => {
  const marks = () => [...host.querySelectorAll("[data-retarget]")].map((m) => m.getAttribute("data-retarget"));

  function retargeted(arc: "demo" | "record"): GameState {
    let s = roadie();
    s.game.board.arc = arc;
    s.records.classCredit.producer = 4 * 3600;
    const A = { q: 1, r: -1 };
    s = apply(s, { type: "placeModule", module: "blade", cell: A }).state;
    for (let i = 0; i < 3; i++) s = apply(s, { type: "rotateModule", cell: A, turn: "clockwise" }).state;
    s = apply(s, { type: "placeModule", module: "flywheel", cell: { q: 0, r: 0 } }).state;
    return apply(s, { type: "patchCable", cable: "patch", source: { q: 0, r: 0 }, target: A }).state;
  }

  it("marks the wall it strikes, and its pointer stays on its facing", () => {
    mount(retargeted("record"));
    expect(marks()).toEqual(["2,-2"]);
    expect(facing("1,-1")).toBe("SW");
    click(cell("1,-1"));
    expect(lines()).toEqual(["Blade · Arm · facing SW", "1.4 charge/s received", "Blade · 14.0/s → Flint · weakest beside it"]);
  });

  it("draws no mark for an Arm striking the wall it faces, or in Demo", () => {
    mount(retargeted("demo"));
    expect(marks()).toEqual([]);
    expect(host.querySelectorAll(".retarget-mark")).toHaveLength(0);
  });
});

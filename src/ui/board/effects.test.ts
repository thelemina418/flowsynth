// @vitest-environment happy-dom
import { h, render } from "preact";
import { act } from "preact/test-utils";
import { afterEach, describe, expect, it } from "vitest";
import { applyIn, fresh, ownCells } from "../../engine/fixtures";
import { SCHIST_CELL } from "../../engine/map";
import { createInitialState } from "../../engine/state";
import type { Cell } from "../../engine/hex";
import type { GameState, ModuleType } from "../../engine/types";
import { memorySaveStorage } from "../shared-save";
import { App } from "../shell/App";
import { Shell } from "../shell/shell";

// Effects on screen (issue #68): once Mixer opens, the tray's `Effects <n>`
// group follows the others; a Reverb wears the Effect category with its
// glyph and no facing; its field's outline is drawn only while it is
// selected; its Hex detail reads its lift and how many it lifts.

let host: HTMLElement;
afterEach(() => {
  render(null, host);
  host.remove();
});

function mount(state: GameState): Shell {
  const shell = new Shell(memorySaveStorage(), () => 5_000_000_000_000);
  shell.boot();
  host = document.createElement("main");
  document.body.append(host);
  act(() => render(h(App, { shell }), host));
  act(() => {
    shell.state.value = state;
  });
  return shell;
}

const groups = () => [...host.querySelectorAll<HTMLElement>(".tray [data-group]")].map((g) => g.getAttribute("data-group"));
const chip = (category: string) => host.querySelector<HTMLElement>(`.tray [data-chip="${category}"]`);
const entry = (name: string) => [...host.querySelectorAll<HTMLButtonElement>(".tray button[data-module]")].find((b) => b.textContent === name)!;
const cell = (key: string) => host.querySelector<SVGGElement>(`[data-cell="${key}"]`)!;
const click = (el: Element) =>
  act(() => {
    el.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  });
const escape = () =>
  act(() => {
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  });
const lines = () => [...host.querySelectorAll(".hex-detail-line")].map((l) => l.textContent);
const field = () => host.querySelector("[data-field]");

// A completed session behind the player, and Mixer open.
function mixer(): GameState {
  const s = createInitialState();
  s.records.sessionsCompleted = 1;
  ownCells(s, [{ q: -1, r: 1 }, SCHIST_CELL]);
  s.game.openClasses.push("mixer");
  return s;
}

describe("the Effects tray group", () => {
  it("is absent before Mixer opens", () => {
    const s = createInitialState();
    s.records.sessionsCompleted = 1;
    mount(s);
    expect(groups()).not.toContain("effect");
    expect(chip("effect")).toBeNull();
  });

  it("reads Effects 1 once Mixer opens, with the Reverb and its glyph", () => {
    mount(mixer());
    expect(groups()).toEqual(["oscillator", "modulator", "cable", "effect"]);
    expect(chip("effect")!.textContent).toBe("Effects 1");
    expect(entry("Reverb").querySelector('svg[data-glyph="reverb"]')).not.toBeNull();
  });
});

describe("a placed Reverb", () => {
  // A Sine at the centre and a Triangle on (1,0), then the Reverb on
  // (1,−1), beside both.
  function placed(): Shell {
    const shell = mount(mixer());
    click(entry("Sine"));
    click(cell("0,0"));
    click(entry("Triangle"));
    click(cell("1,0"));
    click(entry("Reverb"));
    click(cell("1,-1"));
    return shell;
  }

  it("wears the Effect category, its glyph and nameplate, with no facing pointer and no jack", () => {
    placed();
    const face = cell("1,-1").querySelector('[data-module="reverb"]')!;
    expect(face.getAttribute("data-category")).toBe("effect");
    expect(face.querySelector('[data-glyph="reverb"]')).not.toBeNull();
    expect(face.textContent).toBe("Reverb");
    expect(cell("1,-1").querySelector("[data-facing]")).toBeNull();
    expect(face.querySelector("[data-jack]")).toBeNull();
    expect(chip("effect")!.textContent).toBe("Effects 0");
  });

  it("draws its field's outline only while it is selected", () => {
    placed();
    escape();
    expect(field()).toBeNull();
    click(cell("1,-1"));
    expect(field()!.getAttribute("data-field")).toBe("1,-1");
    escape();
    click(cell("0,0"));
    expect(field()).toBeNull();
  });

  it("reads its lift and field in the Hex detail, and a lifted Sine shows the reverb leg", () => {
    placed();
    escape();
    click(cell("1,-1"));
    expect(lines()).toEqual(["Reverb · ×1.2 · 2 in field"]);
    escape();
    click(cell("0,0"));
    // Shale is owned, so Basalt (−1,0) ×2 and Basalt (0,−1) press 24%.
    expect(lines()).toContain("1.0 ν/s base · ×1.2 Reverb lift · −24% pressure");
  });
});

describe("a placed Delay (issue #69)", () => {
  // Mixer at Lv 2 and (2,−2) owned: a Flywheel on Shale facing NE, a
  // Delay at the centre facing NE, a Triangle 2 steps ahead on (2,−2).
  function relayed(): GameState {
    const s = fresh();
    s.records.sessionsCompleted = 1;
    ownCells(s, [{ q: -1, r: 1 }, SCHIST_CELL, { q: 2, r: -2 }]);
    s.game.openClasses.push("mixer");
    s.records.classCredit.mixer = 1.5 * 3600;
    const placements: [ModuleType, Cell][] = [["flywheel", { q: -1, r: 1 }], ["triangle", { q: 2, r: -2 }], ["delay", { q: 0, r: 0 }]];
    for (const [module, at] of placements) expect(applyIn(s, { type: "placeModule", module, cell: at }).ok).toBe(true);
    return s;
  }
  const echo = () => host.querySelector("[data-echo]");

  it("wears the Effect category and its glyph, with a facing pointer and no jack", () => {
    mount(relayed());
    const face = cell("0,0").querySelector('[data-module="delay"]')!;
    expect(face.getAttribute("data-category")).toBe("effect");
    expect(face.querySelector('[data-glyph="delay"]')).not.toBeNull();
    expect(cell("0,0").querySelector("[data-facing]")).not.toBeNull();
    expect(face.querySelector("[data-jack]")).toBeNull();
  });

  it("draws its line from the Flywheel behind it to the landing cell", () => {
    mount(relayed());
    expect(echo()!.getAttribute("data-echo")).toBe("0,0");
    expect(echo()!.getAttribute("data-from")).toBe("-1,1");
    expect(echo()!.getAttribute("data-landing")).toBe("2,-2");
    expect(echo()!.getAttribute("data-category")).toBe("effect");
  });

  it("draws no line with no modulator behind it", () => {
    const s = relayed();
    expect(applyIn(s, { type: "rotateModule", cell: { q: 0, r: 0 }, turn: "clockwise" }).ok).toBe(true);
    mount(s);
    expect(echo()).toBeNull();
  });

  it("reads its copy and where it lands in the Hex detail", () => {
    mount(relayed());
    click(cell("0,0"));
    expect(lines()).toEqual(["Delay · 1.0 charge/s → Triangle"]);
  });
});

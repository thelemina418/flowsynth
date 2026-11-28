// @vitest-environment happy-dom
import { h, render } from "preact";
import { act } from "preact/test-utils";
import { afterEach, describe, expect, it } from "vitest";
import { ownCells } from "../../engine/fixtures";
import { SCHIST_CELL } from "../../engine/map";
import { createInitialState } from "../../engine/state";
import type { GameState } from "../../engine/types";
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
    expect(lines()).toContain("1.0 ν/s base · ×1.2 reverb · −24% pressure");
  });
});

// @vitest-environment happy-dom
import { h, render } from "preact";
import { act } from "preact/test-utils";
import { afterEach, describe, expect, it } from "vitest";
import { apply, type Action } from "../../engine/apply";
import { ownCells } from "../../engine/fixtures";
import { SCHIST_CELL } from "../../engine/map";
import { createInitialState } from "../../engine/state";
import type { GameState } from "../../engine/types";
import { memorySaveStorage } from "../shared-save";
import { App } from "../shell/App";
import { Shell } from "../shell/shell";

// The Filter on screen (issue #70): an Effect with a facing pointer and no
// jack; facing a wall it marks that wall on the board, and its Hex detail
// reads the wall and how many it relieves; the filtered wall reads its
// pressure as cancelled.

let host: HTMLElement;
afterEach(() => {
  render(null, host);
  host.remove();
});

function mount(state: GameState): void {
  const shell = new Shell(memorySaveStorage(), () => 5_000_000_000_000);
  shell.boot();
  host = document.createElement("main");
  document.body.append(host);
  act(() => render(h(App, { shell }), host));
  act(() => {
    shell.state.value = state;
  });
}

const cell = (key: string) => host.querySelector<SVGGElement>(`[data-cell="${key}"]`)!;
const click = (el: Element) =>
  act(() => {
    el.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  });
const lines = () => [...host.querySelectorAll(".hex-detail-line")].map((l) => l.textContent);
const mark = () => host.querySelector("[data-filtered]");

// A completed session, Mixer open at Lv 4 (the Filter arrived), Shale
// owned; a Sine at the centre and a Filter on Shale's cell, turned
// counterclockwise `turns` times from NE.
function filtered(turns: number, at = { q: -1, r: 1 }): GameState {
  let s = createInitialState();
  s.records.sessionsCompleted = 1;
  ownCells(s, [{ q: -1, r: 1 }, SCHIST_CELL]);
  s.game.openClasses.push("mixer");
  s.records.classCredit.mixer = 5 * 3600;
  const actions: Action[] = [
    { type: "placeModule", module: "sine", cell: { q: 0, r: 0 } },
    { type: "placeModule", module: "filter", cell: at },
    ...Array.from({ length: turns }, (): Action => ({ type: "rotateModule", cell: at, turn: "counterclockwise" })),
  ];
  for (const action of actions) {
    const result = apply(s, action);
    if (!result.ok) throw new Error(result.reason);
    s = result.state;
  }
  return s;
}

describe("a Filter facing a wall", () => {
  it("wears the Effect category and its glyph, with a facing pointer and no jack", () => {
    mount(filtered(1));
    const face = cell("-1,1").querySelector('[data-module="filter"]')!;
    expect(face.getAttribute("data-category")).toBe("effect");
    expect(face.querySelector('[data-glyph="filter"]')).not.toBeNull();
    expect(cell("-1,1").querySelector("[data-facing]")!.getAttribute("data-facing")).toBe("N");
    expect(face.querySelector("[data-jack]")).toBeNull();
  });

  it("marks the wall it faces on the board", () => {
    mount(filtered(1));
    expect(mark()!.getAttribute("data-filtered")).toBe("-1,0");
    expect(mark()!.getAttribute("data-category")).toBe("effect");
  });

  it("reads the wall and how many it relieves in the Hex detail", () => {
    mount(filtered(1));
    click(cell("-1,1"));
    expect(lines()).toEqual(["Filter · Basalt · 1 relieved"]);
  });

  it("the filtered wall reads its pressure as cancelled, on no module", () => {
    mount(filtered(1));
    click(cell("-1,0"));
    expect(lines()).toContain("Pressure 16% · cancelled by Filter");
    click(cell("0,-1"));
    expect(lines()).toContain("Pressure 8% on 1 module");
  });
});

describe("a Filter facing no wall", () => {
  it("marks nothing and reads No wall in reach", () => {
    // (1,0) turned SW faces the opening cell (0,1).
    mount(filtered(3, { q: 1, r: 0 }));
    expect(mark()).toBeNull();
    click(cell("1,0"));
    expect(lines()).toEqual(["Filter · Effect · facing SW", "No wall in reach"]);
  });
});

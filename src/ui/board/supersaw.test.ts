// @vitest-environment happy-dom
import { h, render } from "preact";
import { act } from "preact/test-utils";
import { afterEach, describe, expect, it } from "vitest";
import { apply, type Action } from "../../engine/apply";
import { ownCells } from "../../engine/fixtures";
import { cellsWithin, type Cell } from "../../engine/hex";
import { createInitialState } from "../../engine/state";
import type { GameState } from "../../engine/types";
import { memorySaveStorage } from "../shared-save";
import { App } from "../shell/App";
import { Shell } from "../shell/shell";
import { hexDetail } from "./hexReadout";

// The Supersaw on screen (issue #95): its line of 4 outlined, along the
// Sync's cord when the first step went through one; its glyph in the
// tray; and one effect line in its Hex detail.

let host: HTMLElement;
afterEach(() => {
  render(null, host);
  host.remove();
});

function mount(s: GameState): void {
  const shell = new Shell(memorySaveStorage(), () => 5_000_000_000_000);
  shell.boot();
  host = document.createElement("main");
  document.body.append(host);
  act(() => render(h(App, { shell }), host));
  act(() => { shell.state.value = s; });
}

const c = (q: number, r: number): Cell => ({ q, r });
const place = (module: "supersaw" | "release", cell: Cell): Action => ({ type: "placeModule", module, cell });

// Engineer Lv 10 (38 h: the Supersaw) and Producer Lv 8 (23 h: the Sync);
// the Sketch board owned.
function laid(actions: Action[]): GameState {
  let s = createInitialState();
  s.records.classCredit.engineer = 38 * 3600;
  s.records.classCredit.producer = 23 * 3600;
  ownCells(s, cellsWithin(2));
  for (const action of actions) {
    const done = apply(s, action);
    if (!done.ok) throw new Error(`fixture ${action.type} failed: ${done.reason}`);
    s = done.state;
  }
  return s;
}

// Releases have no pattern of their own, so the only outline is the
// Supersaw's.
const LINE: Action[] = [place("supersaw", c(-2, 2)), place("release", c(-1, 1)), place("release", c(0, 0)), place("release", c(1, -1))];
// The Supersaw two cells SW of the centre, the cell between left empty:
// its Sync to the centre stands in for the first step.
const GAPPED: Action[] = [place("supersaw", c(-2, 2)), place("release", c(0, 0)), place("release", c(1, -1)), place("release", c(2, -2))];
const SYNC: Action = { type: "patchCable", cable: "sync", source: c(-2, 2), target: c(0, 0) };

const texts = (s: GameState, cell: Cell) => hexDetail(s.game.board, s.game.rates, cell).map((l) => l.text);

describe("a Supersaw on the board", () => {
  it("outlines its line of 4", () => {
    mount(laid(LINE));
    const outlines = [...host.querySelectorAll(".resonance")];
    expect(outlines.map((o) => o.getAttribute("data-members"))).toEqual(["-1,1 -2,2 0,0 1,-1"]);
    expect(outlines[0]!.hasAttribute("data-via")).toBe(false);
  });

  it("outlines a line closed through a Sync along the cord", () => {
    mount(laid(GAPPED));
    expect(host.querySelector(".resonance")).toBeNull();
    render(null, host);
    host.remove();
    mount(laid([...GAPPED, SYNC]));
    const outline = host.querySelector(".resonance[data-via]")!;
    expect(outline.getAttribute("data-via")).toBe("-2,2");
    expect(outline.getAttribute("data-members")).toBe("-2,2 0,0 1,-1 2,-2");
    // The Supersaw's loop, the line's loop, and the cord between them.
    expect(outline.getAttribute("d")!.match(/M /g)).toHaveLength(3);
  });

  it("wears its glyph in the tray", () => {
    mount(laid([]));
    const entry = [...host.querySelectorAll<HTMLButtonElement>(".tray button[data-module]")].find((b) => b.textContent === "Supersaw")!;
    expect(entry.querySelector('svg[data-glyph="supersaw"]')).not.toBeNull();
  });
});

describe("the Supersaw's Hex detail", () => {
  it("reads one effect line: the line it ends", () => {
    const s = laid(LINE);
    const detail = hexDetail(s.game.board, s.game.rates, c(-2, 2));
    expect(detail.filter((l) => l.effect).map((l) => l.text)).toEqual(["Resonating ×1 · ends Release–Release–Release"]);
  });

  it("says what it needs while the line is short", () => {
    const s = laid(LINE.slice(0, 3));
    expect(texts(s, c(-2, 2))).toContain("Not resonating · needs three oscillators in a line from it");
  });

  it("closed through a Sync, it names the cord's far end", () => {
    const s = laid([...GAPPED, SYNC]);
    const detail = hexDetail(s.game.board, s.game.rates, c(-2, 2));
    expect(detail.filter((l) => l.effect)).toHaveLength(1);
    expect(detail.map((l) => l.text)).toContain("Sync → Release (0,0)");
  });
});

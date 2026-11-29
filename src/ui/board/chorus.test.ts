// @vitest-environment happy-dom
import { h, render } from "preact";
import { act } from "preact/test-utils";
import { afterEach, describe, expect, it } from "vitest";
import { applyIn, fresh, ownCells } from "../../engine/fixtures";
import { cellsWithin, type Cell } from "../../engine/hex";
import type { GameState, ModuleType } from "../../engine/types";
import { memorySaveStorage } from "../shared-save";
import { App } from "../shell/App";
import { Shell } from "../shell/shell";
import { hexDetail } from "./hexReadout";

// The Chorus on screen (issue #98): a resonance closed through it outlines
// the Chorus's cell with its members, its Hex detail has one effect line
// (how many patterns it closes), and an oscillator's shape names the
// Chorus, the module the player sees on that cell.

let host: HTMLElement | undefined;
afterEach(() => {
  if (host) {
    render(null, host);
    host.remove();
    host = undefined;
  }
});

function mount(state: GameState): void {
  const shell = new Shell(memorySaveStorage(), () => 5_000_000_000_000);
  shell.boot();
  host = document.createElement("main");
  document.body.append(host);
  act(() => render(h(App, { shell }), host!));
  act(() => {
    shell.state.value = state;
  });
}

const c = (q: number, r: number): Cell => ({ q, r });

// Mixer Lv 8 (23 h): the Chorus has arrived.
function laid(layout: [ModuleType, Cell][]): GameState {
  const s = fresh();
  s.records.sessionsCompleted = 1;
  s.records.classCredit.engineer = 23 * 3600;
  s.records.classCredit.mixer = 23 * 3600;
  ownCells(s, cellsWithin(2));
  s.game.openClasses.push("mixer");
  for (const [module, cell] of layout) {
    const made = applyIn(s, { type: "placeModule", module, cell });
    if (!made.ok) throw new Error(`fixture placement failed: ${made.reason}`);
  }
  return s;
}

// A Triangle at the centre, a Sine to its SE, and the Chorus to its E:
// the Chorus counts as a Triangle for the Triangle's pattern.
const CLOSED: [ModuleType, Cell][] = [["triangle", c(0, 0)], ["sine", c(0, 1)], ["chorus", c(1, 0)]];

const texts = (s: GameState, cell: Cell) => hexDetail(s.game.board, s.game.rates, cell).map((l) => l.text);

describe("a Chorus on the board", () => {
  it("draws the resonance it closes over its own cell too", () => {
    mount(laid(CLOSED));
    const outlines = [...host!.querySelectorAll<SVGPathElement>(".resonance")];
    expect(outlines.map((o) => o.getAttribute("data-members"))).toEqual(["0,0 0,1 1,0"]);
  });

  it("wears its glyph in the tray", () => {
    mount(laid([]));
    const entry = [...host!.querySelectorAll<HTMLButtonElement>(".tray button[data-module]")].find((b) => b.textContent === "Chorus")!;
    expect(entry.querySelector('svg[data-glyph="chorus"]')).not.toBeNull();
  });
});

describe("the Chorus's Hex detail", () => {
  it("reads one effect line: how many patterns it closes", () => {
    const s = laid(CLOSED);
    const detail = hexDetail(s.game.board, s.game.rates, c(1, 0));
    expect(detail.map((l) => l.text)).toEqual(["Chorus · closes 1 pattern"]);
    expect(detail.filter((l) => l.effect)).toHaveLength(1);
  });

  it("closing nothing, reads its name and that it closes no pattern", () => {
    expect(texts(laid([["chorus", c(1, 0)]]), c(1, 0))).toEqual(["Chorus · Effect", "Closes no pattern beside it"]);
  });

  it("is named by the oscillator it closes for, as the Chorus on its cell", () => {
    expect(texts(laid(CLOSED), c(0, 0))[1]).toBe("Resonating ×1 · closes Chorus–Sine");
  });
});

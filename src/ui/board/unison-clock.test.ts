// @vitest-environment happy-dom
import { h, render } from "preact";
import { act } from "preact/test-utils";
import { afterEach, describe, expect, it } from "vitest";
import type { Action } from "../../engine/apply";
import { applyIn, fresh, ownCells } from "../../engine/fixtures";
import { cellsWithin, type Cell } from "../../engine/hex";
import type { GameState, HabitClass, ModuleType } from "../../engine/types";
import { memorySaveStorage } from "../shared-save";
import { App } from "../shell/App";
import { Shell } from "../shell/shell";
import { hexDetail } from "./hexReadout";

// Unison and the Clock on screen (issue #103): their Hex detail readouts,
// and the Clock's reach, every Sync end on the board, drawn only while it
// is picked.

const HOUR = 3600;
const c = (q: number, r: number): Cell => ({ q, r });
const O = c(0, 0);

let host: HTMLElement | null = null;
afterEach(() => {
  if (!host) return;
  render(null, host);
  host.remove();
  host = null;
});

function mount(state: GameState): void {
  const shell = new Shell(memorySaveStorage(), () => 5_000_000_000_000);
  shell.boot();
  host = document.createElement("main");
  document.body.append(host);
  act(() => render(h(App, { shell }), host!));
  act(() => { shell.state.value = state; });
}

const click = (el: Element) => act(() => { el.dispatchEvent(new MouseEvent("click", { bubbles: true })); });
const escape = () => act(() => { document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });
const reached = () => [...host!.querySelectorAll("[data-reach]")].map((el) => el.getAttribute("data-cell")).sort();

function must(s: GameState, action: Action): void {
  const done = applyIn(s, action);
  if (!done.ok) throw new Error(`fixture ${action.type} failed: ${done.reason}`);
}

function place(s: GameState, module: ModuleType, cell: Cell): void {
  must(s, { type: "placeModule", module, cell });
}

// Ring 3 owned on the Demo arc, every class well up its ladder, the first
// Corundum open (the burst), an empty board, a session behind the player.
function burst(): GameState {
  const s = fresh();
  s.records.sessionsCompleted = 1;
  for (const habitClass of ["engineer", "producer", "mixer"] as HabitClass[]) s.records.classCredit[habitClass] = 60 * HOUR;
  ownCells(s, [...cellsWithin(3), c(4, 0)]);
  s.game.openClasses.push("roadie", "mixer");
  s.game.board.arc = "demo";
  for (const p of [...s.game.board.placements]) must(s, { type: "removeModule", cell: p.cell });
  return s;
}

const texts = (s: GameState, cell: Cell) => hexDetail(s.game.board, s.game.rates, cell).map((l) => l.text);

describe("Unison's Hex detail", () => {
  it("says what it needs, alone", () => {
    const s = burst();
    place(s, "unison", O);
    expect(texts(s, O).slice(0, 2)).toEqual(["Unison · Oscillator", "Not resonating · needs an oscillator beside it or down its Sync"]);
  });

  it("names each type it counts once, its Sync partner's included", () => {
    const s = burst();
    place(s, "unison", O);
    place(s, "sine", c(1, -1));
    place(s, "sine", c(1, 0));
    place(s, "saw", c(-2, 2));
    must(s, { type: "patchCable", cable: "sync", source: O, target: c(-2, 2) });
    expect(texts(s, O)).toEqual([
      "Unison · Oscillator",
      "Resonating ×2 · with Sine, Saw",
      "Sync → Saw (-2,2)",
      "20.0 ν/s base · ×4.0 resonance",
      "80.0 ν/s",
    ]);
  });
});

describe("the Clock", () => {
  function synced(): GameState {
    const s = burst();
    place(s, "clock", O);
    place(s, "sine", c(1, -1));
    place(s, "triangle", c(-3, 0));
    place(s, "saw", c(-3, 2));
    return s;
  }

  it("reads the Sync ends it charges", () => {
    const s = synced();
    expect(texts(s, O)).toEqual(["Clock · Modulator", "Clock · 10.0 charge/s → no Sync end"]);
    must(s, { type: "patchCable", cable: "sync", source: c(-3, 0), target: c(-3, 2) });
    expect(texts(s, O)).toEqual(["Clock · Modulator", "Clock · 10.0 charge/s → 2 Sync ends"]);
  });

  it("outlines every Sync end while picked, and nothing beside it", () => {
    const s = synced();
    must(s, { type: "patchCable", cable: "sync", source: c(-3, 0), target: c(-3, 2) });
    mount(s);
    expect(reached()).toEqual([]);
    click(host!.querySelector(`[data-cell="0,0"]`)!);
    expect(reached()).toEqual(["-3,0", "-3,2"]);
    escape();
    expect(reached()).toEqual([]);
  });
});

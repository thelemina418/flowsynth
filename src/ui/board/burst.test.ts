// @vitest-environment happy-dom
import { h, render } from "preact";
import { act } from "preact/test-utils";
import { afterEach, describe, expect, it } from "vitest";
import { applyIn, openRoadie, ownCells } from "../../engine/fixtures";
import type { Cell } from "../../engine/hex";
import { createInitialState } from "../../engine/state";
import type { GameState, ModuleType } from "../../engine/types";
import { memorySaveStorage } from "../shared-save";
import { App } from "../shell/App";
import { Shell } from "../shell/shell";
import { hexDetail } from "./hexReadout";

// The first Corundum's arrivals on screen (issue #102): the Ram's and the
// Looper's Hex detail readouts, and the Looper's field and landing, drawn
// only while it is selected.

const HOUR = 3600;

let host: HTMLElement | null = null;
afterEach(() => {
  if (!host) return;
  render(null, host);
  host.remove();
  host = null;
});

function mount(state: GameState): Shell {
  const shell = new Shell(memorySaveStorage(), () => 5_000_000_000_000);
  shell.boot();
  host = document.createElement("main");
  document.body.append(host);
  act(() => render(h(App, { shell }), host!));
  act(() => { shell.state.value = state; });
  return shell;
}

const cell = (key: string) => host!.querySelector<SVGGElement>(`[data-cell="${key}"]`)!;
const click = (el: Element) => act(() => { el.dispatchEvent(new MouseEvent("click", { bubbles: true })); });
const escape = () => act(() => { document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); });

function place(s: GameState, module: ModuleType, at: Cell, facing = 0): void {
  const done = applyIn(s, { type: "placeModule", module, cell: at });
  if (!done.ok) throw new Error(`${module}: ${done.reason}`);
  for (let i = 0; i < facing; i++) applyIn(s, { type: "rotateModule", cell: at, turn: "clockwise" });
}

// Every class open, Producer at 4 h (a Flywheel makes 1.4 charge/s, a
// Pulsewell 0.5 to each neighbour), a Corundum owned (the burst), an
// empty board, a completed session behind the player.
function burst(): GameState {
  const s = createInitialState();
  s.records.sessionsCompleted = 1;
  openRoadie(s);
  s.game.openClasses.push("mixer");
  s.records.classCredit.producer = 4 * HOUR;
  for (const p of [...s.game.board.placements]) applyIn(s, { type: "removeModule", cell: p.cell });
  ownCells(s, [{ q: 4, r: 0 }]);
  return s;
}

const texts = (s: GameState, at: Cell) => hexDetail(s.game.board, s.game.rates, at).map((l) => l.text);

describe("the Ram's Hex detail", () => {
  it("names the regen it stops: Ram · 30.0/s → Corundum · regen stopped", () => {
    const s = burst();
    s.game.board.arc = "record";
    // The Corundum (0,4) stands; (4,0) is the one conquered.
    ownCells(s, [{ q: 0, r: 3 }, { q: 1, r: 3 }]);
    place(s, "pulsewell", { q: 1, r: 3 });
    place(s, "ram", { q: 0, r: 3 }, 2);
    expect(texts(s, { q: 0, r: 3 })).toEqual(["Ram · Arm · facing S", "0.5 charge/s received", "Ram · 30.0/s → Corundum · regen stopped"]);
  });

  it("names no stop while it deals nothing", () => {
    const s = burst();
    place(s, "ram", { q: 0, r: -1 }, 3);
    expect(texts(s, { q: 0, r: -1 })[2]).toBe("Ram · 0.0/s → Basalt");
  });
});

describe("the Looper", () => {
  // A Looper on the centre facing SE, (2,0) owned with a Triangle on it,
  // and three Flywheels beside it.
  function looping(): GameState {
    const s = burst();
    ownCells(s, [{ q: 2, r: 0 }]);
    place(s, "triangle", { q: 2, r: 0 });
    for (const at of [{ q: 0, r: 1 }, { q: 1, r: -1 }, { q: -1, r: 1 }]) place(s, "flywheel", at);
    place(s, "looper", { q: 0, r: 0 }, 1);
    return s;
  }

  it("reads Looper · 3 copied → Triangle", () => {
    expect(texts(looping(), { q: 0, r: 0 })).toEqual(["Looper · 3 copied → Triangle"]);
  });

  it("idle, names its facing and that no modulator is beside it", () => {
    const s = burst();
    place(s, "looper", { q: 0, r: 0 }, 1);
    expect(texts(s, { q: 0, r: 0 })).toEqual(["Looper · Effect · facing SE", "No modulator beside it"]);
  });

  it("draws its field and landing only while it is selected", () => {
    mount(looping());
    escape();
    const field = () => host!.querySelector("[data-loop-field]");
    const landing = () => host!.querySelector("[data-loop-landing]");
    expect(field()).toBeNull();
    expect(landing()).toBeNull();
    click(cell("0,0"));
    expect(field()!.getAttribute("data-loop-field")).toBe("0,0");
    expect(landing()!.getAttribute("data-loop-landing")).toBe("2,0");
    escape();
    expect(field()).toBeNull();
    expect(cell("0,0").querySelector('[data-glyph="looper"]')).not.toBeNull();
  });
});

// @vitest-environment happy-dom
import { h, render } from "preact";
import { act } from "preact/test-utils";
import { afterEach, describe, expect, it } from "vitest";
import { apply, type Action } from "../../engine/apply";
import { giveOscillators, giveProducer, openRoadie, ownCells } from "../../engine/fixtures";
import { createInitialState } from "../../engine/state";
import type { GameState } from "../../engine/types";
import { memorySaveStorage } from "../shared-save";
import { App } from "../shell/App";
import { Shell } from "../shell/shell";

// The Sequencer on screen (spec chunk 08, issue #96): its line draws only
// while it is picked or inspected, and its Hex detail counts what the
// line charges.

let host: HTMLElement;
afterEach(() => {
  render(null, host);
  host.remove();
});

function mount(): Shell {
  const shell = new Shell(memorySaveStorage(), () => 5_000_000_000_000);
  shell.boot();
  host = document.createElement("main");
  document.body.append(host);
  act(() => render(h(App, { shell }), host));
  return shell;
}

const cell = (key: string) => host.querySelector<SVGGElement>(`[data-cell="${key}"]`)!;
const click = (el: Element) => act(() => { el.dispatchEvent(new MouseEvent("click", { bubbles: true })); });
const press = (k: string) => act(() => { document.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true })); });
const lines = () => [...host.querySelectorAll(".hex-detail-line")].map((l) => l.textContent);
const reached = () => [...host.querySelectorAll("[data-reach]")].map((c) => c.getAttribute("data-cell")).sort();

function step(s: GameState, action: Action): GameState {
  const done = apply(s, action);
  if (!done.ok) throw new Error(`fixture ${action.type} failed: ${done.reason}`);
  return done.state;
}

// A Sequencer on the owned Basalt (−1,0) facing SE, down (0,0), (1,0) to
// the Flint (2,0); `filled` puts a Sine and a Blade on the line.
function lined(filled: boolean): GameState {
  let s = createInitialState();
  giveProducer(s, { arrive: ["sequencer"] });
  giveOscillators(s, { allowance: 3 });
  openRoadie(s);
  ownCells(s, [{ q: -1, r: 0 }]);
  s = step(s, { type: "placeModule", module: "sequencer", cell: { q: -1, r: 0 } });
  s = step(s, { type: "rotateModule", cell: { q: -1, r: 0 }, turn: "clockwise" });
  if (!filled) return s;
  s = step(s, { type: "placeModule", module: "sine", cell: { q: 0, r: 0 } });
  return step(s, { type: "placeModule", module: "blade", cell: { q: 1, r: 0 } });
}

describe("the Sequencer's line", () => {
  it("draws only while the Sequencer is picked", () => {
    const shell = mount();
    act(() => { shell.state.value = lined(true); });
    expect(reached()).toEqual([]);
    click(cell("-1,0"));
    expect(reached()).toEqual(["0,0", "1,0", "2,0"]);
    press("Escape");
    expect(reached()).toEqual([]);
  });

  it("reads its output and how many modules the line charges", () => {
    const shell = mount();
    act(() => { shell.state.value = lined(true); });
    click(cell("-1,0"));
    expect(lines()).toEqual(["Sequencer · Modulator · facing SE", "Sequencer · 4.0 charge/s → 2 in line"]);
  });

  it("with nothing on its line, says so", () => {
    const shell = mount();
    act(() => { shell.state.value = lined(false); });
    click(cell("-1,0"));
    expect(lines()).toEqual(["Sequencer · Modulator · facing SE", "Sequencer · 4.0 charge/s → nothing in line"]);
  });
});

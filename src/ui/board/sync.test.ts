// @vitest-environment happy-dom
import { h, render } from "preact";
import { act } from "preact/test-utils";
import { afterEach, describe, expect, it } from "vitest";
import { apply, type Action } from "../../engine/apply";
import { ownCells } from "../../engine/fixtures";
import { cellsWithin } from "../../engine/hex";
import { createInitialState } from "../../engine/state";
import type { GameState } from "../../engine/types";
import { memorySaveStorage } from "../shared-save";
import { App } from "../shell/App";
import { readyCount } from "../shell/readouts";
import { Shell } from "../shell/shell";
import { hexDetail } from "./hexReadout";

// Syncs on screen (spec chunk 08, issue #93): the tray's Sync entry on its
// own allowance, the three-click Sync from an oscillator, its cord in the
// oscillator hue with its own jack glyph and no beads, the resonance
// outline along the cord, and the Hex detail's Sync line.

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

function show(shell: Shell, s: GameState) {
  act(() => { shell.state.value = s; });
}

// Engineer and Producer Lv 8 (23 h): oscillators to spare, the Sync
// arrived with 1 allowance; the Sketch board owned.
function laid(actions: Action[]): GameState {
  let s = createInitialState();
  s.records.classCredit.engineer = 23 * 3600;
  s.records.classCredit.producer = 23 * 3600;
  ownCells(s, cellsWithin(2));
  for (const action of actions) {
    const done = apply(s, action);
    if (!done.ok) throw new Error(`fixture ${action.type} failed: ${done.reason}`);
    s = done.state;
  }
  return s;
}

const syncEntry = () => host.querySelector<HTMLButtonElement>('.tray button[data-cable="sync"]')!;
const patchEntry = () => host.querySelector<HTMLButtonElement>('.tray button[data-cable="patch"]')!;
const cell = (key: string) => host.querySelector<SVGGElement>(`[data-cell="${key}"]`)!;
const click = (el: Element) => act(() => { el.dispatchEvent(new MouseEvent("click", { bubbles: true })); });
const note = () => host.querySelector(".board-note")?.textContent ?? null;

// A Sine at the centre, a Triangle NE of it and one across the empty SW.
const GAPPED: Action[] = [
  { type: "placeModule", module: "sine", cell: { q: 0, r: 0 } },
  { type: "placeModule", module: "triangle", cell: { q: 1, r: -1 } },
  { type: "placeModule", module: "triangle", cell: { q: -2, r: 2 } },
];
const SYNC: Action = { type: "patchCable", cable: "sync", source: { q: 0, r: 0 }, target: { q: -2, r: 2 } };

describe("the Sync entry", () => {
  it("reads its own allowance beside the cables', and mutes once it is spent", () => {
    const shell = mount();
    show(shell, laid(GAPPED));
    expect(syncEntry().textContent).toBe("1 Sync cable");
    expect(patchEntry().textContent).toBe("4 Patch cables");
    show(shell, laid([...GAPPED, SYNC]));
    expect(syncEntry().textContent).toBe("0 Sync cables");
    expect(syncEntry().disabled).toBe(true);
    expect(patchEntry().textContent).toBe("4 Patch cables");
    expect(patchEntry().disabled).toBe(false);
  });

  it("counts toward Ready apart from the cables", () => {
    const before = laid(GAPPED);
    const after = laid([...GAPPED, SYNC]);
    expect(readyCount(before) - readyCount(after)).toBe(1);
  });
});

describe("patching a Sync in three clicks", () => {
  it("plugs an oscillator, not a modulator, then joins the far oscillator", () => {
    const shell = mount();
    show(shell, laid([...GAPPED, { type: "placeModule", module: "flywheel", cell: { q: 2, r: -2 } }]));
    click(syncEntry());
    click(cell("2,-2"));
    expect(note()).toBe("A Sync joins two oscillators.");
    click(cell("0,0"));
    click(cell("-2,2"));
    expect(shell.state.value.game.board.cables).toEqual([{ type: "sync", source: { q: 0, r: 0 }, target: { q: -2, r: 2 } }]);
  });
});

describe("a placed Sync", () => {
  it("is a cord in the oscillator hue with the Sync's jack glyph", () => {
    const shell = mount();
    show(shell, laid([...GAPPED, SYNC]));
    const cord = host.querySelector('[data-cable="sync"] .cord')!;
    expect(cord.getAttribute("data-category")).toBe("oscillator");
    const glyph = host.querySelector('[data-cable="sync"] [data-jack-glyph]')!;
    expect(glyph.getAttribute("data-jack-glyph")).toBe("sync");
    expect(host.querySelectorAll('[data-jack-glyph="inverter"]')).toHaveLength(0);
  });

  it("carries no beads in flow", () => {
    const shell = mount();
    const s = laid([...GAPPED, SYNC]);
    show(shell, { ...s, game: { ...s.game, mode: "flow" } });
    expect(host.querySelectorAll('[data-cable="sync"] .bead')).toHaveLength(0);
  });

  it("draws the pattern it closes along its cord", () => {
    const shell = mount();
    show(shell, laid(GAPPED));
    expect(host.querySelector(".resonance[data-via]")).toBeNull();
    show(shell, laid([...GAPPED, SYNC]));
    const outline = host.querySelector(".resonance[data-via]")!;
    expect(outline.getAttribute("data-via")).toBe("0,0");
    expect(outline.getAttribute("data-members")).toBe("-2,2 0,0 1,-1");
    // Two hex loops and the cord between them.
    const d = outline.getAttribute("d")!;
    expect(d.match(/M /g)).toHaveLength(3);
    expect(d).toContain("Q ");
  });
});

describe("the Hex detail's Sync line", () => {
  it("names the far partner, and reads idle once its cell empties", () => {
    const s = laid([...GAPPED, SYNC]);
    const lines = hexDetail(s.game.board, s.game.rates, { q: 0, r: 0 }).map((l) => l.text);
    expect(lines).toContain("Sync → Triangle (-2,2)");
    expect(lines.length).toBeLessThanOrEqual(5);
    const emptied = laid([...GAPPED, SYNC, { type: "removeModule", cell: { q: -2, r: 2 } }]);
    expect(hexDetail(emptied.game.board, emptied.game.rates, { q: 0, r: 0 }).map((l) => l.text)).toContain("No oscillator at the far end");
  });
});

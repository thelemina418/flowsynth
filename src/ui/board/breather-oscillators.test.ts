// @vitest-environment happy-dom
import { h, render } from "preact";
import { act } from "preact/test-utils";
import { afterEach, describe, expect, it } from "vitest";
import { apply } from "../../engine/apply";
import { giveHabit, giveOscillators, ownCells, started } from "../../engine/fixtures";
import type { Cell } from "../../engine/hex";
import { createInitialState } from "../../engine/state";
import type { GameState, ModuleType } from "../../engine/types";
import { memorySaveStorage } from "../shared-save";
import { App } from "../shell/App";
import { Shell } from "../shell/shell";
import { hexDetail } from "./hexReadout";
import { Resonances } from "./Resonances";

// The breather oscillators on the board (issue #94): a breather-only
// resonance draws and pulses only in a breather (calm by default), and in
// flow and upgrade mode the Hex detail says what a breather wakes.

let host: HTMLElement;
afterEach(() => {
  render(null, host);
  host.remove();
});

const O: Cell = { q: 0, r: 0 };

// A layout around (0,0), every cell owned, built through `apply`.
function laid(placements: [ModuleType, number, number][]): GameState {
  let s = createInitialState();
  giveOscillators(s, { allowance: 7, arrive: ["drone", "pad"] });
  giveHabit(s, "Piano", "engineer");
  ownCells(s, placements.map(([, q, r]) => ({ q, r })));
  for (const [module, q, r] of placements) {
    const result = apply(s, { type: "placeModule", module, cell: { q, r } });
    if (!result.ok) throw new Error(result.reason);
    s = result.state;
  }
  return s;
}

// A Drone between two Releases on opposite sides.
const DRONE: [ModuleType, number, number][] = [
  ["drone", 0, 0],
  ["release", 1, -1],
  ["release", -1, 1],
];

const outlines = () => [...host.querySelectorAll<SVGPathElement>(".resonance")];

function draw(s: GameState, props: { flowing: boolean; breather?: boolean }): void {
  host = document.createElement("main");
  document.body.append(host);
  act(() => render(h("svg", null, h(Resonances, { rates: s.game.rates, board: s.game.board, size: 40, ...props })), host));
}

describe("breather-only resonance outlines", () => {
  it("draw and pulse in a breather", () => {
    draw(laid(DRONE), { flowing: false, breather: true });
    expect(outlines()).toHaveLength(1);
    expect(outlines()[0]!.getAttribute("data-members")).toBe("-1,1 0,0 1,-1");
    expect(outlines()[0]!.hasAttribute("data-pulse")).toBe(true);
  });

  it("stay hidden in flow", () => {
    draw(laid(DRONE), { flowing: true });
    expect(outlines()).toHaveLength(0);
  });

  it("stay hidden on the board in upgrade mode, while a flow resonance beside them still draws", () => {
    const shell = new Shell(memorySaveStorage(), () => 5_000_000_000_000);
    shell.boot();
    host = document.createElement("main");
    document.body.append(host);
    act(() => render(h(App, { shell }), host));
    act(() => {
      shell.state.value = laid([...DRONE, ["sine", 1, 0], ["triangle", 2, -1], ["triangle", 0, 1]]);
    });
    const drawn = outlines().map((o) => o.getAttribute("data-members"));
    expect(drawn).toContain("0,1 1,0 2,-1");
    expect(drawn).not.toContain("-1,1 0,0 1,-1");
  });
});

describe("a breather oscillator's Hex detail", () => {
  const texts = (s: GameState, cell: Cell) => hexDetail(s.game.board, s.game.rates, cell).map((line) => line.text);
  const effect = (s: GameState, cell: Cell) => hexDetail(s.game.board, s.game.rates, cell).find((line) => line.effect)?.text;

  it("reads what a breather wakes in upgrade mode and in flow, with no resonance leg", () => {
    const upgrade = laid(DRONE);
    const flow = started(laid(DRONE));
    for (const s of [upgrade, flow]) {
      expect(effect(s, O)).toBe("Wakes in breathers · ×6.0 when it resonates");
      expect(texts(s, O).join("\n")).not.toMatch(/resonance|Resonating/);
    }
  });

  it("reads the factor it would take while it isn't resonating", () => {
    expect(effect(laid([["drone", 0, 0]]), O)).toBe("Wakes in breathers · ×6.0 when it resonates");
    expect(effect(laid([["pad", 0, 0]]), O)).toBe("Wakes in breathers · ×7.0 when it resonates");
  });
});

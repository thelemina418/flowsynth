// @vitest-environment happy-dom
import { h, render } from "preact";
import { act } from "preact/test-utils";
import { afterEach, describe, expect, it } from "vitest";
import { begin, giveHabit } from "../../engine/fixtures";
import { D } from "../../engine/num";
import { createInitialState } from "../../engine/state";
import type { GameState } from "../../engine/types";
import { memorySaveStorage } from "../shared-save";
import { App } from "../shell/App";
import { Shell } from "../shell/shell";

// The console's Auto toggle (spec chunk 07, issue #76): at the strip's
// head from Demo on, absent in Sketch. Clear outline when available, firm
// inset when on (aria-pressed). Turning it on in upgrade mode buys the
// cheapest faders at once.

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
  act(() => void (shell.state.value = state));
  return shell;
}

function withNous(nous: number, arc: "sketch" | "demo"): GameState {
  const s = createInitialState();
  s.game.nous = D(nous);
  s.game.board.arc = arc;
  return s;
}

const toggle = () => host.querySelector<HTMLButtonElement>("[data-console] [data-auto]");
const readouts = () => [...host.querySelectorAll<HTMLElement>("[data-console] .fader-readout")].map((r) => r.textContent);
const click = (el: HTMLElement) => act(() => void el.dispatchEvent(new MouseEvent("click", { bubbles: true })));

describe("the Auto toggle", () => {
  it("is absent in Sketch", () => {
    mount(withNous(10, "sketch"));
    expect(host.querySelector("[data-console]")).not.toBeNull();
    expect(toggle()).toBeNull();
  });

  it("sits at the head of the strip in Demo, off, and buys the cheapest faders when turned on", () => {
    const shell = mount(withNous(100, "demo"));
    const auto = toggle()!;
    expect(auto.textContent).toBe("Auto");
    expect(auto.getAttribute("aria-pressed")).toBe("false");
    expect(host.querySelector("[data-console] button")).toBe(auto);
    click(auto);
    expect(toggle()!.getAttribute("aria-pressed")).toBe("true");
    expect(shell.state.value.game.console.autoBuy).toBe(true);
    expect(readouts().slice(0, 3)).toEqual(["Sine · 2 · 26", "Triangle · 2 · 39", "Flywheel · 1 · 40"]);
    click(toggle()!);
    expect(toggle()!.getAttribute("aria-pressed")).toBe("false");
  });

  it("with Auto on, buys at a session's end", () => {
    const s = withNous(0, "demo");
    s.game.console.autoBuy = true;
    s.game.console.shown.console = true;
    giveHabit(s, "Piano", "engineer");
    begin(s, null, 0);
    const shell = mount(s);
    act(() => void (shell.state.value = { ...shell.state.value, game: { ...shell.state.value.game, nous: D(100) } }));
    act(() => shell.end());
    expect(shell.state.value.game.console.channels).toEqual({ sine: 2, triangle: 2, flywheel: 1 });
  });
});

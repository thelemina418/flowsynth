import { describe, expect, it } from "vitest";
import { apply } from "./apply";
import { autoBuyShown } from "./console";
import { entriesOf } from "./encyclopedia";
import { advanceIn, applyIn, begin, fresh, giveHabit } from "./fixtures";
import { D } from "./num";
import { deserialize, serialize } from "./save";
import { cloneState } from "./state";
import type { GameState } from "./types";

// Console auto-buy (spec chunk 07, issue #76): Demo grants a console Auto
// toggle. With it on, every entry into upgrade mode buys the cheapest
// affordable channel or bus fader, a level at a time, until none is
// affordable. It never buys a master fader and never runs in `advance`.

const SINE = { kind: "channel", type: "sine" } as const;

function inDemo(): GameState {
  const s = fresh();
  s.game.board.arc = "demo";
  return s;
}

function autoOn(): GameState {
  const s = inDemo();
  expect(applyIn(s, { type: "setAutoBuy", on: true }).ok).toBe(true);
  return s;
}

// A fresh board has Sine, Triangle and Flywheel channels at bases 10, 15
// and 25, each level × 1.6. From 100 ν the cheapest goes first: Sine 10,
// Triangle 15, Sine 16, Triangle 24, Flywheel 25 (90 in all). The next
// levels (Sine 25.6, Triangle 38.4, Flywheel 40) are out of reach of the
// 10 left, and the buses' 5 000 always were.
const HUNDRED_BUYS = { channels: { sine: 2, triangle: 2, flywheel: 1 }, left: 10 };

function sessionRunning(s: GameState): void {
  giveHabit(s, "Piano", "engineer");
  expect(begin(s, null, 0).ok).toBe(true);
}

describe("the Auto toggle", () => {
  it("is refused in Sketch, leaving the state as it was, and isn't shown", () => {
    const s = fresh();
    expect(autoBuyShown(s)).toBe(false);
    const result = apply(s, { type: "setAutoBuy", on: true });
    expect(result.ok).toBe(false);
    expect(result.state).toBe(s);
  });

  it("is shown and accepted from the first prestige on, and starts off", () => {
    const s = fresh();
    s.game.eraNous = D(1e6);
    expect(applyIn(s, { type: "prestige" }).ok).toBe(true);
    expect(autoBuyShown(s)).toBe(true);
    expect(s.game.console.autoBuy).toBe(false);
    expect(applyIn(s, { type: "setAutoBuy", on: true }).ok).toBe(true);
    expect(s.game.console.autoBuy).toBe(true);
  });

  it("is named by a console line in the Encyclopedia's Prestige entry", () => {
    const s = inDemo();
    s.game.eraNous = D(1e6);
    // A commit while Prestige is the Goal reveals its entry.
    applyIn(s, { type: "readEntry", id: "walls" });
    const prestige = entriesOf(s).find((e) => e.id === "prestige")!;
    expect(prestige.lines.filter((line) => line.startsWith("Console · Auto"))).toHaveLength(1);
  });

  it("buys at once when turned on in upgrade mode", () => {
    const s = inDemo();
    s.game.nous = D(100);
    applyIn(s, { type: "setAutoBuy", on: true });
    expect(s.game.console.channels).toEqual(HUNDRED_BUYS.channels);
    expect(s.game.nous.toNumber()).toBeCloseTo(HUNDRED_BUYS.left, 9);
    expect(s.game.console.buses).toEqual({});
  });

  it("buys nothing when turned off, and leaves the console's manual clicks working", () => {
    const s = autoOn();
    expect(applyIn(s, { type: "setAutoBuy", on: false }).ok).toBe(true);
    s.game.nous = D(100);
    applyIn(s, { type: "endSession", now: 0 });
    expect(applyIn(s, { type: "buyFader", fader: SINE }).ok).toBe(true);
    expect(s.game.console.channels.sine).toBe(1);
  });

  it("turned on in flow, is accepted and buys nothing until the session ends", () => {
    const s = inDemo();
    sessionRunning(s);
    s.game.nous = D(100);
    const before = cloneState(s);
    expect(applyIn(s, { type: "setAutoBuy", on: true }).ok).toBe(true);
    expect(s.game.console.channels).toEqual(before.game.console.channels);
    expect(s.game.console.buses).toEqual(before.game.console.buses);
    expect(s.game.nous.toNumber()).toBe(100);
    expect(applyIn(s, { type: "endSession", now: 1 }).ok).toBe(true);
    expect(s.game.console.channels).toEqual(HUNDRED_BUYS.channels);
  });
});

describe("an auto-buy run", () => {
  it("at a session end buys the cheapest fader a level at a time until none is affordable", () => {
    const s = autoOn();
    sessionRunning(s);
    s.game.nous = D(100);
    applyIn(s, { type: "endSession", now: 1 });
    expect(s.game.console.channels).toEqual(HUNDRED_BUYS.channels);
    expect(s.game.nous.toNumber()).toBeCloseTo(HUNDRED_BUYS.left, 9);
  });

  it("moves to the cheaper of a channel and a bus, ties in console order", () => {
    const s = autoOn();
    // Every channel at level 18 costs at least 10 × 1.6^18 ≈ 47 223, so
    // the Oscillators bus (5 000) and then the Modulators bus (5 000, a
    // tie broken by console order) come first, then their 8 000s.
    const channels = { sine: 18, triangle: 18, flywheel: 18 };
    s.game.console.channels = { ...channels };
    s.game.nous = D(26_000);
    applyIn(s, { type: "setAutoBuy", on: false });
    applyIn(s, { type: "setAutoBuy", on: true });
    expect(s.game.console.buses).toEqual({ oscillator: 2, modulator: 2 });
    expect(s.game.console.channels).toEqual(channels);
    expect(s.game.nous.toNumber()).toBeCloseTo(0, 6);
  });

  it("never spends Arete on a master fader", () => {
    const s = autoOn();
    s.game.arete = D(50);
    s.game.nous = D(100);
    applyIn(s, { type: "setAutoBuy", on: false });
    applyIn(s, { type: "setAutoBuy", on: true });
    expect(s.game.console.master).toEqual({});
    expect(s.game.arete.toNumber()).toBe(50);
  });

  it("runs when a breather is ended early, and when its result is dismissed", () => {
    const s = autoOn();
    s.game.breather.banked = { seconds: 300 };
    expect(applyIn(s, { type: "takeBreather", now: 0 }).ok).toBe(true);
    s.game.nous = D(10);
    expect(applyIn(s, { type: "endBreatherEarly" }).ok).toBe(true);
    expect(s.game.console.channels.sine).toBe(1);

    applyIn(s, { type: "takeBreather", now: 0 });
    advanceIn(s, 300, "breather");
    expect(s.game.mode).toBe("upgrade");
    // The breather completed inside `advance`, which never buys: the run
    // waits for the result's dismissal. Triangle's 15 is the cheapest.
    s.game.nous = D(15);
    expect(s.game.console.channels).toEqual({ sine: 1 });
    expect(applyIn(s, { type: "dismissBreatherResult" }).ok).toBe(true);
    expect(s.game.console.channels).toEqual({ sine: 1, triangle: 1 });
  });

  it("after a prestige finds no ν to spend, keeps Auto on, and leaves the Arete banked", () => {
    const s = autoOn();
    s.game.eraNous = D(1e6);
    s.game.nous = D(100);
    expect(applyIn(s, { type: "prestige" }).ok).toBe(true);
    expect(s.game.console.autoBuy).toBe(true);
    expect(s.game.console.channels).toEqual({});
    expect(s.game.console.master).toEqual({});
    expect(s.game.arete.toNumber()).toBeGreaterThan(0);
  });

  it("never runs in `advance` during flow, paused or a breather", () => {
    const s = autoOn();
    sessionRunning(s);
    s.game.nous = D(100);
    advanceIn(s, 60, "flow");
    expect(s.game.console.channels).toEqual({});
    applyIn(s, { type: "pauseSession" });
    advanceIn(s, 60, "flow");
    expect(s.game.console.channels).toEqual({});
    applyIn(s, { type: "resumeSession" });
    applyIn(s, { type: "endSession", now: 2 });
    s.game.breather.banked = { seconds: 300 };
    s.game.summary = null;
    applyIn(s, { type: "takeBreather", now: 0 });
    const levels = { ...s.game.console.channels };
    s.game.nous = D(1e3);
    advanceIn(s, 100, "breather");
    expect(s.game.console.channels).toEqual(levels);
  });
});

describe("the Auto toggle in a save", () => {
  it("round-trips", () => {
    const s = autoOn();
    expect(deserialize(serialize(s, 0)).state!.game.console.autoBuy).toBe(true);
  });

  it("reads off when the field is absent", () => {
    const s = autoOn();
    const raw = JSON.parse(serialize(s, 0));
    delete raw.state.game.console.autoBuy;
    expect(deserialize(JSON.stringify(raw)).state!.game.console.autoBuy).toBe(false);
  });
});

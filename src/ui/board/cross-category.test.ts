import { describe, expect, it } from "vitest";
import { applyIn, fresh, ownCells } from "../../engine/fixtures";
import { cellKey, cellsWithin, type Cell } from "../../engine/hex";
import type { GameState, ModuleType } from "../../engine/types";
import { hexDetail } from "./hexReadout";
import { outlinesOf } from "./Resonances";

// Formant and Noise on the board (issue #75): their resonance outlines and
// Hex detail read exactly as the older patterns do, partners named.

const HOUR = 3600;
const O: Cell = { q: 0, r: 0 };
const NE: Cell = { q: 1, r: -1 };
const E: Cell = { q: 1, r: 0 };
const SW: Cell = { q: -1, r: 1 };

// The Sketch board owned, Engineer Lv 8 (Formant and Noise long arrived),
// Roadie and Mixer open.
function board(): GameState {
  const s = fresh();
  s.records.classCredit.engineer = 23 * HOUR;
  ownCells(s, cellsWithin(2));
  s.game.openClasses.push("roadie", "mixer");
  return s;
}

function must(s: GameState, action: Parameters<typeof applyIn>[1]): void {
  const done = applyIn(s, action);
  if (!done.ok) throw new Error(`fixture ${action.type} failed: ${done.reason}`);
}

const place = (s: GameState, module: ModuleType, cell: Cell) => must(s, { type: "placeModule", module, cell });
const effectLine = (s: GameState, cell: Cell) => hexDetail(s.game.board, s.game.rates, cell).find((line) => line.effect)?.text;
const outlines = (s: GameState) => outlinesOf(s.game.rates, s.game.board).map((o) => o.key);
const key = (cells: Cell[]) => cells.map(cellKey).sort().join(" ");

describe("Formant on the board", () => {
  it("resonating, it names the Effect beside it, and one outline joins them", () => {
    const s = board();
    place(s, "formant", O);
    place(s, "reverb", E);
    place(s, "flywheel", SW);
    must(s, { type: "patchCable", cable: "patch", source: SW, target: O });
    expect(effectLine(s, O)).toBe("Resonating ×1 · beside Reverb");
    expect(outlines(s)).toEqual([key([O, E])]);
  });

  it("not resonating, it says what it needs, and draws no outline", () => {
    const s = board();
    place(s, "formant", O);
    place(s, "reverb", E);
    expect(effectLine(s, O)).toBe("Not resonating · needs an Effect beside it and a cable in");
    expect(outlines(s)).toEqual([]);
  });
});

describe("Noise on the board", () => {
  it("resonating, it names its Arm and modulator, and one outline joins all three", () => {
    const s = board();
    place(s, "noise", O);
    place(s, "blade", E);
    place(s, "flywheel", NE);
    expect(effectLine(s, O)).toBe("Resonating ×1 · between Blade–Flywheel");
    expect(outlines(s)).toEqual([key([O, E, NE])]);
  });

  it("not resonating, it says what it needs", () => {
    const s = board();
    place(s, "noise", O);
    expect(effectLine(s, O)).toBe("Not resonating · needs a touching Arm and modulator beside it");
  });
});

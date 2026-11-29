import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { deserialize, serialize } from "./save";

// A genuine chunk-06 v16 save (fixtures/saves/README.md, `v16-chunk06.json`):
// written at the chunk-06 head after the first prestige, with the marked
// Schist conquered, before Mixer, arcs and Auto existed. Chunk 07 reads it
// with only the named differences (spec 07, Testing Decisions): Mixer
// opened, the arc at Demo, Auto off.
const V16_CHUNK06 = readFileSync(new URL("./fixtures/saves/v16-chunk06.json", import.meta.url), "utf8");

describe("a chunk-06 save in chunk 07", () => {
  it("loads with Mixer opened, the arc at Demo and Auto off, and nothing else changed", () => {
    const fixture = JSON.parse(V16_CHUNK06);
    // The fixture is what it says: a prestige, the Schist owned, no Mixer,
    // no arc read but Sketch's, no Auto.
    expect(fixture.state.game.prestiges).toBe(1);
    expect(fixture.state.game.board.open).toContainEqual({ q: -2, r: 1 });
    expect(fixture.state.game.openClasses).not.toContain("mixer");
    expect(fixture.state.game.board.arc ?? "sketch").toBe("sketch");
    expect(fixture.state.game.console.autoBuy).toBeUndefined();

    const loaded = deserialize(V16_CHUNK06);
    expect(loaded.error).toBeUndefined();
    const reread = JSON.parse(serialize(loaded.state!, fixture.savedAt));
    const game = reread.state.game;
    expect(game.openClasses).toEqual([...fixture.state.game.openClasses, "mixer"]);
    expect(game.board.arc).toBe("demo");
    expect(game.console.autoBuy).toBe(false);
    // Mixer open reveals its Effects entry, as any load reveals what holds.
    expect(game.encyclopedia.revealed).toEqual([...fixture.state.game.encyclopedia.revealed, "effects"]);

    game.openClasses = fixture.state.game.openClasses;
    game.board.arc = fixture.state.game.board.arc;
    if (fixture.state.game.console.autoBuy === undefined) delete game.console.autoBuy;
    game.encyclopedia.revealed = fixture.state.game.encyclopedia.revealed;
    expect(reread).toEqual(fixture);
  });
});

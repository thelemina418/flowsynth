import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { wallAt } from "./map";
import { deserialize, serialize } from "./save";

// A genuine chunk-07 v16 save (fixtures/saves/README.md, `v16-chunk07.json`):
// written at the chunk-07 head by its own pace runner, with an Obsidian
// conquered, before Record existed. Chunk 08 reads it with only the named
// difference (spec 08, Testing Decisions): the arc at Record.
const V16_CHUNK07 = readFileSync(new URL("./fixtures/saves/v16-chunk07.json", import.meta.url), "utf8");

describe("a chunk-07 save in chunk 08", () => {
  it("loads in Record, and nothing else changed", () => {
    const fixture = JSON.parse(V16_CHUNK07);
    // The fixture is what it says: Demo, an Obsidian owned.
    expect(fixture.state.game.board.arc).toBe("demo");
    expect(fixture.state.game.board.open.some((c: { q: number; r: number }) => wallAt(c)?.kind === "obsidian")).toBe(true);

    const loaded = deserialize(V16_CHUNK07);
    expect(loaded.error).toBeUndefined();
    const reread = JSON.parse(serialize(loaded.state!, fixture.savedAt));
    expect(reread.state.game.board.arc).toBe("record");

    reread.state.game.board.arc = fixture.state.game.board.arc;
    expect(reread).toEqual(fixture);
  });
});

describe("the save reader derives Record", () => {
  // The chunk-07 save with every Obsidian cell closed again: Demo, with
  // no Obsidian open.
  function withoutObsidian(arc: string): string {
    const fixture = JSON.parse(V16_CHUNK07);
    const board = fixture.state.game.board;
    board.open = board.open.filter((c: { q: number; r: number }) => wallAt(c)?.kind !== "obsidian");
    board.arc = arc;
    return JSON.stringify(fixture);
  }

  it("loads a saved Record with no Obsidian open as Demo", () => {
    const loaded = deserialize(withoutObsidian("record"));
    expect(loaded.error).toBeUndefined();
    expect(loaded.state!.game.board.arc).toBe("demo");
  });

  it("leaves a saved Demo with no Obsidian open at Demo", () => {
    expect(deserialize(withoutObsidian("demo")).state!.game.board.arc).toBe("demo");
  });
});

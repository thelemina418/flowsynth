import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { SAVE_VERSION } from "../engine/constants";
import { serialize, STORAGE_KEY, ORIGINAL_SAVE_KEY, ARCHIVED_ORIGINAL_SAVE_KEY, PRE_V16_ORIGINAL_SAVE_KEY } from "../engine/save";
import { createInitialState } from "../engine/state";
import { SharedSave, memorySaveStorage } from "./shared-save";
import { applyIn, fresh, ownCells } from "../engine/fixtures";
import { cellsWithin } from "../engine/hex";
import { grantsOf } from "../engine/levels";

function memoryStorage() {
  const files = new Map<string, string>();
  return {
    getItem: (key: string) => files.get(key) ?? null,
    setItem: (key: string, value: string) => { files.set(key, value); },
    removeItem: (key: string) => { files.delete(key); },
  };
}
// A fresh state that has completed `count` sessions.
function withCompleted(count: number) {
  const state = createInitialState();
  state.records.sessionsCompleted = count;
  return state;
}

function scenario() {
  const storage = memoryStorage();
  const owner = new SharedSave(storage, () => 1000);
  const state = createInitialState();
  owner.write(state);
  const stored = () => JSON.parse(storage.getItem(STORAGE_KEY)!) as { savedAt: number; state: typeof state };
  const newer = () => storage.setItem(STORAGE_KEY, serialize({ ...state, records: { ...state.records, sessionsCompleted: 777 } }, 2000));
  return { owner, state, storage, stored, newer };
}

describe("shared-save ownership (ADR-0032)", () => {
  it("refuses an older owner without adopting or mutating its working progress", () => {
    const { owner, state, stored, newer } = scenario();
    newer();
    state.records.sessionsCompleted = 999;
    expect(owner.write(state)).toBe("refused");
    expect(stored().state.records.sessionsCompleted).toBe(777);
    expect(state.records.sessionsCompleted).toBe(999);
    expect(owner.isNewer()).toBe(true);
  });

  it("the owner holding the newest state writes normally", () => {
    const { owner, state, storage, stored } = scenario();
    storage.setItem(STORAGE_KEY, serialize(state, 999));
    state.records.sessionsCompleted = 999;
    expect(owner.write(state)).toBe("written");
    expect(stored().state.records.sessionsCompleted).toBe(999);
    expect(stored().savedAt).toBe(1000);
  });

  it("an exact timestamp tie permits a legitimate write", () => {
    const { owner, state, stored } = scenario();
    state.records.sessionsCompleted = 555;
    expect(owner.write(state, 1000)).toBe("written");
    expect(stored().state.records.sessionsCompleted).toBe(555);
  });

  it.each([
    ["absent", null],
    ["malformed JSON", "{not json"],
    ["JSON null", "null"],
    ["missing stamp", "{}"],
    ["non-numeric stamp", '{"savedAt":"2000"}'],
    ["non-finite stamp", '{"savedAt":1e999}'],
  ])("a slot with %s never blocks an attempted write", (_label, raw) => {
    const { state } = scenario();
    const storage = { getItem: () => raw, setItem: (_key: string, value: string) => { saved = value; }, removeItem: () => {} };
    let saved = "";
    const owner = new SharedSave(storage, () => 1000);
    expect(owner.isNewer()).toBe(false);
    expect(owner.write(state)).toBe("written");
    expect(JSON.parse(saved).savedAt).toBe(1000);
  });

  it("a forced write deliberately replaces a newer shared save", () => {
    const { owner, state, stored, newer } = scenario();
    newer();
    state.records.sessionsCompleted = 555;
    expect(owner.write(state, 1000, true)).toBe("written");
    expect(stored().state.records.sessionsCompleted).toBe(555);
    expect(owner.isNewer()).toBe(false);
  });

  it("two owners share the slot while keeping their incorporated progress independent", () => {
    const { owner, state, storage } = scenario();
    const other = new SharedSave(storage, () => 2000);
    const loaded = other.load();
    if (!loaded || "error" in loaded) throw new Error("expected a readable save");
    other.incorporate(loaded.savedAt);
    loaded.state.records.sessionsCompleted = 777;
    expect(other.write(loaded.state)).toBe("written");
    expect(owner.write(state)).toBe("refused");
    const adopted = owner.load();
    if (!adopted || "error" in adopted) throw new Error("expected newer progress");
    owner.incorporate(adopted.savedAt);
    expect(owner.write(adopted.state, 2001)).toBe("written");
    expect(other.isNewer()).toBe(true);
  });

  it("a successful read does not claim progress until the caller incorporates it", () => {
    const { owner, newer } = scenario();
    newer();
    const loaded = owner.load();
    if (!loaded || "error" in loaded) throw new Error("expected newer progress");
    expect(owner.isNewer()).toBe(true);
    owner.incorporate(loaded.savedAt);
    expect(owner.isNewer()).toBe(false);
  });

  it("a rejected-version save records its stamp so fresh progress can replace it", () => {
    const { owner, storage, state, stored } = scenario();
    storage.setItem(STORAGE_KEY, JSON.stringify({ app: "flowsynth", version: 1, savedAt: 2000, state: {} }));
    expect(owner.load()).toHaveProperty("error");
    expect(owner.write(state)).toBe("written");
    expect(JSON.parse(storage.getItem(STORAGE_KEY)!).version).toBe(SAVE_VERSION);
    expect(stored().savedAt).toBe(1000);
  });

  // Save v16 (issue #18): a newer build's save is refused and never
  // overwritten — not by an ordinary write, not by a forced one, and not
  // when its stamp is older than this tab's.
  it("a newer-version save loads as refused and its stored text is left untouched", () => {
    const { owner, storage, state } = scenario();
    const future = serialize(state, 500).replace(`"version": ${SAVE_VERSION}`, `"version": ${SAVE_VERSION + 1}`);
    storage.setItem(STORAGE_KEY, future);
    expect(owner.load()).toMatchObject({ newerVersion: true });
    expect(owner.write(state, 3000)).toBe("refused");
    expect(owner.write(state, 3000, true)).toBe("refused");
    expect(storage.getItem(STORAGE_KEY)).toBe(future);
  });

  it("a newer build writing the slot mid-session is never overwritten, even by a forced save", () => {
    const { owner, storage, state } = scenario();
    const future = serialize(state, 500).replace(`"version": ${SAVE_VERSION}`, `"version": ${SAVE_VERSION + 1}`);
    storage.setItem(STORAGE_KEY, future);
    expect(owner.write(state, 3000, true)).toBe("refused");
    expect(storage.getItem(STORAGE_KEY)).toBe(future);
  });

  it("a recovery adoption never replaces a newer build's save", () => {
    const { owner, storage, state } = scenario();
    const future = serialize(state, 500).replace(`"version": ${SAVE_VERSION}`, `"version": ${SAVE_VERSION + 1}`);
    storage.setItem(STORAGE_KEY, future);
    expect(owner.adoptRecovered("source bytes", createInitialState(), 1000)).toBe(false);
    expect(storage.getItem(STORAGE_KEY)).toBe(future);
    expect(storage.getItem(ORIGINAL_SAVE_KEY)).not.toBe("source bytes");
  });

  it("a missing or invalid load timestamp uses controlled wall time without fabricating new shared progress", () => {
    const { owner, state, storage } = scenario();
    const file = JSON.parse(serialize(state, 2000));
    delete file.savedAt;
    storage.setItem(STORAGE_KEY, JSON.stringify(file));
    expect(owner.load()).toMatchObject({ savedAt: 1000 });
    expect(owner.isNewer()).toBe(false);
  });

  it("import parsing never claims ownership of a rejected file", () => {
    const { owner, state, newer } = scenario();
    newer();
    expect(owner.parse(JSON.stringify({ app: "flowsynth", version: 1, savedAt: 5000, state: {} }))).toHaveProperty("error");
    expect(owner.write(state)).toBe("refused");
  });

  it("storage read failures prevent replacing an unreadable original", () => {
    let saved = "";
    const owner = new SharedSave({
      getItem: () => { throw new Error("denied read"); },
      removeItem: () => { throw new Error("denied removal"); },
      setItem: (_key, value) => { saved = value; },
    }, () => 1000);
    expect(owner.load()).toBeNull();
    expect(owner.isNewer()).toBe(false);
    expect(owner.write(createInitialState())).toBe("failed");
    expect(saved).toBe("");
  });

  it("failed writes do not claim a stamp or hide later external progress", () => {
    const { storage, state } = scenario();
    const owner = new SharedSave({
      getItem: storage.getItem,
      removeItem: storage.removeItem,
      setItem: () => { throw new Error("quota exceeded"); },
    }, () => 3000);
    owner.incorporate(1000);
    expect(owner.write(state)).toBe("failed");
    storage.setItem(STORAGE_KEY, serialize({ ...state, records: { ...state.records, sessionsCompleted: 777 } }, 2000));
    expect(owner.isNewer()).toBe(true);
    expect(owner.write(state)).toBe("refused");
  });
});

// Chunk 08's Record state (spec 08 story 69): a stale tab's Sync patch,
// or its state carrying the Corundum burst, never overwrites the newer
// save another tab wrote.
describe("a stale tab's Record state (ADR-0032)", () => {
  // Two tabs on one slot, both loaded at 1000: the Sketch board owned, the
  // Engineer and Producer at 23 h (the Sync has arrived).
  function tabs() {
    const storage = memoryStorage();
    const state = fresh();
    state.records.classCredit.engineer = 23 * 3600;
    state.records.classCredit.producer = 23 * 3600;
    ownCells(state, cellsWithin(2));
    state.game.openClasses.push("roadie", "mixer");
    const stale = new SharedSave(storage, () => 1000);
    stale.write(state);
    const newer = structuredClone(state);
    newer.records.sessionsCompleted = 777;
    storage.setItem(STORAGE_KEY, serialize(newer, 2000));
    const stored = () => JSON.parse(storage.getItem(STORAGE_KEY)!) as { savedAt: number; state: typeof state };
    return { state, stale, stored };
  }

  it("a stale tab's Sync patch is refused, and the newer save keeps no Sync", () => {
    const { state, stale, stored } = tabs();
    for (const [module, cell] of [["sine", { q: 0, r: 0 }], ["saw", { q: -2, r: 2 }]] as const) {
      expect(applyIn(state, { type: "placeModule", module, cell }).ok).toBe(true);
    }
    expect(applyIn(state, { type: "patchCable", cable: "sync", source: { q: 0, r: 0 }, target: { q: -2, r: 2 } }).ok).toBe(true);
    expect(stale.write(state)).toBe("refused");
    expect(stored().state.records.sessionsCompleted).toBe(777);
    expect(stored().state.game.board.cables.some((c) => c.type === "sync")).toBe(false);
  });

  it("a stale tab carrying the burst is refused, and the newer save carries none", () => {
    const { state, stale, stored } = tabs();
    ownCells(state, [{ q: 4, r: 0 }]);
    expect(grantsOf(state).arrived).toContain("ram");
    expect(stale.write(state)).toBe("refused");
    expect(stored().state.records.sessionsCompleted).toBe(777);
    expect(stored().state.game.board.open.some((c) => c.q === 4 && c.r === 0)).toBe(false);
  });
});

describe("the original-bytes backup (issue #486)", () => {
  it("a loaded save's raw bytes are retained before anything can replace them", () => {
    const storage = memoryStorage();
    const raw = serialize(withCompleted(123), 500);
    storage.setItem(STORAGE_KEY, raw);
    const owner = new SharedSave(storage, () => 1000);
    expect(owner.load()).not.toHaveProperty("error");
    expect(storage.getItem(ORIGINAL_SAVE_KEY)).toBe(raw);
    // Ordinary saves move the main slot; the retained bytes stand.
    owner.incorporate(500);
    expect(owner.write(withCompleted(5), 1000)).toBe("written");
    expect(storage.getItem(STORAGE_KEY)).not.toBe(raw);
    expect(storage.getItem(ORIGINAL_SAVE_KEY)).toBe(raw);
  });

  it("a rejected save's bytes are retained too — the corrupt original is the recovery source", () => {
    const storage = memoryStorage();
    const raw = JSON.stringify({ app: "flowsynth", version: 1, savedAt: 500, state: { nous: null } });
    storage.setItem(STORAGE_KEY, raw);
    const owner = new SharedSave(storage, () => 1000);
    expect(owner.load()).toHaveProperty("error");
    expect(storage.getItem(ORIGINAL_SAVE_KEY)).toBe(raw);
  });

  it("a refused write leaves the last valid save and the retained original byte-identical", () => {
    const storage = memoryStorage();
    const raw = serialize(createInitialState(), 500);
    storage.setItem(STORAGE_KEY, raw);
    const owner = new SharedSave(storage, () => 1000);
    owner.load();
    owner.incorporate(500); // the loaded save is this owner's to replace
    const broken = createInitialState();
    broken.records.sessionsCompleted = Infinity; // serialize refuses: JSON would write null
    expect(owner.write(broken, 1000)).toBe("failed");
    expect(storage.getItem(STORAGE_KEY)).toBe(raw);
    expect(storage.getItem(ORIGINAL_SAVE_KEY)).toBe(raw);
  });

  it("a later boot never overwrites the retained original with newer slot bytes", () => {
    const storage = memoryStorage();
    const first = serialize(withCompleted(123), 500);
    storage.setItem(STORAGE_KEY, first);
    const owner = new SharedSave(storage, () => 1000);
    owner.load();
    owner.incorporate(500);
    owner.write(withCompleted(999), 1500);
    // A new day's boot reads the newer save; the retained original is the
    // lineage's first-seen bytes, not the newest slot's.
    const owner2 = new SharedSave(storage, () => 2000);
    expect(owner2.load()).not.toHaveProperty("error");
    expect(storage.getItem(ORIGINAL_SAVE_KEY)).toBe(first);
  });

  it("a later boot never overwrites a retained corrupt original with the fresh state's bytes", () => {
    const storage = memoryStorage();
    const corrupt = JSON.stringify({ app: "flowsynth", version: 1, savedAt: 500, state: { nous: null } });
    storage.setItem(STORAGE_KEY, corrupt);
    const owner = new SharedSave(storage, () => 1000);
    expect(owner.load()).toHaveProperty("error");
    expect(owner.write(createInitialState(), 1000)).toBe("written"); // the fresh state replaces the rejected save
    const owner2 = new SharedSave(storage, () => 2000);
    expect(owner2.load()).not.toHaveProperty("error");
    expect(storage.getItem(ORIGINAL_SAVE_KEY)).toBe(corrupt); // the corrupt original survives
  });

  it("the retained slot takes an applied import's source bytes", () => {
    const storage = memoryStorage();
    const first = serialize(createInitialState(), 500);
    storage.setItem(STORAGE_KEY, first);
    const owner = new SharedSave(storage, () => 1000);
    owner.load();
    const imported = serialize(withCompleted(9), 750);
    owner.parse(imported); // the parse the import applies
    owner.retain(imported);
    expect(storage.getItem(ORIGINAL_SAVE_KEY)).toBe(imported);
  });
});

describe("review regressions: retain before replacement (#486)", () => {
  it.each([false, true])("backup denial protects the primary save, force=%s, then retries", (force) => {
    const files = memoryStorage();
    const raw = serialize(createInitialState(), 500);
    files.setItem(STORAGE_KEY, raw);
    let denyBackup = true;
    const storage = {
      getItem: files.getItem,
      removeItem: files.removeItem,
      setItem: (key: string, value: string) => {
        if (key === ORIGINAL_SAVE_KEY && denyBackup) throw new Error("quota exceeded");
        files.setItem(key, value);
      },
    };
    const owner = new SharedSave(storage);
    expect(owner.load()).toHaveProperty("state");
    owner.incorporate(500);
    expect(owner.write(createInitialState(), 1000, force)).toBe("failed");
    expect(files.getItem(STORAGE_KEY)).toBe(raw);
    expect(files.getItem(ORIGINAL_SAVE_KEY)).toBeNull();
    denyBackup = false;
    expect(owner.write(createInitialState(), 1000, force)).toBe("written");
    expect(files.getItem(ORIGINAL_SAVE_KEY)).toBe(raw);
    expect(files.getItem(STORAGE_KEY)).not.toBe(raw);
  });

  it("a write without a prior load retains the source first", () => {
    const storage = memoryStorage();
    const raw = "{corrupt original";
    storage.setItem(STORAGE_KEY, raw);
    expect(new SharedSave(storage).write(createInitialState(), 1000)).toBe("written");
    expect(storage.getItem(ORIGINAL_SAVE_KEY)).toBe(raw);
  });

  it("isolated memory storage keeps the primary and backup slots separate", () => {
    const storage = memorySaveStorage();
    storage.setItem(STORAGE_KEY, "primary");
    storage.setItem(ORIGINAL_SAVE_KEY, "original");
    expect(storage.getItem(STORAGE_KEY)).toBe("primary");
    expect(storage.getItem(ORIGINAL_SAVE_KEY)).toBe("original");
  });
});

// The lost-money recovery's persistence seam (issue #494): the load that
// detects lost money names the paths and carries the exact bytes, and
// the explicit adoption retains those bytes as the new lineage's
// original before anything replaces the slot.
describe("the lost-money recovery's adoption (issue #494)", () => {
  // A mid-flow v15 save whose provisional bucket serialized to null — the
  // recovery class's own shape.
  function lostMoneyText(): string {
    return JSON.stringify({
      app: "flowsynth",
      version: 15,
      savedAt: 750,
      state: {
        mode: "flow", habits: [], practiceLog: [], sessionRecords: [], notes: [], goals: [], modules: [],
        session: { target: null, elapsed: 60, startedAt: 1, goalSeconds: {}, targetSignaled: false,
          accounting: { creditedSeconds: 60, poolSeconds: 0, bucketNous: null, pendingAwaySeconds: 0, events: [] } },
        summary: null, nextId: 1,
      },
    });
  }

  it("load names the lost paths and carries the exact raw bytes for the recovery choice", () => {
    const storage = memoryStorage();
    const raw = lostMoneyText();
    storage.setItem(STORAGE_KEY, raw);
    const owner = new SharedSave(storage, () => 1000);
    const parsed = owner.load();
    expect(parsed).toHaveProperty("recoveryRequired", true);
    expect((parsed as { lost?: string[] }).lost).toEqual(["session.accounting.bucketNous"]);
    expect((parsed as { raw?: string }).raw).toBe(raw);
    // The protection stands: the owner cannot replace the source until
    // the explicit adoption succeeds.
    expect(owner.write(createInitialState(), 1000, true)).toBe("refused");
    expect(storage.getItem(STORAGE_KEY)).toBe(raw);
  });

  it("adoptRecovered retains the exact source bytes as the original and lifts the protection", () => {
    const storage = memoryStorage();
    const raw = lostMoneyText();
    storage.setItem(STORAGE_KEY, raw);
    const owner = new SharedSave(storage, () => 1000);
    owner.load();
    expect(owner.adoptRecovered(raw, createInitialState(), 1000)).toBe(true);
    expect(storage.getItem(ORIGINAL_SAVE_KEY)).toBe(raw);
    // The recovered lineage writes normally: the slot takes the current
    // bytes, the original stands untouched.
    expect(owner.write(createInitialState(), 1000, true)).toBe("written");
    expect(JSON.parse(storage.getItem(STORAGE_KEY)!).version).toBe(SAVE_VERSION);
    expect(storage.getItem(ORIGINAL_SAVE_KEY)).toBe(raw);
  });

  it("adoptRecovered archives an earlier lineage's backup before retaining the source", () => {
    const storage = memoryStorage();
    const raw = lostMoneyText();
    const earlier = serialize(createInitialState(), 100);
    storage.setItem(STORAGE_KEY, raw);
    storage.setItem(ORIGINAL_SAVE_KEY, earlier);
    const owner = new SharedSave(storage, () => 1000);
    owner.load();
    expect(owner.adoptRecovered(raw, createInitialState(), 1000)).toBe(true);
    expect(storage.getItem(ARCHIVED_ORIGINAL_SAVE_KEY)).toBe(earlier);
    expect(storage.getItem(ORIGINAL_SAVE_KEY)).toBe(raw);
  });

  it.each(["absent", "original", "archive", "same source"])("primary denial restores %s backup slots including absent keys, without advancing ownership", (backups) => {
    const storage = memoryStorage();
    const raw = lostMoneyText();
    storage.setItem(STORAGE_KEY, raw);
    if (backups !== "absent") storage.setItem(ORIGINAL_SAVE_KEY, backups === "same source" ? raw : "earlier original");
    if (backups === "archive") storage.setItem(ARCHIVED_ORIGINAL_SAVE_KEY, "earlier archive");
    const keys = [STORAGE_KEY, ORIGINAL_SAVE_KEY, ARCHIVED_ORIGINAL_SAVE_KEY];
    const before = keys.map((key) => storage.getItem(key));
    let deny = true;
    const owner = new SharedSave({
      ...storage,
      setItem: (key, value) => {
        if (key === STORAGE_KEY && deny) throw new Error("primary denied");
        storage.setItem(key, value);
      },
    });
    owner.load();
    expect(owner.adoptRecovered(raw, createInitialState(), 1000)).toBe(false);
    expect(keys.map((key) => storage.getItem(key))).toEqual(before);
    expect(owner.isNewer()).toBe(true);
    expect(owner.write(createInitialState(), 1000, true)).toBe("refused");
    deny = false;
    expect(owner.adoptRecovered(raw, createInitialState(), 1000)).toBe(true);
    expect(storage.getItem(ORIGINAL_SAVE_KEY)).toBe(raw);
    expect(owner.isNewer()).toBe(false);
    expect(JSON.parse(storage.getItem(STORAGE_KEY)!).version).toBe(SAVE_VERSION);
  });

  it("recovery serialization denial changes no slot and retains protection", () => {
    const storage = memoryStorage();
    const raw = lostMoneyText();
    storage.setItem(STORAGE_KEY, raw);
    const owner = new SharedSave(storage);
    owner.load();
    const broken = createInitialState();
    broken.records.sessionsCompleted = Infinity;
    expect(owner.adoptRecovered(raw, broken, 1000)).toBe(false);
    expect(storage.getItem(STORAGE_KEY)).toBe(raw);
    expect(storage.getItem(ORIGINAL_SAVE_KEY)).toBeNull();
    expect(storage.getItem(ARCHIVED_ORIGINAL_SAVE_KEY)).toBeNull();
    expect(owner.write(createInitialState(), 1000, true)).toBe("refused");
  });

  it("rollback denial reports its limit honestly and leaves the primary protected", () => {
    const storage = memoryStorage();
    const raw = lostMoneyText();
    storage.setItem(STORAGE_KEY, raw);
    const owner = new SharedSave({
      ...storage,
      setItem: (key, value) => {
        if (key === STORAGE_KEY) throw new Error("primary denied");
        storage.setItem(key, value);
      },
      removeItem: () => { throw new Error("removal denied"); },
    });
    owner.load();
    expect(() => owner.adoptRecovered(raw, createInitialState(), 1000)).toThrow("backup restoration was denied");
    expect(storage.getItem(STORAGE_KEY)).toBe(raw);
    expect(owner.write(createInitialState(), 1000, true)).toBe("refused");
  });

  it("adoptRecovered denied keeps the protection: neither slot moves", () => {
    const storage = memoryStorage();
    const raw = lostMoneyText();
    const earlier = serialize(createInitialState(), 100);
    storage.setItem(STORAGE_KEY, raw);
    storage.setItem(ORIGINAL_SAVE_KEY, earlier);
    const denied = {
      getItem: (key: string) => storage.getItem(key),
      removeItem: storage.removeItem,
      setItem: (key: string, value: string) => {
        if (key === ARCHIVED_ORIGINAL_SAVE_KEY) throw new Error("quota exceeded");
        storage.setItem(key, value);
      },
    };
    const owner = new SharedSave(denied, () => 1000);
    owner.load();
    expect(owner.adoptRecovered(raw, createInitialState(), 1000)).toBe(false);
    expect(storage.getItem(STORAGE_KEY)).toBe(raw);
    expect(storage.getItem(ORIGINAL_SAVE_KEY)).toBe(earlier);
    // The protection stands: no save replaces the source.
    expect(owner.write(createInitialState(), 1000, true)).toBe("refused");
  });
});

// The one-time v15 → v16 migration (issue #19): the original bytes of any
// save older than v16 are kept under the pre-v16 key before the first v16
// write can replace them. A pre-v15 save is refused plainly and kept the
// same way (ADR-0017's pattern).
describe("the pre-v16 original (issue #19)", () => {
  const V15 = readFileSync(new URL("../engine/fixtures/saves/v15-migration.json", import.meta.url), "utf8");
  const V14 = JSON.stringify({ app: "flowsynth", version: 14, savedAt: 600, state: { mode: "upgrade" } });

  it("a v15 save migrates on load and its exact text is kept under the pre-v16 key before the first v16 write", () => {
    const storage = memoryStorage();
    storage.setItem(ORIGINAL_SAVE_KEY, "an earlier lineage's original");
    storage.setItem(STORAGE_KEY, V15);
    const owner = new SharedSave(storage, () => 1000);
    const loaded = owner.load();
    if (!loaded || "error" in loaded) throw new Error("expected the v15 save to migrate");
    expect(loaded.state.game.legacyLine).toBe("Legacy era · 4 modules · archived");
    owner.incorporate(loaded.savedAt);
    expect(owner.write(loaded.state, loaded.savedAt + 1000)).toBe("written");
    expect(storage.getItem(PRE_V16_ORIGINAL_SAVE_KEY)).toBe(V15);
    expect(JSON.parse(storage.getItem(STORAGE_KEY)!).version).toBe(SAVE_VERSION);
  });

  it("a v15 save written without a prior load is kept before the write replaces it", () => {
    const storage = memoryStorage();
    storage.setItem(STORAGE_KEY, V15);
    const owner = new SharedSave(storage, () => 1000);
    expect(owner.write(createInitialState(), 2000, true)).toBe("written");
    expect(storage.getItem(PRE_V16_ORIGINAL_SAVE_KEY)).toBe(V15);
  });

  it("a denied pre-v16 retention refuses the v16 write rather than lose the original", () => {
    const storage = memoryStorage();
    storage.setItem(STORAGE_KEY, V15);
    const denying = { ...storage, setItem: (key: string, value: string) => {
      if (key === PRE_V16_ORIGINAL_SAVE_KEY) throw new Error("quota exceeded");
      storage.setItem(key, value);
    } };
    const owner = new SharedSave(denying, () => 1000);
    expect(owner.write(createInitialState(), 2000, true)).toBe("failed");
    expect(storage.getItem(STORAGE_KEY)).toBe(V15);
  });

  it("an imported v15 save is kept under the pre-v16 key with the lineage's original", () => {
    const storage = memoryStorage();
    const owner = new SharedSave(storage, () => 1000);
    expect(owner.retain(V15)).toBe(true);
    expect(storage.getItem(PRE_V16_ORIGINAL_SAVE_KEY)).toBe(V15);
    expect(storage.getItem(ORIGINAL_SAVE_KEY)).toBe(V15);
  });

  it("a pre-v15 save is refused with a plain message, and its original is kept when fresh play replaces it", () => {
    const storage = memoryStorage();
    storage.setItem(ORIGINAL_SAVE_KEY, "an earlier lineage's original");
    storage.setItem(STORAGE_KEY, V14);
    const owner = new SharedSave(storage, () => 1000);
    const loaded = owner.load();
    expect(loaded).toEqual({
      error: "This save is from an older version of Flowsynth (v14) and can't be read here. It's kept as it was, and the game starts fresh.",
      olderVersion: 14,
    });
    expect(owner.write(createInitialState(), 2000)).toBe("written");
    expect(storage.getItem(PRE_V16_ORIGINAL_SAVE_KEY)).toBe(V14);
  });

  it("a lost-money v15 save adopted through recovery is kept under the pre-v16 key", () => {
    const lost = JSON.stringify({ app: "flowsynth", version: 15, savedAt: 750, state: {
      mode: "flow", habits: [], practiceLog: [], sessionRecords: [], notes: [], goals: [], modules: [],
      session: { target: null, elapsed: 60, startedAt: 1, goalSeconds: {}, targetSignaled: false,
        accounting: { creditedSeconds: 60, poolSeconds: 0, bucketNous: null, pendingAwaySeconds: 0, events: [] } },
      summary: null, nextId: 1 } });
    const storage = memoryStorage();
    storage.setItem(STORAGE_KEY, lost);
    const owner = new SharedSave(storage, () => 1000);
    expect(owner.load()).toMatchObject({ recoveryRequired: true });
    const recovered = owner.parseRecovered(lost);
    if ("error" in recovered) throw new Error("expected recovery");
    expect(owner.adoptRecovered(lost, recovered.state, recovered.savedAt)).toBe(true);
    expect(storage.getItem(PRE_V16_ORIGINAL_SAVE_KEY)).toBe(lost);
  });

  it("a second pre-v16 original never displaces the first: the earlier one moves to the key's history", () => {
    const storage = memoryStorage();
    storage.setItem(STORAGE_KEY, V14);
    const owner = new SharedSave(storage, () => 1000);
    owner.load();
    owner.write(createInitialState(), 2000);
    expect(owner.retain(V15)).toBe(true);
    expect(storage.getItem(PRE_V16_ORIGINAL_SAVE_KEY)).toBe(V15);
    expect(storage.getItem(`${PRE_V16_ORIGINAL_SAVE_KEY}.1`)).toBe(V14);
  });
});

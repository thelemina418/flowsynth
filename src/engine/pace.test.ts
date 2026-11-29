import { describe, expect, it } from "vitest";
import { applyIn, giveHabit, giveOscillators, giveProducer, openRoadie, ownCells } from "./fixtures";
import { buyCheapestFader, creditedHoursOf, secondsToFall, DEFAULT_TENDING, followGoal, goalWalls, formatPaceReport, placeAllowanceGreedily, prestigeWhenWorthwhile, PROGRESSION_MILESTONES, runPace, type MilestoneProbe, type PaceTurn } from "./pace";
import { D, gt } from "./num";
import { wallAt } from "./map";
import { cellsWithin, distance } from "./hex";
import { PRESTIGE_AT } from "./era";
import { grantsOf } from "./levels";
import { cloneState, createInitialState } from "./state";
import { advance } from "./advance";
import { apply } from "./apply";
import type { GameState } from "./types";

// The pace runner (spec chunk 01, issue #20): a scripted reasonable player
// driven through `apply` and `advance`. Its numbers are consulted, never
// asserted; these tests pin the report's shape and its dry-stretch flag.

describe("the pace report", () => {
  it("lists every progression-map milestone beside its target, reached or not", () => {
    const report = runPace({ creditedHours: 3 });
    const ids = report.milestones.map((m) => m.id);
    expect(ids).toEqual(expect.arrayContaining([
      "wall:shale", "wall:corundum",
      "class-open:engineer", "class-open:roadie", "class-open:mixer",
      "class-level-5:producer",
      "first-prestige",
      "arc:demo", "arc:record", "first-retarget",
      "gate:obsidian", "gate:corundum", "gate:master",
    ]));
    for (const m of report.milestones) {
      expect(typeof m.label).toBe("string");
      expect(typeof m.target).toBe("string");
      expect(m.reachedAtHours === null || typeof m.reachedAtHours === "number").toBe(true);
    }
    expect(report.creditedHours).toBeGreaterThanOrEqual(3);
    expect(report.sessions).toBeGreaterThan(0);
    expect(Array.isArray(report.dryStretches)).toBe(true);
  });
});

describe("dry stretches", () => {
  // Two synthetic milestones: one at 1h credited, the next at 4h. Flow is
  // read each minute, so they land on the hour.
  const synthetic: MilestoneProbe[] = [
    { id: "a", label: "A", target: "1h", reached: (s) => creditedHoursOf(s) >= 1 },
    { id: "b", label: "B", target: "4h", reached: (s) => creditedHoursOf(s) >= 4 },
  ];

  it("flags a stretch over 2 credited hours with no new milestone", () => {
    const report = runPace({ creditedHours: 5, milestones: synthetic });
    expect(report.dryStretches).toHaveLength(1);
    expect(report.dryStretches[0]!.fromHours).toBeCloseTo(1);
    expect(report.dryStretches[0]!.toHours).toBeCloseTo(4);
  });

  it("flags the tail from the last milestone to the end of the run", () => {
    const report = runPace({ creditedHours: 3, milestones: [] });
    expect(report.dryStretches).toEqual([{ fromHours: 0, toHours: expect.closeTo(10 / 3) }]);
  });
});

describe("what closes a dry stretch (spec 07 addendum, issue #80)", () => {
  it("a probe that only prints, like an arrival, closes no stretch", () => {
    const probes: MilestoneProbe[] = [
      { id: "a", label: "A", target: "1h", reached: (s) => creditedHoursOf(s) >= 1 },
      { id: "arrives", label: "Arrives", target: "2.5h", reached: (s) => creditedHoursOf(s) >= 2.5, closesStretch: false },
      { id: "b", label: "B", target: "4h", reached: (s) => creditedHoursOf(s) >= 4 },
    ];
    const report = runPace({ creditedHours: 5, milestones: probes });
    expect(report.dryStretches).toEqual([{ fromHours: expect.closeTo(1), toHours: expect.closeTo(4) }]);
    expect(report.milestones.find((m) => m.id === "arrives")!.reachedAtHours).toBeCloseTo(2.5);
  });
});

describe("the counting probes (spec 07 addendum, issue #80)", () => {
  const probe = (id: string) => PROGRESSION_MILESTONES.find((p) => p.id === id);
  const counts = (id: string) => probe(id)!.closesStretch !== false;

  it("count class openings, each wall kind's first conquest and the gates; arrivals, Lv 5 and era ends only print", () => {
    for (const id of ["class-open:roadie", "class-open:mixer", "wall:shale", "wall:gneiss", "gate:obsidian"]) expect(counts(id), id).toBe(true);
    for (const id of ["arrives:maul", "arrives:mult", "class-level-5:roadie", "second-era-ends", "third-era-ends"]) expect(counts(id), id).toBe(false);
  });

  it("count each type's and cable type's first placement, read off the board", () => {
    for (const id of ["placed:sine", "placed:blade", "placed:maul", "placed:delay", "placed:patch", "placed:inverter"]) {
      expect(probe(id), id).toBeDefined();
      expect(counts(id), id).toBe(true);
    }
    expect(probe("placed:maul")!.label).toBe("Maul first placed");
    expect(probe("placed:maul")!.target).toBe("after Roadie Lv 5 (8h on the class), before the Obsidian");
    expect(probe("placed:sine")!.target).toBe("at the start (0h)");
    const start = createInitialState();
    expect(probe("placed:sine")!.reached!(start)).toBe(false);
    const placed = applyIn(start, { type: "placeModule", module: "sine", cell: { q: 0, r: 0 } });
    expect(placed.ok).toBe(true);
    expect(probe("placed:sine")!.reached!(placed.state)).toBe(true);
  });

  it("count the first conquest of a wall carrying each modifier", () => {
    expect(probe("modified:pressureDouble")!.label).toBe("First Pressure ×2 wall conquered");
    expect(probe("modified:armOnly")!.label).toBe("First Only Arm damage wall conquered");
    expect(counts("modified:armOnly")).toBe(true);
    const start = createInitialState();
    expect(probe("modified:pressureDouble")!.reached!(start)).toBe(false);
    ownCells(start, [{ q: -1, r: 0 }]);
    expect(probe("modified:pressureDouble")!.reached!(start)).toBe(true);
    expect(probe("modified:armOnly")!.reached!(start)).toBe(false);
  });
});

describe("the judged windows (spec 07 addendum, issue #80; spec 08, issue #104)", () => {
  const probes: MilestoneProbe[] = [
    { id: "a", label: "A", target: "0.5h", reached: (s) => creditedHoursOf(s) >= 0.5 },
    { id: "open", label: "Opens", target: "1h", reached: (s) => creditedHoursOf(s) >= 1, closesStretch: false, window: { demo: "opens" } },
    { id: "b", label: "B", target: "3.5h", reached: (s) => creditedHoursOf(s) >= 3.5 },
    { id: "close", label: "Closes", target: "5h", reached: (s) => creditedHoursOf(s) >= 5, window: { demo: "closes", record: "opens" } },
    { id: "c", label: "C", target: "5.5h", reached: (s) => creditedHoursOf(s) >= 5.5 },
    { id: "end", label: "Ends", target: "8h", reached: (s) => creditedHoursOf(s) >= 8, window: { record: "closes" } },
  ];

  it("runs from the probe that opens it to the one that closes it, and holds the stretches inside it", () => {
    const report = runPace({ creditedHours: 6, milestones: probes });
    expect(report.windows.demo).toEqual({
      fromLabel: "Opens", toLabel: "Closes",
      fromHours: expect.closeTo(1), toHours: expect.closeTo(5),
      dryStretches: [{ fromHours: expect.closeTo(1), toHours: expect.closeTo(3.5) }],
    });
    // The whole run's list still starts from the last counting probe.
    expect(report.dryStretches[0]).toEqual({ fromHours: expect.closeTo(0.5), toHours: expect.closeTo(3.5) });
  });

  it("a probe can close one window and open the next", () => {
    const report = runPace({ creditedHours: 9, milestones: probes });
    expect(report.windows.record).toEqual({
      fromLabel: "Closes", toLabel: "Ends",
      fromHours: expect.closeTo(5), toHours: expect.closeTo(8),
      dryStretches: [{ fromHours: expect.closeTo(5.5), toHours: expect.closeTo(8) }],
    });
  });

  it("is labelled in the printed report", () => {
    const text = formatPaceReport(runPace({ creditedHours: 9, milestones: probes }));
    expect(text).toContain("Judged window (Demo): Opens at 1.0h to Closes at 5.0h\nDRY 1.0h–3.5h: 2.5h with no new milestone\n");
    expect(text).toContain("Judged window (Record): Closes at 5.0h to Ends at 8.0h\nDRY 5.5h–8.0h: 2.5h with no new milestone\n");
  });

  it("runs to the end of the run while its closing probe is unreached, and is absent before it opens", () => {
    expect(runPace({ creditedHours: 4, milestones: probes }).windows.demo).toMatchObject({ toLabel: "the end of the run", toHours: expect.closeTo(25 / 6) });
    const early = runPace({ creditedHours: 0.5, milestones: probes });
    expect(early.windows.demo).toBeUndefined();
    expect(early.windows.record).toBeUndefined();
  });

  it("Demo's is the first prestige to the first Obsidian, Record's the first Obsidian to the first Corundum", () => {
    expect(PROGRESSION_MILESTONES.filter((p) => p.window).map((p) => [p.id, p.window])).toEqual([
      ["first-prestige", { demo: "opens" }],
      ["gate:obsidian", { demo: "closes", record: "opens" }],
      ["gate:corundum", { record: "closes" }],
    ]);
  });
});

describe("the tending seams", () => {
  it("places the allowance once before the first session, then per session places, patches, buys faders, takes the breather and weighs prestige (ADR-0095)", () => {
    const calls: string[] = [];
    const hook = (name: string) => () => { calls.push(name); };
    runPace({
      creditedHours: 50 / 60,
      milestones: [],
      tending: {
        takeBankedBreathers: hook("breathers"),
        buyCheapestFader: hook("fader"),
        placeAllowance: hook("allowance"),
        patchChargeToNearestWall: hook("patch"),
        prestigeWhenWorthwhile: hook("prestige"),
      },
    });
    // The prestige step comes last, so the breather pays into the era it
    // ends (issue #64).
    expect(calls).toEqual(["allowance", "allowance", "patch", "fader", "breathers", "prestige"]);
  });
});

describe("the breather step", () => {
  it("takes each banked breather in full: take, run it to its length, dismiss the result", () => {
    // Three 50-minute sessions each bank a 10-minute breather. The player
    // takes it, runs breather time for its whole 600 s, and lands back in
    // upgrade mode with the result dismissed.
    const seen: { mode: string; seconds: number; after: string; result: boolean }[] = [];
    const report = runPace({
      creditedHours: 2.5,
      milestones: [],
      tending: {
        takeBankedBreathers: (turn) =>
          DEFAULT_TENDING.takeBankedBreathers({
            get state() { return turn.state; },
            get now() { return turn.now; },
            get eraStartHours() { return turn.eraStartHours; },
            apply: (action) => turn.apply(action),
            advance: (seconds, mode) => {
              const r = turn.advance(seconds, mode);
              seen.push({ mode, seconds, after: turn.state.game.mode, result: turn.state.game.breather.result !== null });
              return r;
            },
          }),
      },
    });
    expect(report.sessions).toBe(3);
    expect(seen).toEqual(Array.from({ length: 3 }, () => ({ mode: "breather", seconds: 600, after: "upgrade", result: true })));
    expect(report.breathersTaken).toBe(3);
  });

  it("pays the breather's ν into the era", () => {
    // No prestige: an era ended mid-run would zero the ν compared.
    const without = runPace({ creditedHours: 2.5, milestones: [], tending: { takeBankedBreathers: () => {}, prestigeWhenWorthwhile: () => {} } });
    const taken = runPace({ creditedHours: 2.5, milestones: [], tending: { prestigeWhenWorthwhile: () => {} } });
    expect(without.breathersTaken).toBe(0);
    expect(taken.nous.toNumber()).toBeGreaterThan(without.nous.toNumber());
  });

  it("prints the breathers taken and each open class's level", () => {
    // Four 50-minute sessions alternate Engineer and Producer: 100 minutes
    // each, past 0.5 h and 1.5 h, so both classes read Lv 2.
    // No faders: they bring Basalt down sooner, and Roadie opening would
    // share the rotation.
    const text = formatPaceReport(runPace({ creditedHours: 3, milestones: [], tending: { buyCheapestFader: () => {} } }));
    expect(text).toContain("Breathers taken: 4\n");
    expect(text).toContain("Classes: Engineer Lv 2, Producer Lv 2\n");
  });
});

describe("the class-level probes", () => {
  it("report Engineer and Producer level 5 with the credited hours they were reached at", () => {
    // Lv 5 is 8 h on the class. Sessions alternate, Engineer first, so
    // Engineer passes 8 h 30 minutes into its 10th session, the run's 19th
    // (15h30m credited), and Producer 30 minutes into the 20th (16h20m).
    // The ν/s greedy player fights no wall, so Roadie never opens to share
    // the rotation.
    const report = runPace({ creditedHours: 20, tending: { placeAllowance: placeAllowanceGreedily } });
    const at = (id: string) => report.milestones.find((m) => m.id === id)!;
    expect(at("class-level-5:engineer").tracked).toBe(true);
    expect(at("class-level-5:engineer").reachedAtHours).toBeCloseTo(15.5);
    expect(at("class-level-5:producer").reachedAtHours).toBeCloseTo(16 + 20 / 60);
    expect(at("class-level-5:roadie").reachedAtHours).toBeNull();
  });
});

// The greedy placement before the first session only: the board the
// opening allowance makes, before any class level grants more. No breather
// is taken, so the era's ν is flow ν alone.
function openingOnly(): { tending: { placeAllowance: (turn: PaceTurn) => void; takeBankedBreathers: () => void; buyCheapestFader: () => void } } {
  let first = true;
  return {
    tending: {
      placeAllowance: (turn) => {
        if (first) placeAllowanceGreedily(turn);
        first = false;
      },
      takeBankedBreathers: () => {},
      // No faders: these pin the layout's own figures (issue #64).
      buyCheapestFader: () => {},
    },
  };
}

// The Goal-following layout before the first session only.
function openingOnlyGoal(): { tending: { placeAllowance: (turn: PaceTurn) => void; takeBankedBreathers: () => void; buyCheapestFader: () => void } } {
  let first = true;
  return {
    tending: {
      placeAllowance: (turn) => {
        if (first) followGoal(turn);
        first = false;
      },
      takeBankedBreathers: () => {},
      // No faders: these pin the layout's own figures (issue #64).
      buyCheapestFader: () => {},
    },
  };
}

describe("placing the allowance", () => {
  it("places the opening allowance, and the report gives the board's ν/s and the era's ν", () => {
    // The two Sines and the Flywheel go down before the first session, the
    // Flywheel's reach on the Sine at (0,0). Sessions alternate Engineer and
    // Producer, and the Flywheel's 1 charge/s grows by 0.1 per Producer hour
    // when a session ends. The opening's walls press 29% on (0,0) and 34%
    // on (1,0) (issue #52): sessions 1–2 run at 0.71 × (1 + ln 2) + 0.66
    // ν/s, sessions 3–4 at 0.71 × (1 + ln(2 + 1/12)) + 0.66, each 3000 s.
    // The board ends at 0.71 × (1 + ln(2 + 1/6)) + 0.66.
    const report = runPace({ creditedHours: 3, ...openingOnly() });
    expect(report.sessions).toBe(4);
    expect(report.placements).toHaveLength(3);
    expect(report.rate.toNumber()).toBeCloseTo(1.91896, 4);
    expect(report.nous.toNumber()).toBeCloseTo(22_519.5, 0);
  });

  it("reads the era's ν for the report, not the balance (issue #61)", () => {
    // The same run from an era already 5e5 ν in, all of it spent.
    const start = createInitialState();
    start.game.eraNous = D(5e5);
    const report = runPace({ creditedHours: 3, start, ...openingOnly() });
    expect(report.nous.toNumber()).toBeCloseTo(522_519.5, 0);
  });

  it("places the third oscillator Engineer Lv 1 grants after the first session, and resonates (issue #38)", () => {
    // One 50-minute Engineer session passes 0.5 h: Lv 1, a third
    // oscillator. The greedy player lays a Triangle beside both Sines.
    const report = runPace({ creditedHours: 0.1 });
    expect(report.placements.filter((p) => p.module !== "flywheel")).toHaveLength(3);
    expect(report.rate.toNumber()).toBeGreaterThan(3);
  });

  it("finds a resonating layout given allowance 3", () => {
    // Three oscillators of base 1 make exactly 3 ν/s unless one resonates.
    const start = createInitialState();
    giveOscillators(start, { allowance: 3 });
    const report = runPace({ creditedHours: 3, start, tending: { placeAllowance: placeAllowanceGreedily } });
    expect(report.placements.filter((p) => p.module !== "flywheel")).toHaveLength(3);
    expect(report.rate.toNumber()).toBeGreaterThan(3);
  });

  it("prints the board's ν/s, its charge/s, its layout and the era's ν", () => {
    const text = formatPaceReport(runPace({ creditedHours: 3, ...openingOnly() }));
    // Rates read as the Hex detail reads them, truncated: 1.918… ν/s, and
    // the Flywheel's 1 + 0.1 × 5/3 Producer hours = 1.166… charge/s.
    expect(text).toContain(
      "Board: 2 oscillators, 1 modulator, 1.91 ν/s, 1.16 charge/s — Sine (0,0), Sine (1,0), Flywheel (0,1) facing N\n",
    );
    expect(text).toContain("Era ν: 22 519");
  });

  it("prints each patched wall's damage/s and the cable on the board line", () => {
    // A Flywheel patched into Basalt before the run delivers its 1 charge/s
    // there as damage, through one Engineer session. Basalt's regen matches
    // it, so the wall still stands at the end (Shale would fall, issue #49).
    // The Sines make 0.71 and 0.66 ν/s under the opening's pressure (issue #52).
    const start = createInitialState();
    applyIn(start, { type: "placeModule", module: "flywheel", cell: { q: 0, r: 1 } });
    applyIn(start, { type: "patchCable", cable: "patch", source: { q: 0, r: 1 }, target: { q: 0, r: -1 } });
    const text = formatPaceReport(runPace({ creditedHours: 0.1, start, ...openingOnly() }));
    expect(text).toContain(
      "Board: 2 oscillators, 1 modulator, 1.37 ν/s, 1.0 charge/s, Basalt 1.0 damage/s — Flywheel (0,1) facing NE, Sine (0,0), Sine (1,0), Patch (0,1) → (0,-1)\n",
    );
  });

  it("places the Flywheel where its facing raises total ν/s over the oscillators alone", () => {
    // The opening owns four cells: the two Sines take (0,0) and (1,0), and
    // from either cell left the Flywheel's reach meets one Sine at most.
    // Facing N from (0,1), it charges the Sine at (0,0), the less pressed
    // of the two (29% to 34%, issue #52): 1 + ln 2 at 1 charge/s, so the
    // board makes 0.71 × (1 + ln 2) + 0.66 = 1.862… ν/s.
    const report = runPace({ creditedHours: 0.1, ...openingOnly() });
    expect(report.placements).toEqual([
      { cell: { q: 0, r: 0 }, module: "sine" },
      { cell: { q: 1, r: 0 }, module: "sine" },
      { cell: { q: 0, r: 1 }, module: "flywheel", facing: 5 },
    ]);
    expect(report.rate.toNumber()).toBeCloseTo(1.8621, 4);
  });

  it("leaves the Patch unused when no Patch raises total ν/s", () => {
    // Patched, the Flywheel would deliver to one cell in place of its
    // reach: at best the same Sine, which raises nothing, and a wall, which
    // lowers ν/s. Wall-seeking is chunk 05's.
    const report = runPace({ creditedHours: 0.1, ...openingOnly() });
    expect(report.cables).toEqual([]);
  });

  it("patches a modulator whose reach meets nothing into the oscillator it most raises", () => {
    // A Flywheel already at (1,-1) faces NE, off the board's owned cells.
    // The Sines take (0,0) and (1,0); a Patch onto either gives it 1 + ln 2,
    // and onto (0,0), the less pressed, raises the most (issue #52).
    const start = createInitialState();
    applyIn(start, { type: "placeModule", module: "flywheel", cell: { q: 1, r: -1 } });
    const report = runPace({ creditedHours: 0.1, start, ...openingOnly() });
    expect(report.cables).toHaveLength(1);
    const [cable] = report.cables;
    expect(cable!.type).toBe("patch");
    expect(cable!.source).toEqual({ q: 1, r: -1 });
    const target = report.placements.find((p) => p.cell.q === cable!.target.q && p.cell.r === cable!.target.r);
    expect(target?.module).toBe("sine");
    expect(cable!.target).toEqual({ q: 0, r: 0 });
    expect(report.rate.toNumber()).toBeCloseTo(1.8621, 4);
  });

  it("applies only actions the engine takes", () => {
    // Every candidate goes through `apply`; a refused one is never kept.
    const results: boolean[] = [];
    runPace({
      creditedHours: 0.1,
      tending: {
        placeAllowance: (turn) =>
          placeAllowanceGreedily({
            get state() { return turn.state; },
            get now() { return turn.now; },
            get eraStartHours() { return turn.eraStartHours; },
            apply: (action) => { const r = turn.apply(action); results.push(r.ok); return r; },
            advance: (s, m) => turn.advance(s, m),
          }),
      },
    });
    expect(results.length).toBeGreaterThan(0);
    expect(results.every(Boolean)).toBe(true);
  });

  it("yields the same report for the same script", () => {
    const script = () => {
      const start = createInitialState();
      giveOscillators(start, { allowance: 3 });
      return { creditedHours: 5, start };
    };
    expect(formatPaceReport(runPace(script()))).toBe(formatPaceReport(runPace(script())));
  });
});

// The Goal-following player (spec chunk 05, issue #55): while the Goal
// names a wall, the layout makes that wall fall soonest.
describe("fighting the Goal's wall", () => {
  it("conquers Shale in the first session: the opening Flywheel patched into it nets 0.9/s", () => {
    // 600 HP at 1 − 0.1 = 0.9/s falls 667 s in, inside the first 50-minute
    // session. Milestones are read each minute of flow, so at 12 min.
    const report = runPace({ creditedHours: 0.1 });
    const shale = report.milestones.find((m) => m.id === "wall:shale")!;
    expect(shale.tracked).toBe(true);
    expect(shale.reachedAtHours).toBeCloseTo(12 / 60);
  });
});

describe("the Goal-following player's ties", () => {
  it("brings down the Basalt beside the marked Flint, so Roadie opens with the first Basalt", () => {
    // Both Basalts fall equally soon to the same patches; the one at
    // (0,−1) also serves the next Goal, `Reach Flint`.
    const report = runPace({ creditedHours: 6 });
    const at = (id: string) => report.milestones.find((m) => m.id === id)!.reachedAtHours;
    expect(at("wall:basalt")).not.toBeNull();
    expect(at("class-open:roadie")).toBe(at("wall:basalt"));
  });
});

describe("the fight layout", () => {
  it("keeps every feeder on the Blade: the ν/s pass never re-patches one away", () => {
    // Roadie open with Shale and Basalt (0,−1) owned: the Goal is
    // `Conquer Flint`. A Blade at (0,−1) faces it; both Flywheels feed the
    // Blade, so it receives their whole output.
    const start = createInitialState();
    openRoadie(start);
    giveProducer(start, { modulators: 2, cables: 2 });
    const report = runPace({ creditedHours: 0.1, start, ...openingOnlyGoal() });
    expect(report.walls.map((w) => w.name)).toEqual(["Flint"]);
    expect(report.walls[0]!.damage.toNumber()).toBeCloseTo(10 * report.charge.toNumber(), 6);
  });
});

describe("building up to a fall", () => {
  it("adds feeders that only together outpace the wall's regen", () => {
    // Shale, Basalt (0,−1) and the marked Flint owned: the Goal is
    // `Conquer Schist`. Two Flywheels at 1.15 charge/s (1.5 Producer
    // hours) and two cables. One feeding the Blade on (−1,1) deals 11.5/s
    // against Schist's regen 15, so it never falls; both net 8/s. Neither
    // alone shortens a fall, but each raises the damage.
    const start = createInitialState();
    openRoadie(start);
    ownCells(start, [{ q: 0, r: -2 }]);
    giveProducer(start, { modulators: 2, cables: 2 });
    const report = runPace({ creditedHours: 0.05, start, ...openingOnlyGoal() });
    expect(report.walls.map((w) => w.name)).toEqual(["Schist"]);
    expect(report.walls[0]!.damage.toNumber()).toBeCloseTo(23, 6);
  });
});

// A turn on one state, outside a run: the hooks' own seam.
function turnOn(start: GameState, eraStartHours = 0): PaceTurn {
  let state = start;
  return {
    get state() { return state; },
    get now() { return 0; },
    get eraStartHours() { return eraStartHours; },
    apply: (action) => { const r = apply(state, action); state = r.state; return r; },
    advance: (seconds, mode) => { const r = advance(state, seconds, mode); state = r.state; return r; },
  };
}

// The console (spec chunk 06, issue #64): between sessions the player buys
// the cheapest affordable fader, again and again, until none is.
describe("buying faders", () => {
  it("buys the cheapest affordable ν fader until none is affordable", () => {
    // A fresh start has the Sine (base 10), the Triangle (15) and the
    // Flywheel (25), each cost ×1.6 a level. 100 ν buys Sine 10, Triangle
    // 15, Sine 16, Triangle 24, Flywheel 25, leaving 10: under Sine's
    // 25.6, Triangle's 38.4 and Flywheel's 40.
    const start = createInitialState();
    start.game.nous = D(100);
    const turn = turnOn(start);
    buyCheapestFader(turn);
    expect(turn.state.game.console.channels).toEqual({ sine: 2, triangle: 2, flywheel: 1 });
    expect(turn.state.game.nous.toNumber()).toBeCloseTo(10, 6);
  });

  it("in Demo turns the console's Auto on, whose run buys the same levels (issue #76)", () => {
    const start = createInitialState();
    start.game.board.arc = "demo";
    start.game.nous = D(100);
    const turn = turnOn(start);
    buyCheapestFader(turn);
    expect(turn.state.game.console.autoBuy).toBe(true);
    expect(turn.state.game.console.channels).toEqual({ sine: 2, triangle: 2, flywheel: 1 });
  });
});

// An era `hours` credited hours into the run, at `arete` squared times the
// divisor (PRESTIGE_AT), so the era is worth exactly `arete` Arete.
function eraAt(hours: number, arete: number): GameState {
  const state = createInitialState();
  giveHabit(state, "Piano", "engineer").habit.seconds = hours * 3600;
  state.game.eraNous = D(arete * arete * PRESTIGE_AT);
  return state;
}

// Moves the run to `hours` credited, at an era worth `arete`.
function later(turn: PaceTurn, hours: number, arete: number): void {
  turn.state.records.habits[0]!.seconds = hours * 3600;
  turn.state.game.eraNous = D(arete * arete * PRESTIGE_AT);
}

// The prestige step (spec chunk 06, issue #64): the player reads the
// Arete the era would bank per credited hour of it at each visit, and ends
// the era at the first visit where that has stopped rising. Then it spends
// all its Arete on the master faders, cheapest first.
describe("prestiging when worthwhile", () => {
  it("waits while the era is worth no Arete", () => {
    const turn = turnOn(eraAt(8, 0.9));
    prestigeWhenWorthwhile(turn);
    later(turn, 9, 0.99);
    prestigeWhenWorthwhile(turn);
    expect(turn.state.game.prestiges).toBe(0);
  });

  it("keeps the era at its first Arete: Arete per hour has just risen from nothing", () => {
    const turn = turnOn(eraAt(8, 3));
    prestigeWhenWorthwhile(turn);
    expect(turn.state.game.prestiges).toBe(0);
  });

  it("keeps the era while Arete per hour still rises", () => {
    // 2 Arete in 8 hours is 0.25 an hour; 3 in 8.5 is 0.35.
    const turn = turnOn(eraAt(8, 2));
    prestigeWhenWorthwhile(turn);
    later(turn, 8.5, 3);
    prestigeWhenWorthwhile(turn);
    expect(turn.state.game.prestiges).toBe(0);
  });

  it("prestiges once Arete per hour stops rising, and spends the Arete cheapest first", () => {
    // 3 Arete in 8 hours is 0.375 an hour; still 3 at 9 hours is 0.33.
    // All three master faders cost 1 at level 0; ties keep the console's
    // order.
    const turn = turnOn(eraAt(8, 3));
    prestigeWhenWorthwhile(turn);
    later(turn, 9, 3);
    prestigeWhenWorthwhile(turn);
    expect(turn.state.game.prestiges).toBe(1);
    expect(turn.state.game.console.master).toEqual({ channelTaper: 1, busTaper: 1, drive: 1 });
    expect(turn.state.game.arete.toNumber()).toBe(0);
  });

  it("holds the era while the Goal's wall is falling, so a prestige never undoes a fight's faders (issue #77)", () => {
    const start = demoBoard(12, 5);
    giveHabit(start, "Piano", "engineer").habit.seconds = 8 * 3600;
    start.game.eraNous = D(9 * PRESTIGE_AT);
    const turn = turnOn(start);
    followGoal(turn);
    expect(turn.state.game.rates.walls.some((w) => wallAt(w.cell)?.kind === "gneiss" && gt(w.net, 0))).toBe(true);
    prestigeWhenWorthwhile(turn);
    later(turn, 9, 3);
    prestigeWhenWorthwhile(turn);
    expect(turn.state.game.prestiges).toBe(1);
  });

  it("counts the era's hours from its start, not the run's", () => {
    // The era began at 7.5 h: 3 Arete in half an hour is 6 an hour, and 4
    // in one hour is 4: it prestiges. From the run's start, 3 in 8 hours
    // and 4 in 8.5 would still be rising.
    const turn = turnOn(eraAt(8, 3), 7.5);
    prestigeWhenWorthwhile(turn);
    later(turn, 8.5, 4);
    prestigeWhenWorthwhile(turn);
    expect(turn.state.game.prestiges).toBe(1);
  });

  it("records each era the run ends: where it ended, its length and its Arete", () => {
    // An era worth 3 Arete at the start. The first session's visit reads 3
    // Arete in 50 minutes; the second's, 3 in 100: it prestiges.
    const report = runPace({ creditedHours: 1.5, start: eraAt(0, 3), milestones: [] });
    expect(report.eras).toHaveLength(1);
    expect(report.eras[0]!.arete.toNumber()).toBe(3);
    expect(report.eras[0]!.endsAtHours).toBeCloseTo(100 / 60);
    expect(report.eras[0]!.lengthHours).toBeCloseTo(100 / 60);
  });
});

describe("the era milestones", () => {
  it("report the first prestige and the ends of the second and third eras at the hours they came", () => {
    // Each era is worth 3 Arete from its first breather on, so each ends
    // at its second session's visit. The probes read the prestige count.
    const probes = PROGRESSION_MILESTONES.filter((m) => ["first-prestige", "second-era-ends", "third-era-ends"].includes(m.id));
    expect(probes.map((m) => m.label)).toEqual(["First prestige (Sketch gate)", "Second era ends", "Third era ends"]);
    const report = runPace({
      creditedHours: 5,
      start: eraAt(0, 3),
      milestones: probes,
      tending: {
        takeBankedBreathers: (turn) => {
          DEFAULT_TENDING.takeBankedBreathers(turn);
          turn.state.game.eraNous = D(9 * PRESTIGE_AT);
        },
      },
    });
    expect(report.milestones.map((m) => m.reachedAtHours)).toEqual([
      expect.closeTo(100 / 60), expect.closeTo(200 / 60), expect.closeTo(300 / 60),
    ]);
    expect(report.eras.map((e) => e.lengthHours)).toEqual([expect.closeTo(100 / 60), expect.closeTo(100 / 60), expect.closeTo(100 / 60)]);
  });

  it("prints each era's length and Arete", () => {
    const report = runPace({ creditedHours: 1.5, start: eraAt(0, 3), milestones: [] });
    const text = formatPaceReport(report);
    expect(text).toContain("Era 1: 1.7h, 3 Arete, ended at 1.7h\n");
    expect(text).toContain("Era 2: 0.0h so far\n");
  });
});

// The Demo arc (spec chunk 07, issue #77): the runner plays the Demo kit
// through `apply`, and the report gains its probes.
describe("the Demo probes", () => {
  const probe = (id: string) => PROGRESSION_MILESTONES.find((p) => p.id === id);

  it("target Mixer at the marked Schist, and fill in the Obsidian gate", () => {
    expect(probe("class-open:mixer")!.target).toBe("the marked Schist, 6–12h");
    expect(probe("wall:gneiss")!.reached).toBeDefined();
    expect(probe("gate:obsidian")!.target).toBe("55–60h");
    const start = createInitialState();
    expect(probe("gate:obsidian")!.reached!(start)).toBe(false);
    ownCells(start, [{ q: -3, r: 0 }]);
    expect(probe("gate:obsidian")!.reached!(start)).toBe(true);
  });

  it("report each Demo type's and cable type's arrival", () => {
    for (const type of ["reverb", "delay", "filter", "striker", "pulse", "maul", "formant", "noise", "mult", "inverter"]) {
      expect(probe(`arrives:${type}`)?.reached, type).toBeDefined();
    }
    const start = createInitialState();
    start.records.classCredit.producer = 8 * 3600;
    expect(probe("arrives:inverter")!.reached!(start)).toBe(true);
    expect(probe("arrives:mult")!.reached!(start)).toBe(false);
    expect(probe("arrives:mult")!.label).toBe("Mult arrives");
    // Each target is read off the ladders.
    expect(probe("arrives:reverb")!.target).toBe("Mixer opens (Lv 0)");
    expect(probe("arrives:mult")!.target).toBe("Producer Lv 6 (12h on the class)");
    expect(probe("arrives:noise")!.target).toBe("Engineer Lv 6 (12h on the class)");
  });
});

describe("the Demo Goal's walls", () => {
  it("are the Gneiss walls an Arm could border, plain first, then the Obsidians; a Prestige Goal leaves the fight on", () => {
    const start = createInitialState();
    openRoadie(start);
    ownCells(start, [{ q: 0, r: -2 }]);
    start.game.board.arc = "demo";
    const gneiss = goalWalls(start)!;
    // The marked Flint borders (−1,−2) and the Pressure ×2 (1,−3); plain first.
    expect(gneiss).toEqual([{ q: -1, r: -2 }, { q: 1, r: -3 }]);
    start.game.eraNous = D(PRESTIGE_AT);
    expect(goalWalls(start)).toEqual(gneiss);
    ownCells(start, [{ q: -1, r: -2 }]);
    // Gneiss done: the Regen ×4 Gneiss it borders, the way in to the No
    // cables Gneiss (issue #84) and to the Twinned pair (#85), then the
    // Obsidians.
    const obsidian = goalWalls(start)!;
    expect(obsidian).toEqual([{ q: -2, r: -1 }, { q: 1, r: -2 }, { q: 2, r: -2 }, { q: 2, r: -1 }, { q: 0, r: -3 }]);
  });

  it("add the bordered Regen ×4 wall ahead of the Obsidians after the first Gneiss (issue #82)", () => {
    const start = createInitialState();
    openRoadie(start);
    ownCells(start, [{ q: 0, r: -2 }, { q: -1, r: -2 }]);
    start.game.board.arc = "demo";
    // (−1,−2) borders the Regen ×4 Gneiss (−2,−1) and the Obsidian (0,−3);
    // the Schist (1,−2) and Flint (2,−2) are the way in to the No cables
    // Gneiss (issue #84); the Schist (2,−1), the Twinned pair's (#85).
    const ways = [{ q: 1, r: -2 }, { q: 2, r: -2 }, { q: 2, r: -1 }];
    expect(goalWalls(start)).toEqual([{ q: -2, r: -1 }, ...ways, { q: 0, r: -3 }]);
    start.game.eraNous = D(PRESTIGE_AT);
    expect(goalWalls(start)).toEqual([{ q: -2, r: -1 }, ...ways, { q: 0, r: -3 }]);
    ownCells(start, [{ q: -2, r: -1 }]);
    expect(goalWalls(start)).toEqual([...ways, { q: -3, r: 0 }, { q: 0, r: -3 }]);
  });
});

// Record (spec chunk 08, issue #92): the report gains `Record begins`, and
// the Goal-following player fights ring 4's kinds in turn, Prestige or not.
describe("the Record probe and Goal walls", () => {
  const probe = (id: string) => PROGRESSION_MILESTONES.find((p) => p.id === id)!;

  it("print Record begins against the first Obsidian", () => {
    expect(probe("arc:record").label).toBe("Record begins");
    expect(probe("arc:record").target).toBe("the first Obsidian, 55–60h");
    const start = createInitialState();
    start.game.board.arc = "demo";
    expect(probe("arc:record").reached!(start)).toBe(false);
    start.game.board.arc = "record";
    expect(probe("arc:record").reached!(start)).toBe(true);
  });

  it("report each Record type's arrival and first placement, the Sync's included (issue #104)", () => {
    for (const type of ["drone", "pad", "supersaw", "sequencer", "lance", "chorus", "sync"]) {
      expect(probe(`arrives:${type}`), type).toBeDefined();
    }
    for (const type of ["drone", "pad", "supersaw", "sequencer", "lance", "chorus", "unison", "clock", "ram", "looper", "sync"]) {
      expect(probe(`placed:${type}`), type).toBeDefined();
    }
    expect(probe("arrives:sync").target).toBe("Producer Lv 8 (23h on the class)");
    expect(probe("placed:sync").label).toBe("Sync first placed");
    expect(probe("placed:sync").target).toBe("after Producer Lv 8 (23h on the class)");
    expect(probe("placed:ram").target).toBe("after the burst");
    // Only the Demo kit is the answer before the Obsidian.
    expect(probe("placed:maul").target).toMatch(/before the Obsidian$/);
    const start = createInitialState();
    start.game.board.cables = [{ type: "sync", source: { q: 1, r: -1 }, target: { q: 0, r: 1 } }];
    expect(probe("placed:sync").reached!(start)).toBe(true);
  });

  it("print the first retarget when an Arm strikes a wall it doesn't face (issue #101)", () => {
    const s = createInitialState();
    expect(probe("first-retarget").label).toBe("First retarget");
    expect(probe("first-retarget").reached!(s)).toBe(false);
    s.game.rates.arms = [{ cell: { q: 1, r: -1 }, role: "strike", module: "blade", facing: 3, chargeReceived: D(1), struck: [], damage: D(0), halves: false, stops: false, aimed: 2, retargeted: true }];
    expect(probe("first-retarget").reached!(s)).toBe(true);
  });

  it("name the nearest standing Granite, then Quartz, then Corundum; a Prestige Goal leaves the fight on", () => {
    const start = createInitialState();
    // The Obsidian (0,3) and the cells to it owned, as Record begins.
    ownCells(start, [{ q: 0, r: 1 }, { q: 0, r: 2 }, { q: 0, r: 3 }]);
    start.game.board.arc = "record";
    // The Granites (1,3) and (−1,4) border (0,3); the plain one first,
    // ahead of `Only Pulse damage` on (1,3) (issue #99).
    expect(goalWalls(start)).toEqual([{ q: -1, r: 4 }, { q: 1, r: 3 }]);
    start.game.eraNous = D(PRESTIGE_AT);
    expect(goalWalls(start)).toEqual([{ q: -1, r: 4 }, { q: 1, r: 3 }]);
    ownCells(start, [{ q: 1, r: 3 }]);
    expect(goalWalls(start)!.every((c) => wallAt(c)!.kind === "quartz")).toBe(true);
    ownCells(start, [{ q: -2, r: -2 }]);
    expect(goalWalls(start)).toEqual([{ q: 0, r: 4 }]);
    ownCells(start, [{ q: 0, r: 4 }]);
    expect(goalWalls(start)).toBeNull();
  });
});

describe("the No damage from beside it wall in the Demo fight (issue #83)", () => {
  it("joins the targets after the first Gneiss once an owned cell borders it", () => {
    const start = createInitialState();
    openRoadie(start);
    ownCells(start, [{ q: 0, r: -2 }, { q: -1, r: -2 }, { q: -2, r: 1 }]);
    start.game.board.arc = "demo";
    // The Mixer's Schist (−2,1) borders (−3,1).
    // The No cables Gneiss (2,−3) borders no owned cell: the Schist
    // (1,−2) and Flint (2,−2) beside it are the way in (issue #84).
    expect(goalWalls(start)).toEqual([{ q: -2, r: -1 }, { q: -3, r: 1 }, { q: 1, r: -2 }, { q: 2, r: -2 }, { q: 2, r: -1 }, { q: 0, r: -3 }]);
  });
});

describe("the No cables wall in the Demo fight (issue #84)", () => {
  it("joins the targets once an owned cell borders it, and its way in leaves the list", () => {
    const start = createInitialState();
    openRoadie(start);
    ownCells(start, [{ q: 0, r: -2 }, { q: -1, r: -2 }, { q: -2, r: 1 }, { q: 1, r: -2 }]);
    start.game.board.arc = "demo";
    // The Twinned pair's way in, the Schist (2,−1), stays (issue #85).
    expect(goalWalls(start)).toEqual([{ q: -2, r: -1 }, { q: 2, r: -3 }, { q: -3, r: 1 }, { q: 2, r: -1 }, { q: 0, r: -3 }]);
  });
});

describe("the Twinned pair in the Demo fight (issue #85)", () => {
  it("takes the ring-2 Schist bordering both twins as its way in, then the twins once it's owned", () => {
    const start = createInitialState();
    openRoadie(start);
    ownCells(start, [{ q: 0, r: -2 }, { q: -1, r: -2 }, { q: -2, r: 1 }, { q: 1, r: -2 }]);
    start.game.board.arc = "demo";
    // No owned cell borders (3,−2) or (3,−1); the Schist (2,−1) borders both.
    expect(goalWalls(start)).toEqual([{ q: -2, r: -1 }, { q: 2, r: -3 }, { q: -3, r: 1 }, { q: 2, r: -1 }, { q: 0, r: -3 }]);
    ownCells(start, [{ q: 2, r: -1 }]);
    expect(goalWalls(start)).toEqual([{ q: -2, r: -1 }, { q: 2, r: -3 }, { q: 3, r: -2 }, { q: 3, r: -1 }, { q: -3, r: 1 }, { q: 0, r: -3 }]);
  });
});

// Mixer open, as the marked Schist's conquest leaves it: the Reverb and
// one Effect allowance.
function openMixer(state: GameState): void {
  openRoadie(state);
  ownCells(state, [{ q: 0, r: -2 }, { q: -2, r: 1 }]);
  state.game.openClasses.push("mixer");
}

describe("placing Effects", () => {
  it("puts the Reverb where it lifts the most ν: beside the oscillators, never alone", () => {
    const start = createInitialState();
    openMixer(start);
    giveOscillators(start, { allowance: 3 });
    const turn = turnOn(start);
    placeAllowanceGreedily(turn);
    const field = turn.state.game.rates.effects.find((e) => e.role === "field");
    expect(field).toBeDefined();
    expect(field!.role === "field" && field!.lifted.length).toBeGreaterThanOrEqual(2);
  });
});

// The first era over: Demo, ring 3 lit, the Goal `Conquer Gneiss`, and a
// Flywheel channel at Lv 50 (×1.1^50 ≈ 117), so its Arms outpace the
// Gneiss regen (500/s).
function demoBoard(roadieHours: number, producerHours: number): GameState {
  const start = createInitialState();
  openMixer(start);
  start.game.board.arc = "demo";
  start.game.prestiges = 1;
  start.records.classCredit.roadie = roadieHours * 3600;
  start.records.classCredit.producer = producerHours * 3600;
  start.game.console.channels.flywheel = 50;
  return start;
}

describe("fighting a Demo wall", () => {
  it("strikes the Gneiss with the Maul, the heaviest Arm, once it has arrived", () => {
    const turn = turnOn(demoBoard(12, 5));
    followGoal(turn);
    const strikes = turn.state.game.rates.arms.filter((a) => a.role === "strike" && gt(a.damage, 0));
    expect(strikes.length).toBeGreaterThan(0);
    expect(strikes.every((a) => a.module === "maul")).toBe(true);
    const gneiss = turn.state.game.rates.walls.filter((w) => wallAt(w.cell)?.kind === "gneiss" && gt(w.damage, 0));
    expect(gneiss.length).toBeGreaterThan(0);
  });

  it("patches an Inverter into the wall when no Arm can border it: 5 × output beats a Patch's 1 ×", () => {
    // Shale and Basalt (0,−1) owned, no ring-2 cell: the nearest Gneisses
    // are 2 cells off, out of any Arm's reach but not a cable's.
    const start = createInitialState();
    openRoadie(start);
    start.game.board.arc = "demo";
    start.game.prestiges = 1;
    start.records.classCredit.producer = 17 * 3600;
    start.game.console.channels.flywheel = 50;
    const turn = turnOn(start);
    followGoal(turn);
    const inverters = turn.state.game.board.cables.filter((c) => c.type === "inverter");
    expect(inverters.length).toBeGreaterThan(0);
    expect(inverters.every((c) => wallAt(c.target)?.kind === "gneiss")).toBe(true);
  });

  it("fights the No damage from beside it wall from two cells off, with an Inverter, and faces no Arm at it (issue #83)", () => {
    const start = createInitialState();
    openRoadie(start);
    start.game.board.arc = "demo";
    start.game.prestiges = 1;
    // Both Gneisses before it down (and the No cables one, issue #84),
    // the Mixer's Schist owned: (−3,1) leads the fight's targets, ahead of
    // the Obsidians.
    // The Twinned pair is down too (issue #85).
    ownCells(start, [{ q: 0, r: -2 }, { q: -1, r: -2 }, { q: -2, r: -1 }, { q: -2, r: 1 }, { q: 1, r: -2 }, { q: 2, r: -3 }, { q: 2, r: -1 }, { q: 3, r: -2 }, { q: 3, r: -1 }]);
    start.game.openClasses.push("mixer");
    start.records.classCredit.producer = 17 * 3600;
    // Flywheels at 2.7 × 1.1⁴⁰ ≈ 122 charge/s: an Inverter's 5 × nets past
    // the Gneiss's 500/s, and no Blade layout past the Obsidian's 2e5/s.
    start.game.console.channels.flywheel = 40;
    expect(goalWalls(start)![0]).toEqual({ q: -3, r: 1 });
    const turn = turnOn(start);
    followGoal(turn);
    const board = turn.state.game.board;
    const onWall = board.cables.filter((c) => c.type === "inverter" && c.target.q === -3 && c.target.r === 1);
    expect(onWall.length).toBeGreaterThan(0);
    expect(onWall.every((c) => distance(c.source, c.target) > 1)).toBe(true);
    expect(turn.state.game.rates.walls.find((w) => w.cell.q === -3 && w.cell.r === 1)!.net.toNumber()).toBeGreaterThan(0);
    for (const arm of turn.state.game.rates.arms) {
      if (arm.role === "strike") expect(arm.struck.some((h) => h.cell.q === -3 && h.cell.r === 1)).toBe(false);
    }
  });

  it("fights the No cables wall from the Schist beside it, ending no cable beside it (issue #84)", () => {
    const start = createInitialState();
    openRoadie(start);
    start.game.board.arc = "demo";
    start.game.prestiges = 1;
    // The other puzzles down (the Twinned pair and its Schist (2,−1) too,
    // issue #85), the Schist (1,−2) owned last: (2,−3) leads
    // the fight's targets, ahead of the Obsidians, and (1,−2) takes an Arm
    // before the cells facing them.
    ownCells(start, [{ q: 0, r: -2 }, { q: -1, r: -2 }, { q: -2, r: -1 }, { q: -2, r: 1 }, { q: -3, r: 1 }, { q: 2, r: -1 }, { q: 3, r: -2 }, { q: 3, r: -1 }, { q: 1, r: -2 }]);
    // Roadie Lv 4 at 5 h: the Striker and Pulse, not yet the Maul.
    start.records.classCredit.roadie = 5 * 3600;
    start.records.classCredit.producer = 17 * 3600;
    start.game.console.channels.flywheel = 40;
    const WALL = { q: 2, r: -3 };
    expect(goalWalls(start)![0]).toEqual(WALL);
    const turn = turnOn(start);
    followGoal(turn);
    const arm = turn.state.game.rates.arms.find((a) => a.cell.q === 1 && a.cell.r === -2);
    expect(arm?.role).toBe("strike");
    expect(turn.state.game.rates.walls.find((w) => w.cell.q === 2 && w.cell.r === -3)!.net.toNumber()).toBeGreaterThan(0);
    for (const cable of turn.state.game.board.cables) {
      for (const leg of [cable.target, ...("second" in cable ? [cable.second] : [])]) expect(distance(leg, WALL)).toBeGreaterThan(1);
    }
    // More owned cells, more layouts tried: a pace fight, not a unit.
  }, 20_000);

  it("fights the Twinned pair from the Schist bordering both, damaging both twins so the pool's regen stops (issue #85)", () => {
    const start = createInitialState();
    openRoadie(start);
    start.game.board.arc = "demo";
    start.game.prestiges = 1;
    // The other puzzles down, the Schist (2,−1) owned: the pair leads the
    // fight's targets. Roadie Lv 4 at 5 h: the Pulse, not yet the Maul.
    ownCells(start, [{ q: 0, r: -2 }, { q: -1, r: -2 }, { q: -2, r: -1 }, { q: -2, r: 1 }, { q: -3, r: 1 }, { q: 1, r: -2 }, { q: 2, r: -3 }, { q: 2, r: -1 }]);
    start.records.classCredit.roadie = 5 * 3600;
    start.records.classCredit.producer = 4 * 3600;
    expect(goalWalls(start)!.slice(0, 2)).toEqual([{ q: 3, r: -2 }, { q: 3, r: -1 }]);
    const turn = turnOn(start);
    followGoal(turn);
    // At a few charge/s no Arm on one twin outpaces the other's 500/s:
    // the layout strikes from (2,−1) and lands something on both twins.
    expect(turn.state.game.rates.arms.find((a) => a.cell.q === 2 && a.cell.r === -1)?.role).toBe("strike");
    const twins = [{ q: 3, r: -2 }, { q: 3, r: -1 }].map((c) => turn.state.game.rates.walls.find((w) => w.cell.q === c.q && w.cell.r === c.r)!);
    for (const twin of twins) {
      expect(twin.damage.toNumber()).toBeGreaterThan(0);
      expect(twin.regen.toNumber()).toBe(0);
      expect(twin.net.toNumber()).toBeGreaterThan(0);
    }
  }, 20_000);

  it("splits a modulator over two oscillators with a Mult where that lifts more ν than its Patch or reach", () => {
    const start = demoBoard(0, 12);
    giveOscillators(start, { allowance: 5 });
    const turn = turnOn(start);
    placeAllowanceGreedily(turn);
    expect(turn.state.game.board.cables.some((c) => c.type === "mult")).toBe(true);
  });
});

describe("closing the cross-category patterns", () => {
  it("places a Formant where its Effect neighbour and a cable close its pattern", () => {
    const start = demoBoard(0, 5);
    giveOscillators(start, { arrive: ["formant"] });
    const turn = turnOn(start);
    placeAllowanceGreedily(turn);
    const formants = turn.state.game.rates.oscillators.filter((o) => o.module === "formant");
    expect(formants.length).toBeGreaterThan(0);
    expect(formants.some((o) => o.instances.length > 0)).toBe(true);
  });

  it("by default, swaps a Formant onto a full board, closing its pattern in the same step (chunk 07 review; on since the stacking cap)", () => {
    // Engineer Lv 5: the Formant and a fifth Oscillator allowance, all five
    // already placed when it arrives, so a Formant placed alone would have
    // to wait for a free cell.
    const start = demoBoard(0, 5);
    ownCells(start, [{ q: 1, r: -1 }, { q: -1, r: 0 }]);
    start.records.classCredit.engineer = 8 * 3600;
    const turn = turnOn(start);
    for (const action of [
      { type: "placeModule", module: "sine", cell: { q: 0, r: 0 } },
      { type: "placeModule", module: "triangle", cell: { q: 1, r: 0 } },
      { type: "placeModule", module: "triangle", cell: { q: 0, r: 1 } },
      { type: "placeModule", module: "sine", cell: { q: 1, r: -1 } },
      { type: "placeModule", module: "triangle", cell: { q: -1, r: 0 } },
      { type: "placeModule", module: "flywheel", cell: { q: 0, r: -1 } },
      { type: "placeModule", module: "reverb", cell: { q: -1, r: 1 } },
    ] as const) expect(turn.apply(action).ok).toBe(true);
    const off = turnOn(cloneState(turn.state));
    placeAllowanceGreedily(off, undefined, { crossCategorySwaps: false });
    expect(off.state.game.rates.oscillators.filter((o) => o.module === "formant")).toEqual([]);
    placeAllowanceGreedily(turn);
    const formants = turn.state.game.rates.oscillators.filter((o) => o.module === "formant");
    expect(formants.some((o) => o.instances.length > 0)).toBe(true);
  });
});

// The Record kit in the greedy placement (spec chunk 08, issue #104).
describe("placing the Record kit", () => {
  it("patches a Sync where it closes a pattern and raises ν/s", () => {
    // Producer Lv 8 brings the Sync; Engineer Lv 1 leaves three
    // oscillators: a Sine at O, a Triangle NE of it and one across the
    // empty SW, where the Sine asks for its second.
    const start = createInitialState();
    start.records.classCredit.producer = 23 * 3600;
    start.records.classCredit.engineer = 0.5 * 3600;
    ownCells(start, cellsWithin(2));
    const turn = turnOn(start);
    for (const action of [
      { type: "placeModule", module: "sine", cell: { q: 0, r: 0 } },
      { type: "placeModule", module: "triangle", cell: { q: 1, r: -1 } },
      { type: "placeModule", module: "triangle", cell: { q: -2, r: 2 } },
    ] as const) expect(turn.apply(action).ok).toBe(true);
    const before = turn.state.game.rates.total;
    placeAllowanceGreedily(turn);
    expect(turn.state.game.board.cables.filter((c) => c.type === "sync")).toEqual([{ type: "sync", source: { q: 0, r: 0 }, target: { q: -2, r: 2 } }]);
    expect(gt(turn.state.game.rates.total, before)).toBe(true);
    expect(turn.state.game.rates.oscillators.find((o) => o.module === "sine")!.instances).toHaveLength(1);
  });
});

describe("laying out the breather oscillators", () => {
  // Engineer Lv 8 (the Drone), two Releases on either side of O, and every
  // oscillator but one already placed off to the side: lone Sines, which
  // close nothing.
  function gap(arc: "demo" | "record"): PaceTurn {
    const start = createInitialState();
    start.records.classCredit.engineer = 23 * 3600;
    ownCells(start, cellsWithin(2));
    start.game.board.arc = arc;
    start.game.prestiges = 1;
    const turn = turnOn(start);
    const cells = [{ q: 1, r: -1 }, { q: -1, r: 1 }];
    for (const cell of cells) expect(turn.apply({ type: "placeModule", module: "release", cell }).ok).toBe(true);
    const rest = [{ q: 2, r: 0 }, { q: 1, r: 1 }, { q: 0, r: 2 }, { q: -1, r: 2 }, { q: -2, r: 2 }, { q: -2, r: 1 }, { q: -2, r: 0 }];
    const allowance = grantsOf(turn.state).allowance.oscillator;
    for (const cell of rest.slice(0, allowance - 3)) expect(turn.apply({ type: "placeModule", module: "sine", cell }).ok).toBe(true);
    return turn;
  }
  const atO = (turn: PaceTurn) => turn.state.game.board.placements.find((p) => p.cell.q === 0 && p.cell.r === 0)?.module;

  it("in Record, weighs breather ν/s by the breather's share of credited time: a Drone between two Releases", () => {
    const turn = gap("record");
    placeAllowanceGreedily(turn);
    expect(atO(turn)).toBe("drone");
  });

  it("before Record, reads flow ν/s alone", () => {
    const turn = gap("demo");
    placeAllowanceGreedily(turn);
    expect(atO(turn)).not.toBe("drone");
  });
});

// The Record fight (issue #104): the Goal's wall fought with the Arm its
// modifier asks for.
describe("fighting a Record wall", () => {
  // Record begun, every class far up its ladder, and the cells to the
  // `Only Pulse damage` Granite (1,3) owned: it is the nearest Granite.
  function toOnlyPulse(): GameState {
    const start = createInitialState();
    start.game.openClasses = ["engineer", "producer", "mixer", "roadie"];
    for (const habitClass of ["engineer", "producer", "mixer", "roadie"] as const) start.records.classCredit[habitClass] = 40 * 3600;
    ownCells(start, [{ q: 0, r: 1 }, { q: 0, r: 2 }, { q: 1, r: 2 }]);
    start.game.board.arc = "record";
    start.game.prestiges = 3;
    start.game.console.channels.flywheel = 200;
    start.game.console.channels.pulse = 200;
    return start;
  }

  // The `Only in breathers` Quartz (−4,2): flow regenerates it whole, so
  // it falls only where one breather (10 minutes of a 50-minute session)
  // takes it from full. Its time reads as credited time, the breather's
  // seconds × 5.
  function breatherWall(full: number, breatherDamage: number): GameState {
    const s = createInitialState();
    const cell = { q: -4, r: 2 };
    s.game.rates.walls = [{ cell, damage: D(0), regen: D(2e8), net: D(-2e8), full: D(full), pressure: 0.3, pressed: 0, filtered: false, breatherDamage: D(breatherDamage) }];
    return s;
  }

  it("weighs an Only in breathers wall by its fall in one breather", () => {
    const target = [{ q: -4, r: 2 }];
    // 2 × 3e8 − 2e8 = 4e8 a breather second: 1e10 falls in 25 s.
    expect(secondsToFall(breatherWall(1e10, 3e8), target)).toBeCloseTo(25 * 5, 6);
    // 1e13 would take 25 000 s, longer than a breather.
    expect(secondsToFall(breatherWall(1e13, 3e8), target)).toBe(Infinity);
    // Outpaced by its regen even in a breather.
    expect(secondsToFall(breatherWall(1e10, 5e7), target)).toBe(Infinity);
  });

  it("strikes an Only Pulse damage wall with a Pulse", () => {
    const start = toOnlyPulse();
    expect(goalWalls(start)).toEqual([{ q: 1, r: 3 }]);
    const turn = turnOn(start);
    followGoal(turn);
    const onIt = turn.state.game.rates.arms.filter((a) => a.role === "strike" && a.struck.some((w) => w.cell.q === 1 && w.cell.r === 3 && gt(w.damage, 0)));
    expect(onIt.map((a) => a.module)).toContain("pulse");
    expect(onIt.every((a) => a.module === "pulse")).toBe(true);
  }, 120_000);
});

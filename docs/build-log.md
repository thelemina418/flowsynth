# Build log

One short entry per spec chunk: what was built, what was improvised, and what the pace runner said (`docs/spec/00-overview.md`).

## Chunk 01: Foundation

Issues #15–#21 (parent #14), on `integration/spec-01-foundation`.

### Deleted

- The retired engine and UI, about 93 000 lines across three commits: chords and the chord layer, allocation, capacity, drafts, rarity, merges, scrap, forge, mutators, world and world combat, catalog, achievements, the old `App` and every surface it rendered (render, hex detail, inventory, library, encyclopedia, world, focus), and their tests.
- The recorders, evidence captures and balance and playthrough tooling in `tools/`.
- The docs the remaining code no longer reads, plus `CONTEXT.md`, moved to `docs/archive/`. So did the old agent process docs (review workflow, verification, recordings, visual evidence, briefs).
- The kept modules were trimmed to practice facts: `trust`, `clock`, `habits`, `goals` (now `intentions`), `notes`, `records`, `apps`, the save layer and `shared-save`. The bucket nous, the offline/suspension split, breather gap handling and the economy constants are gone.

### Built

- `num.ts` wraps `break_eternity` with `D()`, arithmetic, comparison and `fmt()`, and every `fmt` case is tested. The fault guard is a no-NaN-Decimal check at the `apply`/`advance` boundary.
- `GameState` is split into `records` (real life: habits, practice log, sessions, Notes, Intentions, class credit) and `game` (nous, mode, session, open classes, legacy line). All mutation goes through `apply`, and time goes through `advance(state, seconds, 'flow' | 'breather' | 'upgrade')`. Both are pure: they return the next state and never touch the one given. `'upgrade'` and `'breather'` are no-ops for now.
- Save v16 writes the nested state exactly, Decimals included. It keeps the stale-tab guard (ADR-0032), the explicit lost-money recovery (ADR-0082), and a newer build's save is never overwritten.
- The v15 → v16 migration keeps the real-life records. Every habit waits for its class, and the game starts fresh apart from `Legacy era · <n> modules · archived`. The original v15 text is kept under `flowsynth.save.original.pre-v16`.
- `npm run pace` is the pace runner skeleton. It runs a scripted player through `apply` and `advance` and prints milestones beside `progression-map.md`.
- The Preact shell (`src/ui/shell/`). Opening the app loads, migrates and saves. It shows the recovery choice when a load requires it, and asks each habit awaiting a class for one, offering only open classes. A choice credits the habit's live credited flow seconds through `apply`'s `chooseClass`, which refuses closed classes and repeats. A unit test (`src/ui/copy.test.ts`) scans every UI source string for the banned words and exclamation marks.

### Improvised

- **The fixture scrub.** No exported v15 save existed on this machine, so `src/engine/fixtures/saves/v15-migration.json` was generated with the retired engine at `424a224`. It covers 8 sessions over about 8 days, 3 habits (one archived), live and manual logs, honesty events, 9 Notes, 3 Intentions and 4 modules. All its text is placeholder, so no scrub was needed. The generator script is in the fixture's README.
- **The pre-v15 refusal.** v10–v14 saves are refused rather than chained. The message is now one plain sentence, and the original is kept under the same pre-v16 key as a v15 save.
- **The legacy count.** `n` counts every module in the v15 `modules` array, placed or unplaced, excluding the retired `mutatorForge`. Banked roll offers aren't counted.
- **Class credit is live time only.** The spec says a migrated habit's "credited time is credited to that class". `classCredit` is defined as live credited flow, so the choice credits the habit's `live` practice-log seconds, not `Habit.seconds`, which includes manual logs. For the fixture that's 6 301 s, 3 901 s and 3 601 s against 7 501 s, 6 601 s and 3 601 s.
- **The shell's scope.** It shows only what first load owes: the recovery choice, the class choice, and a one-line notice for an unreadable or refused save. Once nothing is owed, the page is empty until chunk 02. Archived habits are asked too, marked `· archived`, so their live time reaches a class. The recovery offers `Recover`, `Download original` and `Not now`. `Not now` leaves the save untouched and unwritten, and the next load asks again.
- **A carried-over session and the class choice.** A v15 save with a running session migrates with that session: it is the player's real session. `chooseClass` changes records only, never the board, so it is open in any mode and the first load asks for classes even mid-session. The choice credits the live seconds logged so far; flow after it accrues to the class through `advance`; ending the session credits nothing twice, because class credit never comes from the session's log entry. The running session's seconds from before the choice don't reach the class. The fixture has no running session; `save-v15-migration.test.ts` builds one.
- **Which lost v15 figures ask for recovery.** Only figures the migration keeps: a running session's accounting and its provisional bucket nous. A null `nous`, `world.frontier`, `forge.progress`, `scrap`, `arete` or module reserve is discarded with the retired game and loads ordinarily.
- **The dev JSX transform is off for builds** (`vite.config.ts`). Under vitest the build-purity test's build picked Preact's development JSX, which writes absolute source paths into `dist/`.

### Review fixes

- `apply` and `advance` became pure through one shared `transact` step (clone, run, refuse or NaN-check). Tests that walk one held state use the fixtures' `applyIn`/`advanceIn`, which write the returned state back in place.
- `serialize` takes `savedAt` from its caller; the engine reads no clock.
- `numeric.ts` is gone: `requireFinite` lives in `num.ts` and throws its one `NumFault`.
- Version 15 reads only as the real pre-reset save. The readers for the two interim shapes that never left the branch (#15's flat one, #17's nested one under v15) are gone.
- Goal became Intention inside the engine (`intentions.ts`, `Intention`, `createIntention`…). GLOSSARY.md keeps Goal for the board's signpost line. Saved field names (`goalId`, `goal`, `goalsAdvanced`, `goalSeconds`) keep their spelling so v15 and v16 read the same keys.
- The banned-word test scans the engine's strings too; nothing needed changing.
- The class choice lost its explanatory line. The recovery shows only what ADR-0082 asks, as readouts: `Unreadable · <paths> · start at 0` and `Kept · your habits, sessions, Notes and Intentions, and the original save`.
- Removed the banking experiment, the old-UI `.impeccable` critiques and reviews, and pointed ADR-0074, 0081, 0082, 0088 and 0089 at `docs/archive/`.

### Pace runner

The first output, unchanged at the end of the chunk:

```
Pace run: 300 sessions, 250.0h credited

Milestone                         Reached       Target
--------------------------------  ------------  -------------------------------------------
Engineer opens                    0.0h          at the start (0h)
Producer opens                    0.0h          at the start (0h)
Roadie opens                      not reached   first contact with Flint (Sketch, 0–15h)
Mixer opens                       not reached   conquering the marked Schist (Demo, 15–60h)
First Shale conquered             not reached*  Sketch, 0–15h (ring 1)
...
Master finished (Encore opens)    not reached*  250h

* the engine has no such fact yet

DRY 0.0h–250.0h: 250.0h with no new milestone
```

As expected: there is no board yet, so nothing past the two starting classes can be reached. The whole 250 h stretch is flagged dry.

## Chunk 02: Board

Issues #24–#28 (parent #23), on `integration/spec-02-board`.

### Built

- `hex.ts`: pure axial geometry (distance, rings, neighbours in one fixed direction order, rotation and mirroring of offsets, the 91-cell lifetime board, flat-top pixel layout). `board.ts` derives each cell's kind (open, wall, dark) from the owned cells and the arc, and `map.ts` is the placeholder authored map: Shale at (−1,1), Flint at (2,−1) opening Roadie.
- `game.board` holds the owned cells, the arc (Sketch, radius 2) and the placements. `game.allowance` (2 oscillators) and `game.arrived` (Sine, Triangle) are plain facts chunk 04 will grant. Save v16 reads them additively; an older v16 save loads the opening board.
- `apply` gains `placeModule`, `moveModule` and `removeModule` (`placement.ts`), refused outside upgrade mode, onto walls, dark or occupied cells, beyond allowance, or for a type that hasn't arrived.
- Patterns as data in `modules.ts`, tested in all six rotations and their mirrors (`resonance.ts`). `rates.ts` computes `BoardRates` once per layout change and on load, with identity legs for charge, faders and pressure. Flow credits `rates.total` per second through the trust layer.
- The board in SVG (`src/ui/board/`): flat-top plates, walls as unlit stone with Shale's initial and Flint's Roadie mark, dark cells as broken outlines, modules with hue and glyph, the tray, drag and click-to-pick with keyboard, and engraved resonance outlines that pulse in flow.
- The Hex detail panel (#27): a fixed panel under the board, empty until a cell is clicked, at most five lines read from the cached `BoardRates`, opened by click, keyboard or touch and dismissed by Escape or a tap away.
- The pace runner's placement hook (#28): `placeAllowanceGreedily` fills the allowance through `apply`, and the report prints the board's layout, ν/s and the era's ν.

### Improvised

- **The tray (#25).** Until chunk 04's allowance chips, the tray beside the board shows one entry per arrived type (`Sine`, `Triangle`). Any arrived type can be placed while oscillator allowance remains. Once allowance is spent the entries stay, muted, rather than disappearing.
- **Move onto an occupied cell swaps (#25).** Moving a placed module onto another occupied open cell swaps the two in one action.
- **Removing (#25).** A placed module returns to unplaced by picking it and clicking (or dropping on) the tray.
- **Invalid saved placements (#25).** A placement whose type is unknown, whose cell isn't an owned open cell, or whose cell already holds a module returns to unplaced instead of failing the load. A save without allowance or arrived types loads the opening's (2 oscillators; Sine and Triangle).
- **Refusal copy (#25).** A refused placement keeps the pick and shows its reason in one quiet line under the board (`That cell is a wall.`, `Oscillator allowance is full.`, `The board is locked while a session runs.`).
- **Patterns as direction paths (#26).** Each partner cell in a pattern is a path of steps through the six directions, relative to the oscillator, and every step asks one adjacency function (`adjacent` in `engine/resonance.ts`). Chunk 08's Sync cables extend that function. Square's threshold is the same data: all six sides, with `atLeast: 4`, and its partners are the occupied sides.
- **Rates are not persisted (#26).** `game.rates` is left out of the save text. The reader recomputes it once from the loaded layout, and the v15 migration computes it once from the opening board. A fresh state carries empty rates, since the opening board holds no module.
- **The acceptance hour (#26).** The ticket gives one trusted hour on the acceptance layout as 3.5 × 3600 ν. That figure is the two Triangles' share. The Sine makes its base 1 ν/s too, so the board totals 4.5 ν/s and the hour yields 4.5 × 3600. The test asserts both.
- **One outline per set of cells (#26).** Instances that cover the same cells, such as the acceptance layout's two Triangles, draw one outline, since two would coincide. The outline is the union's boundary, drawn in the gutter between plates with a dark undercut for the engraving. It pulses by stroke opacity over 3.2 s in flow, and holds still under `prefers-reduced-motion`.
- **No flow clock in the shell yet (#26).** Nothing in this chunk starts a session from the page, so the shell has no flow ticker. The ν readout and the outlines read the state signal, so they rise and pulse as soon as flow time passes through `advance`. Chunk 04's flow screen adds the clock.
- **Hex detail placement and clicks (#27).** The Hex detail sits under the board, full stage width, with its five-line lane reserved, so it never moves the board and draws nothing until the first click. Every cell click (and Enter or Space on a focused cell) reads that cell. In upgrade mode the same click still picks or places, and after a placement the panel reads the cell the module landed on. In flow, pause and breathers it only reads. Escape and a tap away empty it and cancel any pick together. A tap inside the panel keeps both.
- **Keyboard reach (#27).** The board is one tab stop (roving focus), starting at (0,0) and then wherever focus last sat. The arrow keys move between cells, dark ones included, so every cell reads from the keyboard without 91 tab stops. Up and down step along a column. Flat-top hexes have no straight left or right neighbour, so left and right zig-zag along a drawn row (from an even column east steps down-right, from an odd column up-right), and a step left undoes a step right. Focus stops at the lifetime board's edge.
- **Dark cells as targets (#25).** During a pick, dark cells carry the muted invalid-target outline like walls.
- **The board keeps the touch floor (#24).** The board scales with its width only, so on a desktop width every cell stays at least 44px across its flats and a short window scrolls. Below 680px the tray drops under the board; at phone width the board only has to fit.
- **Hex detail copy (#27).** Each oscillator type says what closes its resonance (Sine `between`, Triangle `closes`, Square `held by`, Saw `ends`) and what it needs when it isn't resonating. A placeholder wall reads `Wall`, a dark cell `Dark cell · beyond this arc`, and a Release `No resonance pattern`. Rates and factors show two decimals with at least one (`1.0`, `1.75`), truncated like every shown figure. The inspected cell keeps a thin ink outline.
- **Placeholder walls carry no initial (#24).** Only Shale and Flint are named in this chunk, so only they carry an initial (and Flint the Roadie mark). Every other wall inside Sketch's radius is nameless unlit stone until chunk 05 authors the map.
- **The pace runner's greedy placement (#28).** In upgrade mode before the first session, and again after each session, the scripted player fills its remaining allowance one oscillator at a time. Each candidate (every arrived type on every owned cell) is tried through `apply`, which is pure, and the one that most raises `rates.total` is applied. Ties keep the first candidate in arrived-type, then owned-cell order, so on the opening's allowance of 2, where nothing can resonate, it places two Sines at (0,0) and (1,0). It never moves a placed oscillator. With allowance 3 the third oscillator closes a resonance (`pace.test.ts`). `runPace` takes an optional `start` state so tests can grant what chunk 04 will. ν/s prints as the Hex detail shows it (`fmtRate` in `num.ts`: two decimals with at least one, truncated like every shown figure).

### Review fixes

- **A Producer class choice recomputes the rates.** `chooseClass` credited banked live seconds to Producer without recomputing, so the Flywheel's output went stale until the next layout change. `apply` now recomputes once when the choice changes Producer credit.
- **The plug leaves the target's centre to the cell.** The plug's 52-unit (about 46px) hit circle sits 24 units from the target's centre and covered it, so a centre click on a patched target picked the cable. Any 44px circle near the target's edge reaches one of the two centres beside it, so the circle stays and is clipped (`clip-path`, evenodd) to leave a 24-unit disc (about 21px) on the target's centre. Browsers hit-test the clipped shape, so a click there falls through to the cell and inspects or picks it, while the rest of the circle, the plug itself included, stays the plug's.
- The cable-crossing test moved into `hex.ts` with the geometry. `cableFrom` and the layout lock live once in `placement.ts`; `takesCharge` (`modules.ts`) is the one rule for which deliveries charge. `num.ts` gained `ln`, so no Decimal method is called outside it. The saved-cable reader returns the cables it keeps without changing the board it reads.
- The Hex detail's patched-target line handles each target kind exhaustively: a wall reads by name, and a dark target, which the rules refuse, is no longer read as a wall.

### Pace runner

At the end of the chunk, `npm run pace` (250 credited hours):

```
Pace run: 300 sessions, 250.0h credited
Board: 2 oscillators, 2.0 ν/s — Sine (0,0), Sine (1,0)
Era ν: 1.8e6

Milestone                         Reached       Target
--------------------------------  ------------  -------------------------------------------
Engineer opens                    0.0h          at the start (0h)
Producer opens                    0.0h          at the start (0h)
Roadie opens                      not reached   first contact with Flint (Sketch, 0–15h)
Mixer opens                       not reached   conquering the marked Schist (Demo, 15–60h)
First Shale conquered             not reached*  Sketch, 0–15h (ring 1)
...
Master finished (Encore opens)    not reached*  250h

* the engine has no such fact yet

DRY 0.0h–250.0h: 250.0h with no new milestone
```

The board makes nous now: the player lays out the two Sines before the first session, so 2 ν/s over every credited second, 2 × 250 h × 3600 = 1.8e6 ν. The allowance never grows (chunk 04 grants it), so the opening layout can't resonate and the rate stays flat. Nothing spends nous and no wall can be conquered yet, so no further milestone is reachable and the whole run is still flagged dry.

## Chunk 03: Charge and cables

Issues #31–#35 (parent #30), on `integration/spec-03-charge`.

### Built

- The Modulator category (#31): `game.allowance` gains `modulator: 1` and the Flywheel arrives at the start. A modulator carries a facing (`hex.ts`: six facings named NE, SE, S, SW, NW, N), and `apply`'s `rotateModule` turns it a step either way in upgrade mode. The faceplate draws a pointer and a jack, and `r` / `Shift+R` turn the inspected or picked module.
- Reach and the charge factor (#32). Output and reach are catalogue data (`modules.ts`): the Flywheel makes 1 charge/s plus 0.1 per lifetime Producer hour, up to 3, into a faced reach of two cells in a line. The Pulsewell's data is there too, but it hasn't arrived (chunk 04). `computeBoardRates` runs modulators first: every oscillator in reach receives the full output, deliveries sum, and the oscillator's charge leg is `1 + ln(1 + charge/s received)`. Rates are recomputed after a layout or facing change, on load, and when a flow session ends. The board outlines a shown modulator's reach, and the Hex detail adds its effect line.
- Patch cables (#33): `board.cables`, `game.cableAllowance` (1) and `game.arrivedCables` (Patch). `apply` gains `patchCable`, `repatchCable` and `unplugCable` (`cables.ts`), refused onto dark cells, onto the source's own cell, beyond length 3, beyond the allowance, or across another cable. A patched modulator delivers its whole output to the target in place of its reach. The board draws cords from the jack to a plug that sags below the line, with beads in flow. The tray holds a cable entry.
- Patching into walls (#34): a wall inside the arc is a Patch target. A patched modulator's output into a wall is that wall's damage/s at 1:1, beside its authored regen (Shale 0.1/s, Flint 10/s) and net, in `rates.walls`. Nothing applies it to HP yet (chunk 05). The Hex detail reads `Taking 1.0/s · regen 0.1/s` on a patched wall and `patched → Shale` on its modulator.
- The pace runner tends modulators and cables (#35). After the oscillator allowance, `placeAllowanceGreedily` places the modulator allowance one modulator at a time, trying every owned cell in all six facings, then the cable allowance one Patch at a time from each placed modulator to each cell of the lifetime board. Each step keeps the candidate that most raises total ν/s. The board line adds charge/s and each patched wall's damage/s.

### Improvised

- **Turning (#31).** Clicking the picked modulator again turns it clockwise, `Shift+R` turns it counter-clockwise, and a new placement faces NE. The pointer is drawn in ink over the nameplate. A saved facing that is missing or invalid reads as NE, and a type without facing drops it.
- **The Modulator hue (#31).** The Modulator category takes the old generator green (`hue-generator` became `hue-modulator`).
- **Per-target output (#32).** Every module in reach, or at a Patch's target, receives the full output; it isn't split. The Pulsewell's patched output is left to chunk 04.
- **Reach is a fixed shape (#32).** Walls don't block it, and reach charge that lands on a wall is wasted. Only a Patch damages a wall (#34).
- **The Flywheel's output through a session (#32).** Output is read from lifetime Producer credit when rates are recomputed, so it holds still through a session and updates when the session ends. A class choice that credits a habit's banked live seconds to Producer recomputes the rates once, so the readout never disagrees with the board (story 69); a choice that adds no Producer credit, or is refused, recomputes nothing.
- **Patch targets (#33).** Any open cell is a target, empty ones included, so a cable can be laid before its target is filled.
- **Unplugging (#33).** Moving, swapping or removing a patched modulator unplugs its cable. A target cell emptying leaves the cable where it is.
- **The patch gesture (#33).** Three clicks: the tray's cable entry, the modulator's jack, then the target. The plug is the placed cable's pick handle; picked, it re-aims on the next target or unplugs on the tray.
- **Crossing (#33).** Two cables cross when their straight segments between cell centres meet anywhere but a shared endpoint. Collinear overlap and running through the other's endpoint count. The test runs exactly on the integer axial cells.
- **Invalid saved cables (#33).** A saved cable is read through the same patch rules, in saved order, and one that fails them is unplugged instead of failing the load. A chunk-02 save gains the opening's cable allowance and Patch.
- **Wall damage as a rate only (#34).** `rates.walls` lists the walls in the order a Patch first targets them. `regen` is null for a placeholder wall, so its readout leaves the regen leg out. Flint's regen reads `regen 10.0/s` through `fmtRate`, like every rate. A patched Flint keeps `opens Roadie` on its name line, and the `Taking …` line becomes its one effect line.
- **The Hex detail copy (#32–#34).** A modulator reads `Flywheel · Modulator · facing NE`, then `1.0 charge/s · reach → Triangle, Sine` (nearest first, oscillators only), `1.0 charge/s · no module in reach`, `patched → Sine`, `patched → Open cell` or `patched → Shale` (`Wall` for a placeholder). An oscillator's legs line adds its charge leg once it receives charge.
- **The pace runner's modulator and cable pass (#35).** A modulator candidate is a placement followed by up to five clockwise turns, and a cable candidate a `patchCable` to any of the 91 lifetime cells. Each candidate runs through `apply`, which is pure, and a refused one is dropped. A modulator is placed even when it raises nothing, as an oscillator is. A cable is placed only when it raises total ν/s, so wall targets are never chosen (they lower ν/s). Ties keep the first candidate in arrived-type, owned-cell, facing, then target order. Nothing placed is moved, turned or unplugged afterwards. The report's placements carry facing, and it gains `cables`, `charge` and `walls`. The board line reads `<n> oscillators, <n> modulator(s), <ν/s>, <charge/s>[, <Wall> <damage/s>…] — <layout>[, Patch (a) → (b)]`. `pace.test.ts` grants a pre-placed Flywheel that faces off the board, to show a Patch is taken when it raises ν/s, and a pre-patched Shale for the damage figure.

### Review fixes

- **A Producer class choice recomputes the rates.** `chooseClass` credited banked live seconds to Producer without recomputing, so the Flywheel's output went stale until the next layout change. `apply` now recomputes once when the choice changes Producer credit.
- **The plug leaves the target's centre to the cell.** The plug's 52-unit (about 46px) hit circle sits 24 units from the target's centre and covered it, so a centre click on a patched target picked the cable. Any 44px circle near the target's edge reaches one of the two centres beside it, so the circle stays and is clipped (`clip-path`, evenodd) to leave a 24-unit disc (about 21px) on the target's centre. Browsers hit-test the clipped shape, so a click there falls through to the cell and inspects or picks it, while the rest of the circle, the plug itself included, stays the plug's.
- The cable-crossing test moved into `hex.ts` with the geometry. `cableFrom` and the layout lock live once in `placement.ts`; `takesCharge` (`modules.ts`) is the one rule for which deliveries charge. `num.ts` gained `ln`, so no Decimal method is called outside it. The saved-cable reader returns the cables it keeps without changing the board it reads.
- The Hex detail's patched-target line handles each target kind exhaustively: a wall reads by name, and a dark target, which the rules refuse, is no longer read as a wall.

### Pace runner

At the end of the chunk, `npm run pace` (250 credited hours):

```
Pace run: 300 sessions, 250.0h credited
Board: 2 oscillators, 1 modulator, 3.38 ν/s, 3.0 charge/s — Sine (0,0), Sine (1,0), Flywheel (0,1) facing NE
Era ν: 3e6

Milestone                         Reached       Target
--------------------------------  ------------  -------------------------------------------
Engineer opens                    0.0h          at the start (0h)
Producer opens                    0.0h          at the start (0h)
Roadie opens                      not reached   first contact with Flint (Sketch, 0–15h)
Mixer opens                       not reached   conquering the marked Schist (Demo, 15–60h)
First Shale conquered             not reached*  Sketch, 0–15h (ring 1)
...
Master finished (Encore opens)    not reached*  250h

* the engine has no such fact yet

DRY 0.0h–250.0h: 250.0h with no new milestone
```

The opening owns four cells. The two Sines take (0,0) and (1,0), and from either cell left the Flywheel's two-cell reach meets one Sine. The player keeps the first, (0,1) facing NE, which reaches (1,0) and then Flint. That Sine's charge factor starts at 1 + ln 2, so the board makes 2.69 ν/s before the first session. Sessions alternate Engineer and Producer, so the Flywheel reaches its 3 charge/s cap at 20 Producer hours, about 40 credited hours in, and the board holds 2 + ln 4 = 3.38 ν/s from there. The era's ν rises from 1.8e6 to 3e6. A Patch would deliver to that one Sine in place of the reach, which raises nothing, so the cable stays unused. Patching into Shale would cost ν/s and leads to no milestone until chunk 05 lets it fall, so no further milestone is reachable and the run is still flagged dry.

## Chunk 04: Cadence

Issues #38–#45 (parent #37), on `integration/spec-04-cadence`.

### Built

- **Class levels and grants (#38).** `levels.ts` owns the thresholds (0.5, 1.5, 3, 5, 8, 12, 17, 23, 30 h, then each step 1 h longer: 38, 47, 57, 68…) and the grant ladders as data. `classLevel` gives a class's level and its current and next thresholds. `grantsOf` is the one derivation of the allowance per category, the cable allowance and the arrived module and cable types, from `records.classCredit` and `game.openClasses`. The four old `game` fields are gone: the save no longer writes them and ignores them on read. Placement, cables, the saved-cable reader, the tray and the pace runner all read `grantsOf`.
- **The tray's chips (#38).** Each category group is headed by its unplaced allowance (`Oscillators 1`), muted at 0, once a session has completed. The cable entry's count is the cables' chip.
- **Begin flow and the flow screen (#39).** `startSession` takes `{ habitId, target, now }`: it selects the habit and starts, refused without a known, unarchived, classed habit (`Choose a habit first.`) or outside 10–180 minutes (`Choose a length from 10 to 180 minutes.`, null included). `Shell.boundary(presence)` advances flow or paused by the wall gap and drift step since the last boundary, marks the target once, and saves; `main.tsx` calls it every second and on `visibilitychange` (and `pagehide`). The flow screen shows the board, ν, the class line, `Ready · N`, the ported clock, Pause/Resume, End and the Notes door.
- **End of session (#40).** `Shell.end()` flushes a visible boundary; with provisional time owed it shows the ported honesty report (its three answers and copy), whose answer settles the pool and then ends. Otherwise it ends directly. The session tracks `nousMade` (trusted flow ν, plus provisional ν on a non-missed answer). The summary gains `nous`, `habitClass`, `classSeconds`, `levelBefore` and `levelAfter`, all defaulting on read, and reads as one line (`+8 100 ν · Engineer +30 min`, ` → Lv 1` when crossed) with one `Continue` control; dismissed, it leads to upgrade mode.

- **The Goal and the first screen (#42).** `goal.ts` holds each arc's priority list as data (label, `shown`, `done`); `goalOf` returns the first entry shown and not done. Sketch: `Place a third oscillator`, `Conquer Shale`, then `Conquer Basalt`, `Reach Flint`, `Prestige` declared with `shown` false. `disclosureOf` gives the chips, class levels and doors from the first completed session on. Upgrade mode draws the Goal under ν; the flow screen doesn't. A fresh start renders exactly the nine first-screen things.
- **The Almanac (#43).** `reattuneHabit {habitId, habitClass}` changes only `habitClass`, upgrade mode only; it refuses an unknown or archived habit (`Habit not found.`), a habit awaiting its class (`Choose this habit's class first.`), a closed class and the same class (`Piano is already Engineer.`), each leaving the state deep-equal. `almanac.ts` `dayStrip(state, habitId, days, now)` buckets the practice log by the local day `intentions.localDayStart` gives (now exported), walking back by calendar date; `almanac.test.ts` joins `npm run test:calendar`. The door sits in `nav.shell-doors`; `Shell.openAlmanac()` opens it only in upgrade mode once the doors show, and rolls Intentions to today first. Four surface files (`AlmanacHabits`, `AlmanacIntentions`, `Notes`, `AlmanacHistory`) under `Almanac.tsx`, styled in `almanac.css`.

- **The breather (#41).** `endSession` banks `{ seconds: clamp(credited ÷ 5, 300, 900) }` from 600 credited seconds, replacing any bank, and the summary carries `breather` (seconds or null) as its second line, `Breather banked · 10 min`. `Mode` gains `breather`; `game.breather` holds `banked`, `running` and `result`. `takeBreather`, `endBreatherEarly` and `dismissBreatherResult` live in `engine/breather.ts`. `advance(…, 'breather')` moves `running.elapsed` by the wall gap and, at the length, pays `rates.breatherTotal × seconds` once and lands in upgrade mode; in any other mode it changes nothing. Each `OscillatorRate` gains `breatherRate` (Release's breather base 6 in `modules.ts`), and `BoardRates` gains `breatherTotal`, in the same `computeBoardRates` call. The Shell's boundary runs breather time; upgrade mode shows `Take breather · N min` beside `Begin flow`, the calm screen shows only its line and `End early`, and `Breather complete · +… ν` shows with `Continue` until dismissed. The spec's full loop is `src/ui/shell/breather.test.ts`.

- **The Encyclopedia (#44).** `engine/encyclopedia.ts` holds the thirteen entries as data (id, title, readout lines, reveal predicate). `game.encyclopedia = { revealed, seen }`: id lists that only grow. `revealEntries` runs inside every accepted `apply` commit, every flow and breather `advance` commit, `createInitialState` and both save readers, so a fresh start reveals Walls, Sine and Triangle. `readEntry {id}` marks a revealed entry seen and refuses an unrevealed one. The save reads each set as known ids once each (seen kept within revealed), empty when missing, then reveals from the loaded state. A v15 save's retired encyclopedia is dropped. The door sits beside the Almanac's in `nav.shell-doors` with one 6 px `[data-unseen]` dot while `hasUnseen`. `Encyclopedia.tsx` (list → entry view, `‹ Entries` back) is opened by `Shell.openEncyclopedia()` (upgrade mode, doors shown) and closes on Close, Escape, or a pointerdown outside the panel. The copy test checks every entry's title and lines.
- **The pace runner's cadence (#45).** Each session starts through `startSession` with the round-robin habit. Tending after it follows ADR-0095, upgrade mode first: place the allowance (which grows with levels, the arrived types as candidates), the patch pass, buy faders (still empty), then `takeBreatherInFull`: `takeBreather`, `advance(length, 'breather')`, `dismissBreatherResult`. The `class-level-5` probes read `classLevel`. The report adds `Classes: Engineer Lv n, Producer Lv n` (open classes) and `Breathers taken: n`.

### Improvised

- **Arrival order (#38).** Credit history isn't kept, so a derived type arrives in the order of the threshold (in hours on its class) that brought it, ties by class order (Engineer, Producer, Mixer, Roadie). Start types come first.
- **Roadie and Mixer ladders (#38).** Declared empty: their types (Blade, Guard Plate) don't exist yet, and a closed class grants nothing. Chunk 05 fills Roadie's.
- **The Pulsewell's patched output (#38).** Per target, as chunk 03's outputs are: patched, it delivers its 0.5 charge/s to its one target, and unpatched 0.5 to each of its six neighbours.
- **Test fixtures (#38).** `giveOscillators` and `giveProducer` set class credit at the lowest level that grants what a test asks for. Producer credit also raises the Flywheel's output, so chunk 03's charge and wall tests that needed a second modulator or cable now read Producer Lv 1 or 2 figures (1.05 or 1.15 charge/s).
- **Reload mid-session (#39).** On boot, a flow session's wall gap since `savedAt` goes to `advance` as an `offline` absence, then a visible zero-second boundary settles it, as the old console's resume-from-save did. A paused session moves nothing. The old console opened the honesty report here; it doesn't any more (that's #40's End).
- **Unclassed and open-ended test sessions (#39).** The engine starts neither now. The `begin` fixture stands in for a migrated save: a null target starts a planned session and clears its plan, and a habit still awaiting its class is lent a class for the start only. One records test makes an unstructured session by clearing `activeHabitId` after the start.
- **The Begin flow panel's extras (#39).** A quiet `Back` closes the panel, and the custom length is a minutes field (10–180). The new habit's class buttons create it on click, and the panel selects it.
- **Notes in flow (#39).** Ported with its CAPTURE/LOGGED faces, composer copy, live tag and stamp, as a panel under the console rather than a modal. The old chime, Notification, and tab-title flip are not ported: the spec asks only that the target be marked once, and nothing asks for notification permission.
- **`End` with provisional time owed (#39).** `endSession` still refuses, and the flow screen shows that refusal as its one quiet line. #40 puts the honesty report there.
- **The summary's class figures (#40).** `classSeconds` is the session's credited seconds when the session habit has a class at End (accrueLivePractice credits all live time to it), else 0. `levelBefore` is derived as the level of `classCredit − classSeconds`, not captured at start. A migrated habit that chose its class mid-session would overstate both; the case is rare. A classless summary reads `+N ν · +M min`. Minutes truncate, like every shown figure.
- **Honesty report state (#40).** "Ending" is a Shell signal, not saved: a reload with the report open lands back on the flow screen, and End asks again. Answering from a paused session resumes it first (the report settles only in flow), with no time passing between.
- **The dismiss control (#40).** `Continue`, the old summary's dismissal word. The honesty report keeps its eyebrow `BEFORE YOU WRAP UP` and its `Practiced the whole time away` label.
- **v15 summaries (#40).** The retired game's `earned` isn't carried into the summary's `nous`; it defaults to 0.
- **The Goal past Shale (#42).** With Shale's cell open and every later entry inert until chunks 05 and 06, `goalOf` returns null and no Goal line is drawn. The spec's "always exactly one Goal" holds again once chunk 05 fills `Conquer Basalt` and `Reach Flint`.
- **First-session disclosure (#42).** Read off `records.sessionsCompleted > 0`, which a migrated save already carries; no new field. The doors' place is an empty `nav.shell-doors[data-doors]` at the start of the transport row, drawn only then; #43 and #44 put the Almanac and Encyclopedia doors inside it.
- **The calm screen's clock (#41).** `9:41`: the ported `formatClock` with the leading minute zero dropped, counting the time left rounded up. Its line and clock sit centred with no board drawn, as the spec's "shows only" reads.
- **Reload mid-breather (#41).** On boot, a running breather advances by the wall gap since `savedAt` at once, so the calm screen opens with the right time left, and a breather whose deadline passed while closed opens straight to its result. That boot step is the "first boundary after load".
- **End early (#41).** It flushes a boundary first, so ending at or past the deadline completes the breather and pays rather than re-banking.
- **The full loop's board (#41).** A fresh start places nothing, so its breather would pay 0 ν. The acceptance test places Sine, Triangle, Triangle (Engineer Lv 1's third oscillator) after dismissing the summary, so ν = `breatherTotal × 360` = 3 240 is a real figure.
- **Breather save reads (#41).** Each part defaults to none when missing. A `breather` mode without a readable running breather loads as upgrade, and a running breather outside breather mode is dropped. A v15 summary's retired breather allowance banks nothing. An unreadable result ν drops the result: the ν was already paid into `game.nous`.
- **Refusal copy (#41).** `takeBreather` refuses with `A breather is taken between sessions.`, `A breather is already running.`, `No breather is banked.` or `Read the session summary first.` No surface shows them: the button only appears when taking is allowed.
- **Re-attune refusal order (#43).** Upgrade mode, then the habit, then awaiting-class, then the class's openness, then sameness: a closed class is named before "already". Re-attuning recomputes no rates, since no credit moves.
- **Intention line figures (#43).** Progress minutes truncate and hold at the target once met, so an over-target week reads `40 / 40 min this week`, engraved. A migrated `once` Intention reads with no period (`Habit C · 45 / 45 min`); the form offers only today and this week, plus `once` when editing one that already is. Carried-over migration rows keep the old `Keep` choice.
- **Strip scale (#43).** Each strip's bars scale to its own busiest day; an empty day is a hairline. No figures, no colours, no tooltips: the habit line carries the hours.
- **Almanac surfaces (#43).** Habits awaiting a class and archived habits aren't listed (the class screen asks first; archived habits keep their history). The Notes surface reuses the flow screen's `Notes` panel, flat and without its own Close. History drops the old `Earned`, `Breather` and `Unlocked` rows (no data on main; `Unlocked` is banned) and renames `Goals advanced` to `Intentions advanced`. The legacy line heads the history list.
- **Encyclopedia reveal predicates (#44).** Resonance: some oscillator rate has an instance. Charge: some oscillator's `chargeReceived` > 0. Patterns: `grantsOf(...).arrived`. Breather: a banked, running or result breather, so a save holding only a running one still reveals it. Pressure and Prestige stay `false` until chunks 05 and 06. Reveals are appended in authored order within one commit, and the list draws in authored order.
- **Entry copy (#44).** These are readout lines built from each type's data in `modules.ts` and the chunk-04 rules. Walls name HP, regen and pressure ahead of chunk 05. Pressure's and Prestige's text is written now but stays unrevealed. `readEntry` also works during a session, but only upgrade mode has a door.
- **Test expectations touched (#44).** The v15 load tests now expect `classes` revealed, because the fixture has completed sessions. The rates-cache test's "no rates in the save" regex now matches keys only, because `"resonance"` can be a revealed entry id.
- **The pace runner's wall clock (#45).** `PaceTurn` gains `now`, and every `advance` through the turn moves it by its seconds (flow, the upgrade visit and the breather alike), so `takeBreather` gets a real `now`. The player takes the breather after its upgrade-mode visit, then rests before the next session. Breathers are counted as `takeBreather` actions the engine accepted.
- **The pace tests' opening board (#45).** The hand-worked opening figures (`Era ν: 32 562`) take no breather, so they stay flow ν alone; the breather step has its own tests.

### Flagged readings

Decided where the spec is silent or self-contradictory, by philosophy.md (#37's Further Notes):

- **The Producer ladder.** Agreed with the maintainer: the non-milestone levels alternate +1 Modulator and +1 cable, starting with a Modulator, and skip the milestone. Lv 1 +1 Modulator, Lv 2 +1 cable, Lv 3 Pulsewell, Lv 4 +1 Modulator, Lv 5 +1 cable, then alternating. This matches "Patch +1 at Lv 2 and 5"; mechanics-sketch.md's "odd / even levels" line is corrected to it.
- **Levels start at Lv 0**, following Roadie's "Lv 0 Blade". The flow screen sketch's `Lv 2 · 1.1h / 1.5h` reads as Lv 1 under these thresholds, and the class line shows the current level.
- **"No other controls"** on the flow screen means besides `Pause`, `End` and the ported focus apps (the clock and Notes), which the spec keeps.
- **The honesty report shows only at End**, never on return mid-session, so flow never prompts.
- **An early-ended breather** pays nothing and returns to the bank (ADR-0073 allows early exit; the glossary says it pays only if completed).
- **The summary marks a crossed level** (` → Lv 2`).
- **Habit colours stay in the records but aren't drawn.** Hue means category only.
- **The `Place a third oscillator` Goal** is state-derived, so it comes back if a player drops below three placed oscillators with allowance for three.
- **The Pulsewell's patched output is 0.5 charge/s per target**: patched, all of it goes to its one target, as chunk 03's per-target outputs do; unpatched, 0.5 to each of its six neighbours.
- **One dot, not one per entry (#44).** The spec says "one quiet unseen-dot", so only the door carries it. List rows aren't marked, and the old `Title · Unseen` rows aren't ported. The dot clears once every revealed entry has been opened.
- **Tap away (#44).** The panel stands in place of the board, as the Almanac does, and a `pointerdown` anywhere outside it closes it. Opening the Encyclopedia closes the Almanac, and the other way round.

### Review fixes

- **The honesty report freezes the session clock.** Once End shows the report, each boundary takes a fresh reading and moves nothing, so time spent reading it credits no practice, class credit or breather length. The clock boundary moved out of `shell.ts` into `clock.ts` (`SessionClock`, with `catchUpSinceSave` and `markTargetIfPassed`, formerly `reconciled` and `marked`). The Begin, Almanac and Encyclopedia panels share one `panel` signal over a `Panel` union, so only one is ever open. `unplacedOf` (`placement.ts`, beside `placedCount`, which `levels.ts` can't import without a cycle) is the tray's and the Ready count's one unplaced-allowance reading, and `wholeMinutes` (`readouts.ts`) is the one truncating minutes formatter. `disclosureOf` dropped its unread `classLevels` flag.

### Pace runner

At the end of the chunk, `npm run pace` (250 credited hours):

```
Pace run: 300 sessions, 250.0h credited
Board: 3 oscillators, 1 modulator, 6.17 ν/s, 3.0 charge/s — Sine (0,0), Sine (1,0), Flywheel (0,1) facing NE, Triangle (1,-1), Patch (0,1) → (1,-1)
Era ν: 7.66e6
Classes: Engineer Lv 17, Producer Lv 17
Breathers taken: 300

Milestone                         Reached       Target
--------------------------------  ------------  -------------------------------------------
Engineer opens                    0.0h          at the start (0h)
Producer opens                    0.0h          at the start (0h)
...
Engineer level 5                  15.8h         8h on the class
Producer level 5                  16.7h         8h on the class
Roadie level 5                    not reached   8h on the class
Mixer level 5                     not reached   8h on the class
...

DRY 0.0h–15.8h: 15.8h with no new milestone
DRY 16.7h–250.0h: 233.3h with no new milestone
```

- **The first resonance.** The first session is Engineer's: 50 minutes pass 0.5 h, so Engineer Lv 1 grants the third oscillator at 0.8 credited hours, and the greedy player resonates in that same tending visit, laying a Triangle at (1,-1) beside both Sines.
- **Levels.** Sessions alternate Engineer and Producer, so each class gets half the credit: Lv 5 (8 h on the class) at 15.8 h (Engineer's 10th session, the run's 19th) and 16.7 h (Producer's), both about twice the progression map's 8 h, which counts hours on the class. Both end at Lv 17 (125 h each). The Pulsewell arrives at Producer Lv 3, 6.7 credited hours in.
- **The board is cell-bound.** The opening's four owned cells fill with the two Sines, the Flywheel and the Triangle at 0.8 h, so every later grant (more oscillators and modulators, the Pulsewell, Square, Saw, Release) stays unplaced until the board owns more cells. The player patches the Flywheel into the Triangle, since that raises ν/s more than its reach into the Sine did. The Flywheel caps at 3 charge/s, and the board holds 6.17 ν/s.
- **Breathers.** Every 50-minute session banks a 10-minute breather, and the player takes all 300, in full. They raise the era's ν from 5.47e6 (none taken) to 7.66e6, about 40%: the board runs ×2 for a fifth of the flow time.
- Still no wall falls and nothing spends nous, so outside the two Lv 5 probes the run stays dry; chunk 05 is the next milestone.

## Chunk 05: Walls and Arms

Issues #48–#55 (parent #47), on `integration/spec-05-walls`.

### Built

- **The authored map (#48).** `map.ts` is one table of the 87 walls, keyed by cell, each `[kind, modifier, mark]`, plus the nine kinds' HP, regen and pressure as data. `wallAt` returns the kind's name, full HP and regen (`Num`), pressure, modifier and mark, or null on an opening cell. The placeholder wall and its nullable name and regen are gone, so `WallRate.regen` is never null. A Patch or re-aim into an `Only Arm damage` wall is refused with `Only Arm damage.` in `cables.ts`'s route rule, so the board's target outline, the saved-cable reader and `apply` all agree. On the board every wall inside the arc shows its initial, Flint the Roadie mark, the marked Schist a new Mixer mark, and a modified wall an engraved glyph. The wall Hex detail shows its static lines.
- **Wall HP and conquest in flow (#49).** `board.walls` lists `{ cell, hp }` for each wall below full HP. Trusted flow time runs through the wall step (`conquest.ts`): closed-form `hp(t) = min(full, hp₀ − (damage − regen) × t)`, split at the earliest instant a wall reaches 0. Each piece pays ν and credits practice at the rate that held through it; the fallen walls (ties together) join `board.open`, drop their entry, and the rates recompute once. Provisional, paused, upgrade and breather time move no wall. `Conquer Basalt` is shown from the start and done once either Basalt is open. The wall Hex detail's HP line reads the board's live HP. The save reads `board.walls` (default `[]`) and drops invalid entries.
- **The fought wall on the flow screen and in the summary (#50).** `foughtWall(board, rates)` (`fought.ts`) picks the wall being fought: among walls with net > 0 the soonest to fall (HP ÷ net), else the most damaged, else none, ties in authored order (`authoredIndex` in `map.ts`). The flow screen shows its HP row, `Shale ▕███████░░░▏ 412 / 600 HP`, in a row with `Ready · N`. The running session's `walls` tallies each fought wall's net HP lost and whether it fell. At close the summary copies it as `walls`, marking the wall still fought at the end, and the summary line appends ` · <Wall> conquered` per conquest, then ` · <Wall> −<n> HP`. Both lists default to `[]` in the save.
- **Pressure (#52).** `computeBoardRates` fills each oscillator's pressure leg: the sum over its bordering cells whose derived kind is `wall` (so a dark cell presses on nothing, and a cell a conquest opens stops pressing in the same recompute), each wall's kind pressure doubled for `Pressure ×2`, capped at 60%. Flow and breather rates share it; modulator output and wall damage don't read it. The oscillator Hex detail's legs line gains ` · −<p>% pressure`, the wall's pressure line ` on <n> modules`, and the Encyclopedia reveals **Pressure** on the first pressured oscillator. The Walls entry gains `Some walls carry a rule · Pressure ×2 · Only Arm damage`, built from the modifiers' names.
- **Away time and breathers fight walls (#51).** Provisional flow time holds its seconds in `accounting.wallSeconds`, beside the provisional ν. A `full` or `planned` answer runs them through the wall step, and `missed` drops them. A completed breather runs its whole length through the wall step at 2× damage, regen ×1, paying ν at each piece's `breatherTotal`. The breather result gains `walls`, and its line appends the summary's walls segment: `Breather complete · +31 400 ν · Shale −220 HP`. `mechanics-sketch.md`'s breather line now says walls take double damage and regen doesn't double.
- **Roadie opens, and the Blade (#53).** The wall step opens Roadie the moment a conquest leaves an open cell bordering the marked Flint (0,−2), so it can open mid-flow. Roadie's ladder brings the Blade and 1 Arm at Lv 0, +1 Arm at Lv 1, and +1 Arm a level from Lv 3. The Blade is an `arm` module with a facing, turned by the same `rotateModule` as the Flywheel. It takes charge from reach and Patches, and `rates.arms` gives each Arm the charge it receives, the cell it faces, whether that cell is a wall, and its damage (10 × charge). Blade damage joins Patch damage in `rates.walls`, so the wall step, the wall's `Taking` line and conquest read it unchanged. The Goal gains `Reach Flint`, `Conquer Flint` and `Conquer Schist`, all shown from the start. The Encyclopedia gains Arms, revealed when Roadie opens. The tray's `Arms <n>` group follows the cables entry once an Arm type has arrived.
- **The Guard Plate (#54).** Roadie Lv 2 brings the Guard Plate, an `arm` module with no facing. While it borders a wall inside the arc it is active, and every oscillator beside it takes 0 pressure. `rates.arms` gives it `active` and `shields`. A conquest that leaves it bordering no wall turns it inactive in the same recompute, and its neighbours take pressure again from the walls still bordering them. Its Hex detail reads `Guard Plate · Arm`, then `Cancels pressure on <n> modules` or `No wall in reach`.

- **The pace runner fights walls (#55).** The default tending step is now `followGoal`. While the Goal names a wall (`Conquer Shale`, `Conquer Basalt`, `Reach Flint`, `Conquer Flint`, `Conquer Schist`), the player rebuilds the board from empty in three passes. First it puts Blades on the cells bordering the wall, facing it. Then it adds modulators and Patches one at a time, each time the one that most shortens the fall. Last it runs the ν/s greedy on what's left, which may not slow the fall. It keeps the rebuild only if it brings the wall down sooner than the board it has. Otherwise, and whenever the Goal names no wall, it lays out for ν/s. The run opens a Roadie habit as soon as Roadie opens, so sessions rotate Engineer, Producer, Roadie. Every wall kind's first conquest is now a tracked milestone, and two new ones join them: `Marked Flint conquered` and `Marked Schist conquered`. Shale, Roadie and the marked Schist carry the spec's targets.

### Improvised

- **Rings 3–5 (#48).** Each ring is walked clockwise from its upper-left cell (`ringCells` order, index 0 at (−n,0)).
  - Ring 3 (18): the six corner cells (index 0, 3, 6…) are Obsidian, and the twelve edge cells are Gneiss.
  - Ring 4 (24): the corners (index 0, 4, 8…) are Corundum, the middle of each side (index 2, 6, 10…) is Quartz, and the rest are Granite.
  - Ring 5 (30): all Corundum.
  - So every ring is tougher than the one inside it (ring 3 tops out at Obsidian, 1e9; ring 4 starts at Granite, 1e11), and every kind sits inside both `mechanics-sketch.md`'s band and `progression-map.md`'s.
- **Modifiers outside Sketch (#48).** 11 more, so 13 of 87 walls (under 1 in 6, which allows 14):
  - Ring 3: `Pressure ×2` on Gneiss (1,−3) and (−2,3), and `Only Arm damage` on Obsidian (3,0).
  - Ring 4: `Only Arm damage` on Quartz (−2,−2) and (−2,4), and `Pressure ×2` on Granite (3,−4) and (3,1).
  - Ring 5 (all Corundum): `Pressure ×2` on (−2,−3) and (2,3), and `Only Arm damage` on (5,−4) and (−5,4).
  - They're spread around each ring. Gneiss (1,−3) borders the marked Flint, so once Flint falls, the next wall out presses twice as hard.
- **The two Basalts and ring 2 (#48).** Ring 1's three walls are Shale (−1,1) and two Basalts: (−1,0), which carries `Pressure ×2`, and (0,−1), the only ring-1 wall bordering the marked Flint. So Roadie opens only when (0,−1) falls. Ring 2 is the agreed layout: the marked Flint at (0,−2), the marked Schist at (−2,1), and the other ten cells alternating Flint and Schist clockwise from a Flint at (2,−2).
- **Arms placeable anywhere (#53, #54).** An Arm goes on any owned cell, like every module, and does nothing away from a wall. A Blade facing anything but a wall deals 0, and a Guard Plate bordering no wall is inactive. Both read `No wall in reach`, as the sketch's Arms rule has it.
- **Ring 2's plain Flints border opening cells (#48).** The agreed alternation puts plain Flints at (2,−2) and (2,0), next to the opening cells. Only the marked Flint at (0,−2) opens Roadie, so they don't open it early.
- **Doubled pressure in the Hex detail (#48).** The doubled Basalt reads `Pressure ×2` and then `Pressure 16%`: the line shows the pressure the wall actually exerts, not its kind's 8%.
- **The Hex detail before HP (#48).** The HP line reads `<full> / <full> HP`, through `fmt` (so Schist reads `1e6 / 1e6 HP`), until walls take damage over time later in the chunk. `Taking <d>/s` becomes the wall's one effect line, so the old `Taking … · regen …` line splits into the HP line and the effect line. A full-HP, unfought wall has no effect line.
- **The glyphs (#48).** The Mixer mark is a fader cap across its slot, since Mixer's craft is Effects on the console. `Pressure ×2` is two chevrons pressing inward, and `Only Arm damage` is a blade's wedge. Both glyphs sit at the slab's upper right, stroked in the marks' muted stone tone, never a hue.
- **`progression-map.md` (#48).** The Roadie row now says the marked Flint is in ring 2, to match the corrected sketch.
- **The conquest instant (#49).** A wall falls when its time-to-zero (HP ÷ net, as a double) is within a relative 1e-9 of the span's end, and walls whose instants are that close fall together. That keeps `600 ÷ 0.9` s exact despite Decimal rounding, and makes a tie one recompute.
- **Which walls the step moves (#49).** The walls with an HP entry and the walls in `rates.walls`, while their cell is still a wall. An unfought wall moves at −regen and is capped at full, where its entry is dropped. An entry the step doesn't touch, such as one beyond the arc, keeps its place.
- **Practice credit inside a split span (#49).** The trusted walk credits the session habit's class per piece, so a Producer session's conquest recompute reads the Flywheels' output at the conquest instant. The acceptance test of piecewise ν uses that: a second Flywheel's reach onto a Sine grows at the recompute. Until pressure (#52), a conquest in the opening layouts changes no other rate.
- **Prior tests that changed (#49).** Chunk 03's "advance applies nothing to a wall" now covers upgrade mode alone. The pace test that prints a patched wall's damage/s patches Basalt (net 0, so it stands) instead of Shale, which now falls inside the run's first session. The Goal test past Shale now expects `Conquer Basalt`.
- **Saved wall HP (#49).** An entry needs its HP as a save string (a bare number is dropped), a lifetime cell that is a wall inside the arc and not yet open, and a finite HP in (0, full). A second entry for the same wall is dropped. Wall HP isn't money, so an unreadable entry is dropped rather than raising the lost-money recovery.
- **The HP bar (#50).** It has 10 cells, as in the sketch, and it rounds up: a cell stays lit while any HP is left, so the bar empties only at the conquest. 412 / 600 then reads 7 cells, as sketched. The HP figure is `fmt`'s, truncated. To hold the row's size (ADR-0031), the name reserves 8ch (the longest kind names) and the figures reserve the width of `<full> / <full> HP`. The row carries `data-cell` so that two walls of one kind can be told apart. At phone width the class line and HP row drop to 12px, and `Ready · N` wraps under the HP row.
- **What the tally counts (#50).** A wall joins the session's tally in the first span that damages it. A wall that only regenerates is never listed. From then on, every span adds the wall's net HP change, healing included. A fallen wall's entry moves to the end of the list, so the conquered walls read in conquest order. The summary's `fought` flag is computed once at close, from the same rule, before the mode changes. It holds only for a standing wall, so the line reads the session's end even if the summary is read after the board changes.
- **A loss that truncates to 0 (#50).** If the fought wall's loss shows as `0` (under 1 HP), the line adds no ` · <Wall> −0 HP`.
- **Saved tallies (#50).** An entry needs an authored wall's cell, `lost` as a save string and a boolean `conquered`. A second entry for one wall is dropped. Lost HP is a readout, not money, so an unreadable entry is dropped without raising a recovery. The v15 migration's session and summary read `[]`. The breather result's `walls` stays out of scope, because the breather's wall step comes in a later ticket.
- **Pressure as a derivation (#52).** Pressure reads only the board's cell kinds, so #49's conquest needs no pressure code: adding the cell to `board.open` and recomputing once is enough. Its tests open the cell through the `ownCells` fixture, as a conquest would leave it, and recompute through the next placement; with #49 merged, `pressure.test.ts` also checks it through `advance`: Shale falls and the Sine at (0,1) goes from 39% to 34% at that instant.
- **`on <n> modules` (#52).** n counts the bordering oscillators whose pressure is above 0, read from the cached rates, so a modulator beside a wall isn't counted and an oscillator a Guard Plate shields won't be. One reads `on 1 module`, singular, where the spec's form would say `1 modules`.
- **Shown percents (#52).** Pressure reads as a whole percent through `fmtPercent` (`num.ts`), truncated like every figure with fmtRate's nudge, so 0.29 doesn't show as 28. A Release's legs line shows its pressure too, though its flow rate is 0, because its breather rate takes it.
- **The Pressure entry (#52)** gains a third line, `Several walls add up · 60% at most`, so the cap is readable where the concept is.
- **The opening is pressed everywhere (#52).** Every opening cell borders a wall: (0,0) 29% (Shale 5, the doubled Basalt 16, Basalt 8), (1,0) 34%, (0,1) 39% and (1,−1) 42%. So the first oscillator placed reveals Pressure, and the chunk 02–04 acceptance layout makes 2.9325 ν/s, not 4.5. The tests that fixed those figures (nous, summary, flow, end, breather, Hex detail, pace) now state them under pressure, with the per-cell percentages in comments. The pace player's Flywheel now faces N from (0,1) onto the Sine at (0,0), the less pressed of the two.
- **The pace runner after #52** (consulted, not asserted): 250 credited hours end on `3 oscillators, 1 modulator, 3.79 ν/s, 3.0 charge/s` and `Era ν: 4.7e6`, down from 6.17 ν/s and 7.66e6 at the end of chunk 04. The same after merging #49: the greedy player never patches a wall (it lowers ν/s), so no wall falls in the run until the Goal-following player lands.
- **The replay pays nothing (#51).** The held wall seconds replay with a segment that pays no ν and credits no practice: the held ν and the answer's credit settle as in chunk 04, so a conquest in the replay changes only the walls, the rates (once per instant) and the session's tally. Both non-missed answers replay all the held seconds, even when `planned` credits less practice than the pool, as both bank all the held ν.
- **Older saves' held seconds (#51).** A save without `wallSeconds` holds the pool's seconds, as the spec says. That includes a v15 migration's running session, so the v15 tests in `save.test.ts` and `save-recovery.test.ts` now read `wallSeconds` equal to `poolSeconds`.
- **The breather's tally and fought wall (#51).** The breather keeps its own tally, built by the same rule as the session's (#50), so the result's line reads like the summary's. The `fought` flag is read at completion from `foughtWall` over the rates with each wall's damage doubled, so the breather's own soonest-to-fall wall is the one named. The result's `walls` defaults to `[]` in the save.
- **Roadie's Lv 0 grants (#53).** A ladder gains an optional `start`: grants a class brings the moment it opens, ordered at threshold 0, so the Blade arrives right after the opening types. Lv 2 is the Guard Plate's level and grants nothing until #54 declares the type. The `ArmType` union holds only `blade` for now.
- **The Arm hue (#53).** `--hue-arm` takes the retired forge amber `#bc9239`, as the Modulator took the retired generator green. The Blade's glyph is a hilt and a tapering wedge. Its face carries the Flywheel's facing pointer but no jack, because only a modulator has a jack.
- **The Blade's Hex detail (#53).** The damage reads through `fmtRate`, as every rate on the board does, so 14/s reads `14.0/s to Basalt`. A Blade that faces a cell other than a wall reads `No wall in reach`. That covers a Blade that borders no wall, since it can only face a non-wall.
- **A Patch into an `Only Arm damage` wall (#53).** The route rule already refuses one (#48). The rates also count no Patch damage into such a wall, so no other path can damage it.
- **The Arms entry (#53).** `Roadie's craft · opened by reaching Flint`, `Arms work only beside a wall`, `Blade · 10 × charge received as damage`, `Turn a Blade to choose its wall`. #54 adds the Guard Plate's line.
- **Fixtures (#53).** `woundWall` sets a wall's HP entry, standing in for an earlier fight, so a test conquers Basalt in seconds. `openRoadie` owns Shale and Basalt (0,−1) and opens Roadie, as that conquest leaves the state. The UI tests and the Goal's walk use it.
- **What a Guard Plate shields (#54).** `shields` counts the oscillators beside an active Guard Plate that border a wall, since pressure touches ν only and such an oscillator is the only kind a wall would press on. An inactive one shields 0. The line says `1 module` in the singular, as the wall's pressure line does.
- **`ArmRate` becomes a union (#54).** `BladeRate` keeps #53's fields. `GuardPlateRate` carries `active` and `shields` and no charge, because charge delivered to it is wasted (`takesCharge` stays false for it). The Roadie tests read the Blade's rate through a narrowing helper.
- **The Guard Plate's glyph (#54).** A shield's outline, a flat top over a point, with a rib down its middle. Like the Blade's face, it has no jack, and with no facing it has no pointer either.
- **The Arms entry (#54).** It gains `Guard Plate · cancels pressure on its neighbours`, the catalogue's effect line.
- **Which wall the Goal means (#55).** For `Conquer Basalt`, either Basalt counts. For `Reach Flint`, any standing wall that borders the marked Flint counts. When two walls fall equally soon at equal ν/s, the player takes the one that also serves the next Goal: the Basalt at (0,−1), beside Flint. Without that tie-break, the run took the doubled Basalt (−1,0) first and Roadie opened a session later.
- **Building up to a fall (#55).** When no single feeder outpaces a wall's regen, the feeder pass takes the step that most raises the damage on the Goal's wall, so two Flywheels that only win together still go down. If the finished layout still loses to the regen, the player lays out for ν/s and waits for growth.
- **Arms in the ν/s pass (#55).** The greedy placement now puts an Arm down only where it raises ν/s, so a Guard Plate goes where it shields the most ν. A Blade the fight layout doesn't feed goes back to the tray. Modulators and oscillators are still placed even when they raise nothing.
- **When the player replans (#55).** Only when the Goal, the owned cells, the grants or the whole Producer hour change. A Flywheel's output grows 0.1 per Producer hour, so that last one catches a fight that becomes winnable.
- **Milestones read each minute (#55).** Flow now advances a minute at a time, and the probes are read after each minute, so a conquest is timed within a minute, not at the session's end. The two worked timings in `pace.test.ts` moved with it. Engineer Lv 5 now reads 15.5 h: it is reached 30 minutes into Engineer's 10th session, not at that session's end.
- **Prior pace tests (#55).** The class-level and resonance tests are about the ν/s greedy, so they now pin `placeAllowance: placeAllowanceGreedily`. The Goal player opens Roadie, which would change the rotation, and it patches the Flywheel into walls.

### Code-review fixes

- **HP figures round up.** `fmtHp` (`num.ts`) is the one HP figure: rounded up to a whole HP, so it agrees with the HP bar and reads 0 only at the conquest (a wall at 0.4 HP reads `1 / 600 HP`). The Hex detail and the flow screen's HP row both read through it. A test that read 412.7 HP as `412` now reads `413`.
- **The HP row holds its size at every wall size (ADR-0031).** It reserves `widestHp(full)` (`num.ts`): the widest of the grouped digits up to `999 999` and `9.99e<n>` at the full HP's exponent, so a Gneiss reserves `999 999 / 3e7 HP` and a Corundum `9.99e15 / 1e16 HP`. In the browser the row kept its width, 319 px on desktop and 274 px at 360 px, for `3e7`, `2.99e7` and `478 582` against `3e7`.
- **`WallRate` carries its full HP, its pressure and how many oscillators it presses**, as the spec asks. `rates.ts` builds every `WallRate` in one place, and `wallRateAt` reads any wall from the cached rates (a wall taking no damage reads as one at 0 damage), so the Hex detail no longer derives pressed modules or pressure itself. `wallHp` (`board.ts`) is the one reader of a wall's current HP, used by the fought wall, the Hex detail and the pace runner. `rates.walls` still lists only walls taking damage.
- **`wallOf` (`map.ts`) throws** for a cell already known to be a wall. It replaces every `wallAt(...)!` and the summary's silent empty-name fallback. `wallAt` stays for cells that may not be walls.
- **Arms branch on their role.** `ArmRate` is `StrikeRate | GuardRate`, discriminated by `role`, and `armRole` (`modules.ts`) reads it from the type's capabilities. The rates, the Hex detail and the pace runner branch on the role, so a third Arm with an existing role touches only `MODULES`.
- **The Guard Plate's nameplate fits its hex.** A two-word module name breaks onto two lines under a raised glyph.
- **Acceptance tests added.** These cover the spec's Shale Hex detail at 412 / 600 HP, no upgrade-mode `apply` changing a damaged `board.walls`, and two save checks. In the first, a genuine chunk-04 v16 save (`v16-chunk04.json`, written at `be8557e`) loads with every wall full. In the second, the v15 fixture loads as chunk 04 read it (`v15-migration.chunk04-load.json`), apart from what chunk 05 adds, each named: the empty wall fields, and the Pressure entry the chunk-04 save's pressed Sine now reveals.

### Pace runner

At the end of the chunk, `npm run pace` (250 credited hours):

```
Pace run: 300 sessions, 250.0h credited
Board: 4 oscillators, 4 modulators, 43.76 ν/s, 9.0 charge/s — Saw (0,0), Saw (0,-2), Saw (0,-1), Saw (0,1), Flywheel (1,0) facing NW, Flywheel (-1,1) facing SE, Guard Plate (1,-1), Flywheel (-2,1) facing SE, Patch (-1,1) → (0,-1), Patch (-2,1) → (0,-2)
Era ν: 5.19e7
Classes: Engineer Lv 14, Producer Lv 14, Roadie Lv 14
Breathers taken: 300

Milestone                         Reached       Target
--------------------------------  ------------  --------------------------------------------------
Roadie opens                      3.7h          first contact with Flint, by about 3h (spec 05)
Mixer opens                       not reached   conquering the marked Schist (Demo, 15–60h)
First Shale conquered             0.2h          the first session or two, under about 1h (spec 05)
First Basalt conquered            3.7h          Sketch, 0–15h (ring 1)
First Flint conquered             5.0h          Sketch, 0–15h (rings 1–2)
First Schist conquered            10.0h         Demo, 15–60h (rings 1–2)
First Gneiss conquered            not reached   Demo, 15–60h (rings 2–3)
...
Marked Flint conquered            5.0h          after Roadie opens (Sketch, 0–15h)
Marked Schist conquered           10.0h         about 8–12h (spec 05)
Engineer level 5                  20.5h         8h on the class
Producer level 5                  23.8h         8h on the class
Roadie level 5                    27.2h         8h on the class
...

DRY 0.2h–3.7h: 3.5h with no new milestone
DRY 5.0h–10.0h: 5.0h with no new milestone
DRY 10.0h–20.5h: 10.5h with no new milestone
DRY 20.5h–23.8h: 3.3h with no new milestone
DRY 23.8h–27.2h: 3.3h with no new milestone
DRY 27.2h–250.0h: 222.8h with no new milestone
```

- **Shale (target: the first session or two, under about 1 h).** It falls 12 minutes into the first session, at 0.2 h. Before that session, the opening Flywheel is patched into Shale, and 600 HP at a net 0.9/s falls in 667 s, as the spec's arithmetic says.
- **Roadie (target: by about 3 h). Not tuned.** It opens at 3.7 h, the instant Basalt (0,−1) falls, which is inside the spec's own arithmetic of "near 3–4 h on an alternating schedule". Until Producer Lv 2, one patched Flywheel at about 1.08 charge/s barely beats Basalt's regen of 1. Lv 2 arrives with the fourth session (3.3 h), and the second Patch makes it 2.3/s, as the arithmetic has it. Reaching 3.0 h would take Basalt down with one cable, or a second cable at the start. Neither was needed to land in the spec's window, so the numbers stay.
- **Flint (no spec target).** It falls at 5.0 h, 77 minutes of flow after Roadie opens. A Blade on (0,−1) faces it, and both Flywheels feed the Blade: one by Patch, one by reach. That is 23.3 damage/s against regen 10. The spec's arithmetic had about 100 minutes.
- **The marked Schist (target: about 8–12 h). Tuned.** With Schist at 1e6 HP and regen 100 it never fell. From 5 h to 12 h the board has two modulators: Producer Lv 4 (the third) comes at 5 h on Producer, about 14 h credited. A Flywheel makes 1.2–1.4 charge/s, so the most a Blade on (−1,1) can deal is about 25 damage/s. The spec's "several Blades fed by capped Flywheels" needs 20 Producer hours for the cap, and even three capped Flywheels into Blades deal 90/s, under regen 100. The pacing law prefers an unlock to a flatter curve, but none of chunk 05's parts is charge, and charge is what limits damage. The next lever by design is the Console's Blade fader, which is chunk 06's. So Schist moves from 1e6 HP and regen 100/s to 3e5 HP and regen 15/s, in `mechanics-sketch.md` and in `map.ts`. The runner then has the marked Schist fall at 10.0 h, the middle of the window. Flint, at 6e4 and regen 10, stays the step before it, and Gneiss (3e7, 2e3) is past the Sketch radius. The tests that read Schist's figures moved with it (`walls.test.ts`, `hexReadout.test.ts`). #48's note that Schist reads `1e6 / 1e6 HP` is now out of date: it reads `300 000 / 300 000 HP · regen 15.0/s`.
- **After the marked Schist.** Its conquest does not open Mixer yet, since that is Demo's. The Goal's next entry, `Prestige`, is not shown until chunk 06, so the Goal names nothing and the player lays out for ν/s from 10 h on. The board owns 8 cells by then, against chunk 04's 4. The queued grants find room, and the board ends at 43.76 ν/s with four Saws (chunk 04: 6.17). The era's ν is 5.19e7 (#52's run: 4.7e6). The dry stretch from 27 h on is the run waiting for prestige, the next milestone it can read.
- **Levels.** Roadie joins the rotation at 3.7 h, so each class gets about a third of the credit from then on. Lv 5 (8 h on the class) arrives at 20.5 h for Engineer, 23.8 h for Producer and 27.2 h for Roadie.


## Chunk 06: Console and prestige

Issues #58–#64 (parent #57), on `integration/spec-06-console`.

### Built

- **The console and channel faders (#58, #59).** All the console's rules live in `console.ts`: `costOf`, `affordable`, `maxAffordable`, `buyFader`, and the multipliers the rates read. Every catalogue type has a channel base in `modules.ts`. The strip appears the first time any fader is affordable and stays (a saved, monotonic flag). A channel level multiplies the type's ν, charge, Blade damage, Guard Plate shielding or Release breather ν. The Hex detail's `Faders ×…` line shows the product.
- **Bus faders (#60).** One per category the player has. Each level multiplies the whole category, on top of the type's channel; the Arms bus multiplies Blade damage, not Guard Plate shielding (see Review fixes). The bus row shows from the first affordable bus.
- **Era ν and the Prestige Goal (#61).** Every ν credit goes through `earn`, which adds to both the balance and `eraNous`. `Prestige` is the Goal from 1e6 era ν, and `prestigeGainOf` = `floor(sqrt(era ν / 1e6))`.
- **Prestige (#62).** `apply({ type: "prestige" })` works in upgrade mode at 1e6 era ν. It banks the Arete, counts the prestige, and zeroes ν, era ν and the channel and bus levels. The board and everything else stay. The confirmation lists what resets and what's kept.
- **The master section (#63).** Shown from the first prestige: Channel Taper, Bus Taper and Drive, each bought with Arete at `level + 1`. Their levels survive prestige.
- **The pace runner plays the chunk (#64).** The `buyCheapestFader` hook now buys the cheapest affordable ν fader, channel or bus, one level at a time through `apply`, until none is affordable. Ties keep the console's order. A new last tending seam, `prestigeWhenWorthwhile`, comes after the breather, so the breather pays into the era it ends. At each visit it reads the Arete the era would bank per credited hour of the era. It prestiges at the first visit where that figure has not risen since the last one. Then it spends all its Arete on the master faders, cheapest first, ties in console order. `PaceTurn` gains `eraStartHours`. The `first-prestige` milestone now has a probe (prestiges ≥ 1), and `Second era ends` and `Third era ends` join it (≥ 2, ≥ 3). The report lists each ended era (length, Arete, the hour it ended) and the current era's hours so far.

### Improvised

- **"Stops rising" is read, not forecast (#64).** The player compares this visit's Arete per era hour with the last visit's. An era worth no Arete reads as 0, so the first Arete always counts as a rise. A lookahead version came first: it estimated the hours to the next Arete from the board's flow ν/s. It ended the first era at 2.5 h, because flow ν/s leaves out breathers and the faders still to buy. Then, once faders compounded, it never ended another era. The read version is the ticket's rule as written. The last reading is kept per turn in a `WeakMap`, so every run reads its own.
- **Master spending order (#64).** At level 0 all three master faders cost 1, so the console's order decides ties: the first three Arete buy Channel Taper, Bus Taper, then Drive.
- **Prior pace tests pin the new hooks (#64).** The opening-layout, fight-layout and class-level tests pin `buyCheapestFader: () => {}`, because faders change the figures they read. The breather-ν comparison pins `prestigeWhenWorthwhile: () => {}`, because a prestige mid-run would zero the ν it compares. The prestige tests set era ν as `arete² × PRESTIGE_AT`, so they hold if the divisor is tuned.

### Pace runner

`npm run pace` (250 credited hours) was run at the start of #64 with the authored numbers and the new hooks. It never finished: a 40-hour run was stopped after 12 minutes. Era ν went past 1e1190 by 18 h. The numbers below are from after the tuning.

#### Why the authored console diverged

The ticket's tuning order is master numbers, then the Arete divisor, then fader bases. None of the three reaches the cause, which sits in the steps. Spending S ν on faders whose cost grows by g per level buys about log_g S levels. A ×s step therefore multiplies output by about S^(ln s / ln g). With channel ×1.25 and bus ×1.1 at g = 1.6, an oscillator's own path is S^0.68, so era ν grows like t^3 on a fixed board. The board doesn't stay fixed: classes level, Saws arrive and walls fall. The runner measured local exponents of 5–8.

- **Arete per hour never falls.** Arete is `sqrt(era ν)`, so Arete per hour falls only once era ν grows slower than t². At t^3 or faster, it keeps rising, and no era after the first ever ends.
- **Shielded oscillators diverge.** A shielded oscillator's ν also takes the Guard Plate's channel and the Arms bus, which adds another 0.68 to the exponent. Past 1 the economy blows up in finite time. Era 2 went from 3.9e4 to 1e1190 ν in 14 hours.
- **Tapers make it worse.** They lower g toward 1.30, which raises every exponent.

Raising bases only delays the onset, and the divisor only moves where the first Arete lands. Neither changes the exponent.

#### Tuning

All three changes are recorded in `mechanics-sketch.md`:

- **Channel step ×1.25 → ×1.1, bus step ×1.05 (was ×1.1)** (`console.ts`). An oscillator's own path is now S^0.31, with the shielded path at S^0.61. An era's ν settles below t² once its faders are rebought, so Arete per hour peaks soon after the first Arete and the era ends there. The divisor (1e6), the bases, the 1.6 growth and the master numbers are unchanged. Sweeps of Drive at ×1.1–×1.5 and of the taper at −0.02 a level barely moved the first eras, so they stay.
- **Schist 3e5 → 3e6 HP** (`map.ts`). Faders on the Flywheel, the Blade and the Arms bus multiply Blade damage. With the new steps, the marked Schist fell at 3.6 h at 3e5 (3.3 h at the old steps). At 3e6 it falls at 6.3 h.

The tests that read these figures moved with them: `console.test.ts`, `console-bus.test.ts`, `console-channels.test.ts`, `save-console.test.ts` and `hexReadout.test.ts`. Schist's Hex detail now reads `3e6 / 3e6 HP · regen 15.0/s`, not chunk 05's `300 000 / 300 000`.

The sweep (40–60 h runs) tried: Guard Plate shielding taken as the larger of the oscillator's own faders and the Plate's rather than their product; the divisor at 7e5–3e6; Flywheel and Blade channel bases ×8–×4 000; the bus base at 2e4; and Schist at 2e6–3e7. Two findings shaped the choice:

- **Schist and the first prestige are tied.** The first prestige lands about 3–4 h after the marked Schist falls, because the conquest is what opens room for the board that reaches 1e6. A Schist inside 8–12 h put the first prestige at 11–19 h.
- **The first era runs 2–3 times as long as later ones.** Later eras start with the board already built. A divisor that put the first prestige in 8–10 h made later eras of 3.3–5 h. One that made later eras 4–8 h put the first at 12 h or later.

The chosen numbers keep the first prestige and the next two eras on target and leave the Schist window short by 1.7 h. The never-a-product Plate changed nothing inside 60 h (eras end before shielding compounds), so the Plate stays a product. The latent divergence is noted below.

#### The run

After the chunk 07 review (arrivals retuned, see below; the full run takes about 3 min 15 s):

```
Pace run: 300 sessions, 250.0h credited
Board: 4 oscillators, 6 modulators, 6.63e24 ν/s, 1.48e17 charge/s — Sine (0,0), Sine (0,-3), Saw (0,-1), Saw (0,1), Flywheel (-2,1) facing SE, Reverb (-1,1), Filter (1,0) facing S, Reverb (0,-2), Filter (1,-1) facing N, Filter (-1,-2) facing S, Mult (-2,1) → (0,-1) · (0,1)
Era ν: 2.5e29
Classes: Engineer Lv 12, Producer Lv 12, Roadie Lv 12, Mixer Lv 12
Breathers taken: 300
Era 1: 10.0h, 1 Arete, ended at 10.0h
Era 2: 10.0h, 1 Arete, ended at 20.0h
Era 3: 5.0h, 1 Arete, ended at 25.0h
Era 4: 3.3h, 1 Arete, ended at 28.3h
Era 5: 3.3h, 1 Arete, ended at 31.7h
Era 6: 3.3h, 1 Arete, ended at 35.0h
Era 7: 3.3h, 1 Arete, ended at 38.3h
Era 8: 3.3h, 1 Arete, ended at 41.7h
Era 9: 2.5h, 1 Arete, ended at 44.2h
Era 10: 3.3h, 4 Arete, ended at 47.5h
Era 11: 2.5h, 3 Arete, ended at 50.0h
Era 12: 3.3h, 3 Arete, ended at 53.3h
Era 13: 196.7h so far

Milestone                         Reached       Target
--------------------------------  ------------  --------------------------------------------------
Engineer opens                    0.0h          at the start (0h)
Producer opens                    0.0h          at the start (0h)
Roadie opens                      2.0h          first contact with Flint, by about 3h (spec 05)
Mixer opens                       6.3h          the marked Schist, 6–12h
First Shale conquered             0.2h          the first session or two, under about 1h (spec 05)
First Basalt conquered            2.0h          Sketch, 0–15h (ring 1)
First Flint conquered             2.5h          Sketch, 0–15h (rings 1–2)
First Schist conquered            6.3h          Demo, 15–60h (rings 1–2)
First Gneiss conquered            19.4h         Demo, 15–60h (rings 2–3)
First Obsidian conquered          52.6h         Demo, by 60h (rings 2–3)
First Granite conquered           not reached   Record, 60–140h (rings 3–4)
First Quartz conquered            not reached   Record, 60–140h (rings 3–4)
First Corundum conquered          not reached   Record, by 140h (rings 4–5)
Marked Flint conquered            2.5h          after Roadie opens (Sketch, 0–15h)
Marked Schist conquered           6.3h          about 8–12h (spec 05)
Engineer level 5                  23.8h         8h on the class
Producer level 5                  28.0h         8h on the class
Roadie level 5                    35.5h         8h on the class
Mixer level 5                     39.7h         8h on the class
Reverb arrives                    6.3h          Mixer opens (Lv 0)
Delay arrives                     13.2h         Mixer Lv 2 (1.5h on the class)
Striker arrives                   15.5h         Roadie Lv 3 (3h on the class)
Filter arrives                    26.7h         Mixer Lv 4 (5h on the class)
Pulse arrives                     22.5h         Roadie Lv 4 (5h on the class)
Mult arrives                      44.5h         Producer Lv 6 (12h on the class)
Maul arrives                      52.0h         Roadie Lv 6 (12h on the class)
Inverter arrives                  28.0h         Producer Lv 5 (8h on the class)
Formant arrives                   23.8h         Engineer Lv 5 (8h on the class)
Noise arrives                     40.3h         Engineer Lv 6 (12h on the class)
First prestige (Sketch gate)      10.0h         8–10h, Demo by 15h
Demo begins                       10.0h         the first prestige, by 15h
Second era ends                   20.0h         4–8h after the first (spec 06)
Third era ends                    25.0h         4–8h after the second (spec 06)
Obsidian conquered (Demo gate)    52.6h         55–60h
Corundum conquered (Record gate)  not reached*  140h
Master finished (Encore opens)    not reached*  250h

* the engine has no such fact yet

DRY 2.5h–6.3h: 3.8h with no new milestone
DRY 6.3h–10.0h: 3.7h with no new milestone
DRY 10.0h–13.2h: 3.2h with no new milestone
DRY 13.2h–15.5h: 2.3h with no new milestone
DRY 15.5h–19.4h: 3.9h with no new milestone
DRY 20.0h–22.5h: 2.5h with no new milestone
DRY 28.0h–35.5h: 7.5h with no new milestone
DRY 35.5h–39.7h: 4.2h with no new milestone
DRY 40.3h–44.5h: 4.2h with no new milestone
DRY 44.5h–52.0h: 7.5h with no new milestone
DRY 52.6h–250.0h: 197.4h with no new milestone

Demo kit on the board (first placed · credited hours on the board):
  Reverb   6.7h · 230.8h
  Delay    never placed
  Striker  never placed
  Filter   28.3h · 220.0h
  Pulse    never placed
  Mult     45.0h · 204.2h
  Maul     52.5h · 0.8h
  Inverter never placed
  Formant  never placed
  Noise    42.5h · 10.0h
```

#### Targets

- **First worthwhile prestige (target: about 8–10 h). Met: 9.2 h.** The era reaches 1e6 during the 10th session. At the next visit, 1 Arete over more hours reads as a fall, and the player prestiges.
- **Later Sketch eras (target: 4–8 h). Met for the Sketch arc.** Eras 2 and 3 run 4.2 h each and end at 13.3 h and 17.5 h. **Not met past it.** Eras 4–17 run 2.5–3.3 h, as Drive, the tapers and class levels speed each rebuild. The progression map's "4–8 h in Demo" belongs to the Demo arc, whose gates aren't built yet. Each era ends one visit after its first Arete, so through 57 h every era banks exactly 1 Arete.
- **Long eras after 60 h.** Eras 18–23 bank 2–80 Arete and run 3.3–17.5 h. Era 24 has not ended after 138 h. By then the master section has several Taper levels, and the class levels have brought Saws. The era's growth is back above t², so Arete per hour keeps creeping up. Era ν reaches 1e15, but the run stays bounded and finishes 250 h in about 70 s. This is past this chunk's horizon, but a later chunk tuning Demo should expect it. The Guard Plate's stacking on an oscillator's own faders is the other latent divergence: it is bounded only because eras end before it compounds.
- **The marked Schist (target: about 8–12 h). Re-checked with faders: not met, 6.3 h.** Faders took it from 10.0 h (chunk 05) to 3.3 h. The step change and the 3e6 HP bring it back to 6.3 h. Any later Schist pushed the first prestige past 10 h (see Tuning above). A better fix could split what drives the two: for example, ν after Schist that doesn't depend on the conquest's extra cells, or a Blade fader with its own growth. That is a design choice, so it's left open here.
- **Roadie (target: by about 3 h). Met: 2.0 h.** The Flywheel's channel fader helps the first Basalt fall sooner (chunk 05: 3.7 h).
- **Dry stretches.** The era ends fill the Sketch arc every 4.2 h, but each gap is still over 2 h, and so is 2.5–6.3 h before the marked Schist. No unlock this chunk adds would fill them: walls and classes are the only other milestones. The tail from 27.2 h is the Demo and Record gates, which the engine doesn't track yet.

### Review fixes

- **Guard Plate shielding is the Plate's channel alone.** The Arms bus multiplies every Blade's damage, as the spec says, but no longer the Plate's shielding (`rates.ts`). A shielded oscillator's path is now S^0.51, not S^0.61, so the latent divergence noted above is weaker. `npm run pace` was re-run afterwards: every headline number is unchanged (first prestige 9.2 h, eras 2–3 at 4.2 h, marked Schist 6.3 h, era 24 open at 138.3 h, era ν 1.03e15). So the Arms bus on shielding never moved the runner. No number was retuned.
- **Smaller fixes.** The console is drawn read-only beneath the breather's calm screen. The prestige confirmation shows its `Prestige` title and the spec's `Resets   ν · fader levels` / `Keeps   …` columns. The Hex detail's faders figure joins the legs line as `×N faders`. Fader levels are written in the ν number format, and every readout reserves room for an uncapped level and an uncapped Drive's Arete cost. The Arete lane reserves the ν lane's figure width.

## Chunk 07: Demo

Issues #67–#77 (parent #66), on `integration/spec-07-demo`.

### Built

- **Demo begins at the first prestige (#67).** `prestige` (`era.ts`) moves `board.arc` from `sketch` to `demo`; a later prestige leaves it. Ring 3 lights through the existing radius table, and the prestige's one recompute picks up ring 3's pressure on ring 2. The Goal gains its Demo list (`goal.ts`): `Prestige`, `Conquer Gneiss`, `Conquer Obsidian`. On load (`save.ts`, `readBoard`), a Sketch arc with `prestiges ≥ 1` reads Demo, and so does the opening board such a save falls back to. The pace runner gains the `Demo begins` probe (`arc:demo`, target: the first prestige, by 15 h). Chunk 06's prestige tests now name the arc as the one board field a first prestige changes.
- **Mixer opens, and the Reverb (#68).** The conquest that makes the marked Schist an open cell opens Mixer (`openMixer` in `conquest.ts`), and the save reader opens it the same way, so a chunk-06 save with the Schist conquered loads with Mixer open. `ModuleCategory` gains `effect`. An Effect is a catalogue row with an `effect` capability keyed by role (`modules.ts`); the rates, the Hex detail and the board branch on the role, never the type. `BoardRates.effects` holds one `EffectRate` per placed Effect, a union discriminated by role. The Reverb is the `field` role: its 6 neighbours holding an oscillator, a modulator or a striking Arm are lifted by `1 + 0.2 × channel × bus`, the strongest field winning. Fields are computed first in the pass, and the lift multiplies modulator output (before deliveries), strike damage and oscillator ν (the new `reverb` leg). The tray gains an `Effects <n>` group, the console a Reverb channel (5e3) and an Effects bus (between Modulators and Arms), and the Encyclopedia an `effects` entry and `Mixer · Effects`. A selected Reverb draws a dashed field outline. Its Hex detail reads `Reverb · ×1.2 · 2 in field`.
- **Cross-category oscillators: Formant and Noise (#75).** `Pattern` (`modules.ts`) grows two data fields the matcher (`resonance.ts`) reads, never the type: `partner` may be one rule per path, and `cabled` requires a cable leg (`legsOf`, so a Patch or either Mult leg) ending on the oscillator. Formant (alongside Engineer Lv 7, base 3, R 2.5, channel 4e4) has one Effect-category path plus `cabled`; Noise (alongside Lv 8, base 4, R 3, channel 3e5) has two touching paths, an Arm rule and a modulator rule. Sine, Triangle, Square and Saw keep their single rule and match as before. Each gets a glyph, Hex detail words (`beside` / `between`, with what it needs) and an Encyclopedia entry revealed on arrival. Resonance outlines needed no change.
- **The Delay (#69).** Mixer Lv 2 now grants the Delay (the `null` placeholder swapped for a type grant; no allowance moves). It's the `echo` role (`{ role: "echo", steps: 2 }`), faced, channel base 2e4. `EffectRate` gains `EchoRate` (`source`, `from`, `landing`, `holds`, `copy`). `effectRates` lays down each Delay's geometry in placement order; `echoCopies` fills the copy once the modulator pass is done, adds it to `received` (charge) or to the wall damage map (1:1, never an `Only Arm damage` wall), and runs before the Arms, so a Blade on the landing cell strikes with it. Copies are read only from `rates.modulators`, so a Delay behind a Delay has no source. The board draws each copying Delay's line (`Echoes.tsx`, `data-echo`); the Hex detail reads `Delay · 1.0 charge/s → Triangle`, idle `Delay · Effect · facing NE` / `No modulator behind`; the Effects entry gains `Delay · copies the modulator behind it 2 cells ahead` once it arrives. GLOSSARY gains **Copy**.
- **The Inverter (#72).** `inverter` joins `CableType` as a one-leg cable (it shares the Patch's `Cable` branch) and arrives alongside Producer Lv 7's cable (17 h), so no grant moves (Lv 5's since the chunk 07 review). Its `CABLE_KINDS` row carries `damage: 5` and `charges: false`; the modulator loop in `rates.ts` multiplies a wall leg's damage by the row's `damage` and skips charge for a non-charging type, with no `type ===` check. `shapeRefusal` now takes the board and refuses an Inverter whose target isn't a wall (`An Inverter ends on a wall.`), so a patch, a re-aim and a saved cable all go through it; the `Only Arm damage` route rule refuses it like any cable. The Encyclopedia's Cables entry gains `Inverter · 5 × output as damage to one wall, in place of its reach` on arrival. On the board its cord carries `data-cable` and a jack glyph (`data-jack-glyph="inverter"`, a triangle and bubble in the cord's hue, along the cord's first tangent); the Hex detail reads `<output> charge/s · Inverter → <wall> · <5 × output>/s`. The pace runner proposes Inverters on its own (`oneLegCables`); its Inverter heuristics and arrival probe are #77's.
- **Console auto-buy (#76).** `ConsoleState.autoBuy` (default off; the save reads it only when `true`). `setAutoBuy` (`console.ts`) is refused while the arc is Sketch and accepted in any mode after. The shared run is `autoBuy(state)`: it buys `cheapestAffordableFader` (channels then buses, ties in console order, never master) through `buyFader` until none is affordable, upgrade mode only, and returns the levels bought. `apply` runs it on `endSession` and `prestige` before their one recompute, and on `endBreatherEarly`, `dismissBreatherResult` and `setAutoBuy` (on) with a recompute only when it bought. The Auto toggle heads the channel row (`Console.tsx`, `data-auto`, `aria-pressed`): a clear outline when available, the tray's firm inset when on; it is read-only on the flow and breather screens, which pass no handler. The pace runner's fader step turns Auto on from Demo on (the run then happens inside `apply`); before Demo it clicks `cheapestAffordableFader` in the same order, so the timings are unchanged. GLOSSARY gains **Auto**; the Prestige entry gains `Console · Auto, …`.
- **The Striker and the Pulse (#73).** Two striking Arms arrive alongside Roadie Lv 3 and Lv 4 (`levels.ts`, `alongside`). The Blade's `damagePerCharge` became a `strike` capability on the catalogue row (`modules.ts`, `Strike`: `perCharge`, `walls: "faced" | "bordering"`, `feed?: "adjacent"`). `StrikeRate` swaps `faces`/`facesWall` for `struck: WallStrike[]` (each wall and its damage) and `facing: Facing | null`; `damage` is the sum. The Striker adds every bordering modulator's rate `output` to what it receives; the Pulse hits each bordering wall for the full damage. Hex detail effect lines read `<Arm> · <damage>/s → <wall>` or `→ N walls`, the Blade's included. Glyphs: a hammer (Striker) and a two-way burst (Pulse). The Encyclopedia's Arms entry gains a line for each as it arrives. Channel bases improvised: 8e3, 2e4. Tests: `src/engine/striker-pulse.test.ts`, plus blocks in `hexReadout.test.ts` and `arms.test.ts`.
- **The Maul (#74).** A faced striking Arm (`perCharge: 25`, `walls: "faced"`) arrives alongside Roadie Lv 6 (12 h), so no grant moves. `Strike` gains `halvesRegen?: true`; the Arms loop in `rates.ts` collects the walls a Maul deals damage to into a set, and `wallRateOf` reads `regen ÷ 2` for those, once per wall however many Mauls strike it. `net` reads the halved regen, so `advance`'s conquest timing and the breather's scaled walls follow with no change there. `StrikeRate` gains `halves` (true only while it deals damage), which the Hex detail turns into the effect line's ` · regen ÷2` suffix; the wall's own readout already reads `rate.regen`. Glyph: a short shaft with a broad head crossed through, told from the Striker's plain square head. The Encyclopedia's Arms entry gains `Maul · 25 × charge received to the wall it faces · halves its regen` on arrival. Channel base improvised: 6e4. Tests: `src/engine/maul.test.ts`, plus blocks in `hexReadout.test.ts` and `arms.test.ts`.
- **The Filter (#70).** Mixer Lv 4 brings it (its ladder placeholder swapped for the type grant), with a channel at 2e4. It's the `filter` role, faced. `effectRates` records the wall each Filter faces and, per relieved oscillator, the strongest Filter channel; `pressureOn` skips filtered walls, and `wallRateOf` reads a filtered wall's `pressed` as 0 with a new `filtered` flag (its `pressure` stays what it would exert, for the readout). `FilterRate` carries the facing, faced cell, `facesWall` and `relieved`. The Hex detail reads `Filter · Basalt · 1 relieved`, or `Filter · Effect · facing SW` / `No wall in reach`; the wall reads `Pressure 16% · filtered` (`cancelled by Filter` until the chunk 07 review). The board draws the shared edge with the faced wall (`.filter-mark`, `data-filtered`). The Effects entry gains a Filter line on arrival; GLOSSARY gains **Filter**.
- **The pace runner plays Demo (#77).** All through `apply`, in `src/engine/pace.ts`. In Demo, `goalWalls` names the lit Gneiss walls nearest the owned cells (those an Arm could border, plain before modified), then the Obsidians; while the Goal reads `Prestige` it keeps naming the wall the list would name next, and nothing after the first Obsidian. The fight layout puts on each cell bordering the wall the striking Arm that hits it hardest per charge (perCharge × the target walls it strikes: the Maul once it arrives, the Blade before, a Pulse only where it borders several), and its feeder step now also tries swapping a placed Arm for another striking type, a Mult onto two of the fight's cells (from an unpatched modulator, or in place of a cable), the Inverter (proposed as a one-leg cable, as before), and every arrived Effect on every empty cell in every facing. The ν/s pass gains an Effect step (after modulators, and again after cables), Mult candidates onto two charge-taking cells within reach, and a closing step for the cross-category oscillators: for a Formant or Noise with no instance, each orientation of its pattern gets the partner category it asks for from the allowance (lifting an oscillator in the way) and, for `cabled`, a free modulator's Patch or a placed leg re-aimed. From Demo on, the prestige step holds the era while the Goal's wall is falling and will be down within the hours the era has already run. Auto was already on from Demo (#76). The layout key reads the Goal's walls and the prestige count instead of the Goal's words, so the Demo Goal flipping between `Prestige` and `Conquer …` no longer replans. Trials share prefixes (a placement, then each number of turns), so a faced type's six facings cost six applies, not 21. `resonance.ts` exports `patternCells` (a pattern's partner cells and rules per orientation) for the closing step. New probes: an arrival for each Demo type and cable type (`arrives:<type>`), `Mixer opens` targeted at the marked Schist (6–12 h), and `gate:obsidian` filled in (55–60 h). Gneiss and Obsidian were retuned (see Pace runner below). The channel-bases list in `mechanics-sketch.md` gains the Striker, Pulse and Maul.

### Improvised

- **Effect hue and glyph (#68).** The retired booster cyan `#1f95b5`, as the spec proposed. The Reverb's glyph is a source with two rings of echo either side.
- **Mixer Lv 2 and Lv 4 grant nothing yet (#68).** They're the Delay's and Filter's milestones, which land in #69 and #70. The +1 Effect levels (1, 3, 5+) are in place, so those tickets swap a `null` for a type grant without moving any allowance. Lv 2 now brings the Delay (#69) and Lv 4 the Filter (#70).
- **The Hex detail of a Reverb is one line (#68).** It's the spec's `name · number · effect` line verbatim, with no separate `Reverb · Effect` name line: the hue and glyph carry the category.
- **An Effect whose type hasn't arrived is dropped on load (#68)**, before cables are read.
- **Formant and Noise numbers and glyphs (#75).** The ticket's improvised numbers ship as written. Formant's glyph is two resonant peaks of falling height; Noise's an aperiodic jagged run. The Delay's copy (#69) is not a cable, so it can never satisfy `cabled` by construction; a Delay still counts as Formant's Effect neighbour, by category. The Inverter (#72) only ends on walls, so it never reaches an oscillator either.
- **The Delay's line is always drawn while it copies (#69)**, unlike the Reverb's field, which shows only on selection: it's a live connection like a cord. It's a fine dotted Effect-hue stroke stopping short of each end's glyph, with a small tip at the landing end, and static. An idle Delay draws no line, only its facing pointer.
- **An idle Delay's Hex detail has two lines (#69)**: its name and facing (the facing is what the player turns to fix it), then `No modulator behind` as the effect line. A copying Delay is one line, like the Reverb. A dark landing cell reads `Dark cell`.
- **The Delay's glyph (#69)**: a pulse, then two fading repeats down a baseline.
- **The Inverter's jack glyph and readout (#72).** The spec names a distinct jack glyph but not its shape; it ships as the schematic inverter, a small solid triangle with a bubble at its tip, just out of the jack along the cord, in the cord's hue. The Hex detail line follows the Patch's with the damage added: `2.7 charge/s · Inverter → Shale · 13.5/s`. The 5× and the Lv 7 arrival are the spec's numbers, unchanged.
- **Where a completed breather's Auto run happens (#76).** A breather completes inside `advance`, which never buys, so the run waits for `dismissBreatherResult`, the `apply` that follows it. A prestige zeroes ν, so its run is wired but buys nothing.
- **Auto's Encyclopedia line (#76).** There's no console entry, so the console line naming Auto sits in the Prestige entry, which is always revealed by Demo: `Console · Auto, from the first prestige · each return to upgrade mode buys channel and bus faders, cheapest first` (reworded in the chunk 07 review to match GLOSSARY **Auto**).
- **Auto on the flow and breather screens (#76).** Drawn in its state but read-only there (those screens pass no handler), like the faders. The engine still accepts `setAutoBuy` in any mode.
- **What a Filter relieves ignores Guard Plates (#70).** It's every oscillator bordering the faced wall, mirroring the Guard Plate, whose shielding ignores Filters; an oscillator both shielded and relieved takes both channels (different types, so not the "never a product" case). The Filter's fader is its channel alone, like the Guard Plate's. Its glyph is a wave cut off at a gate. The faced-wall mark is always drawn, not only while selected: it states a lasting change to the wall. An idle Filter's Hex detail adds a name-and-facing line so the player can see which way to turn it. The pace runner doesn't place Effects yet (it does from #77).
- **The runner's Demo heuristics (#77).** The spec names the shape (Effects where they lift the most ν, Arms on the Goal's wall, Mult and Inverter when they make it fall sooner, Formant and Noise where their patterns close); the rules are the runner's. Every Demo choice is a candidate scored like the old ones: by soonest fall in the fight layout, by ν/s in the ν pass. A Mult is never proposed from a brand-new modulator in a fight (the pairs multiplied the trials, and the runner found no fight where it beat a Patch into a Maul). The closing step never moves a placed partner over, only places one from the allowance: moving made a 250-hour run take over 20 minutes. Holding an era for a falling wall is Demo-only, so the Sketch eras are unchanged.
- **Demo targets are only the walls an Arm could border (#77).** Weighing all 12 Gneisses in every trial made each replan seconds long. Farther walls come in as the nearer ones fall.

### Pace runner

`npm run pace` (250 credited hours) plays the whole Demo kit (#77). The full run takes about 2 min 20 s. The first versions took over 20 minutes and were cut down (shared trial prefixes, nearest walls only, no partner moves in the closing step, no replan when only the Goal's words change).

#### Before tuning

With the authored walls (Gneiss 3e7 HP / 2e3 regen, Obsidian 1e9 / 5e4) and the new runner, Gneiss fell at 57.9 h and Obsidian at 71.7 h. Demo eras ran 2.5–4.2 h. A trace of every visit showed why. The player owns 9 cells through most of Demo, and its ν/s stays in the hundreds, because every era rebuilds its faders from zero. A wall falls only once an era's faders feed the fight past its regen. Even then the next visit ends the era, the faders reset, and the wall regenerates whole while the board goes back to making ν.

#### Tuning

The tuning order was the walls' HP and regen first. Arrival levels and the new types' numbers are unchanged.

| Gneiss HP / regen | Obsidian HP / regen | Era hold | First Gneiss | First Obsidian |
|---|---|---|---|---|
| 3e7 / 2e3 | 1e9 / 5e4 | no | 57.9 h | 71.7 h |
| 3e7 / 500 | 1e9 / 5e4 | no | 23.7 h | 71.7 h |
| 3e7 / 500 | 1e9 / 1e4 | no | 23.7 h | not by 80 h |
| 3e7 / 500 | 5e7 / 5e3 | no | 23.7 h | 68.3 h |
| 3e7 / 500 | 5e7 / 5e3 | yes | 19.4 h | 50.0 h |
| 6e7 / 500 | 5e7 / 1e4 | yes | 23.3 h (era 2 ran 13.3 h) | 57.5 h |
| 3e7 / 500 | 2e7 / 8e3 | yes | 19.4 h | 53.3 h |
| 3e7 / 500 | 2e7 / 1e4 | yes | 19.4 h | 53.8 h |
| 3e7 / 500 | **2.2e7 / 1e4** | yes | **19.4 h** | **54.0 h** |
| 3e7 / 500 | 2.5e7 / 1e4 (also 3e7, 4e7, 5e7 / 1e4, and 2e7 / 1.2e4) | yes | 19.4 h | 61.0–61.7 h |

- **The era hold** is a runner heuristic, not a number. From Demo on, the prestige step doesn't end an era while the Goal's wall is losing HP and will be down within the hours the era has already run. Without it, lower HP or regen made the fall later, not earlier: the fight starts late in an era and the prestige undoes it.
- **Obsidian's fall is bimodal.** It lands in era 12 (the era held to 5 h) or in era 15, so 54.0 h is the closest setting to 55–60 h. Everything from 2.5e7 up lands at 61 h or later.
- **Obsidian at 2.2e7 HP is below Gneiss's 3e7.** Its 1e4 regen is what makes it harder: a Blade's damage at that point (about 1e4/s) can't net against it. The Maul arrives at 52.0 h, halves the regen to 5e3 and deals 25× its charge, and it is the Maul that brings Obsidian down.
- Recorded in `mechanics-sketch.md` (Walls).

#### The run

```
Pace run: 300 sessions, 250.0h credited
Board: 4 oscillators, 6 modulators, 2.26e24 ν/s, 6.88e16 charge/s — Sine (0,0), Sine (0,-3), Saw (0,-1), Saw (0,1), Flywheel (-2,1) facing SE, Reverb (-1,1), Filter (1,0) facing S, Reverb (0,-2), Filter (1,-1) facing N, Filter (-1,-2) facing S, Mult (-2,1) → (0,-1) · (0,1)
Era ν: 8.56e28
Classes: Engineer Lv 12, Producer Lv 12, Roadie Lv 12, Mixer Lv 12
Breathers taken: 300
Era 1: 10.0h, 1 Arete, ended at 10.0h
Era 2: 10.0h, 1 Arete, ended at 20.0h
Era 3: 5.0h, 1 Arete, ended at 25.0h
Era 4: 3.3h, 1 Arete, ended at 28.3h
Era 5: 3.3h, 1 Arete, ended at 31.7h
Era 6: 3.3h, 1 Arete, ended at 35.0h
Era 7: 3.3h, 1 Arete, ended at 38.3h
Era 8: 3.3h, 1 Arete, ended at 41.7h
Era 9: 3.3h, 1 Arete, ended at 45.0h
Era 10: 2.5h, 1 Arete, ended at 47.5h
Era 11: 2.5h, 1 Arete, ended at 50.0h
Era 12: 5.0h, 2 Arete, ended at 55.0h
Era 13: 2.5h, 1 Arete, ended at 57.5h
Era 14: 2.5h, 1 Arete, ended at 60.0h
Era 15: 3.3h, 2 Arete, ended at 63.3h
Era 16: 3.3h, 2 Arete, ended at 66.7h
Era 17: 183.3h so far

Milestone                         Reached       Target
--------------------------------  ------------  --------------------------------------------------
Engineer opens                    0.0h          at the start (0h)
Producer opens                    0.0h          at the start (0h)
Roadie opens                      2.0h          first contact with Flint, by about 3h (spec 05)
Mixer opens                       6.3h          the marked Schist, 6–12h
First Shale conquered             0.2h          the first session or two, under about 1h (spec 05)
First Basalt conquered            2.0h          Sketch, 0–15h (ring 1)
First Flint conquered             2.5h          Sketch, 0–15h (rings 1–2)
First Schist conquered            6.3h          Demo, 15–60h (rings 1–2)
First Gneiss conquered            19.4h         Demo, 15–60h (rings 2–3)
First Obsidian conquered          54.0h         Demo, by 60h (rings 2–3)
First Granite conquered           not reached   Record, 60–140h (rings 3–4)
First Quartz conquered            not reached   Record, 60–140h (rings 3–4)
First Corundum conquered          not reached   Record, by 140h (rings 4–5)
Marked Flint conquered            2.5h          after Roadie opens (Sketch, 0–15h)
Marked Schist conquered           6.3h          about 8–12h (spec 05)
Engineer level 5                  23.8h         8h on the class
Producer level 5                  28.0h         8h on the class
Roadie level 5                    35.5h         8h on the class
Mixer level 5                     39.7h         8h on the class
Reverb arrives                    6.3h          Mixer opens (Lv 0)
Delay arrives                     13.2h         Mixer Lv 2 (1.5h on the class)
Striker arrives                   15.5h         Roadie Lv 3 (3h on the class)
Filter arrives                    26.7h         Mixer Lv 4 (5h on the class)
Pulse arrives                     22.5h         Roadie Lv 4 (5h on the class)
Mult arrives                      44.5h         Producer Lv 6 (12h on the class)
Maul arrives                      52.0h         Roadie Lv 6 (12h on the class)
Inverter arrives                  64.5h         Producer Lv 7 (17h on the class)
Formant arrives                   60.3h         Engineer Lv 7 (17h on the class)
Noise arrives                     83.8h         Engineer Lv 8 (23h on the class)
First prestige (Sketch gate)      10.0h         8–10h, Demo by 15h
Demo begins                       10.0h         the first prestige, by 15h
Second era ends                   20.0h         4–8h after the first (spec 06)
Third era ends                    25.0h         4–8h after the second (spec 06)
Obsidian conquered (Demo gate)    54.0h         55–60h
Corundum conquered (Record gate)  not reached*  140h
Master finished (Encore opens)    not reached*  250h

* the engine has no such fact yet

DRY 2.5h–6.3h: 3.8h with no new milestone
DRY 6.3h–10.0h: 3.7h with no new milestone
DRY 10.0h–13.2h: 3.2h with no new milestone
DRY 13.2h–15.5h: 2.3h with no new milestone
DRY 15.5h–19.4h: 3.9h with no new milestone
DRY 20.0h–22.5h: 2.5h with no new milestone
DRY 28.0h–35.5h: 7.5h with no new milestone
DRY 35.5h–39.7h: 4.2h with no new milestone
DRY 39.7h–44.5h: 4.8h with no new milestone
DRY 44.5h–52.0h: 7.5h with no new milestone
DRY 52.0h–54.0h: 2.0h with no new milestone
DRY 54.0h–60.3h: 6.3h with no new milestone
DRY 60.3h–64.5h: 4.2h with no new milestone
DRY 64.5h–83.8h: 19.3h with no new milestone
DRY 83.8h–250.0h: 166.2h with no new milestone

```

#### Targets

- **Obsidian at about 55–60 h: 52.6 h, 2.4 h early** (54.0 h before the review; the retuned arrivals let the runner reach era 12 with more Arete). Arrival levels were the lever tried, not the walls, so the wall table above stands.
- **The cross-category types and the Inverter land inside Demo, before the Obsidian falls: met** since the review: Formant 23.8 h, Inverter 28.0 h, Noise 40.3 h (they were 60.3 h, 64.5 h and 83.8 h).
- **First Gneiss (Demo, 15–60 h): met, 19.4 h.** Gneiss falls to Blades and Patches, and Obsidian waits for the Maul (52.0 h).
- **Demo begins (the first prestige, by 15 h): met, 10.0 h. Mixer opens (the marked Schist, 6–12 h): met, 6.3 h**, at the marked Schist's conquest.
- **Demo eras of about 4–8 h: not met.** Eras 2 and 3 run 10.0 h and 5.0 h (the Gneiss fight and the hold); every other Demo era runs 2.5–3.3 h, one visit after its first Arete. See the review's levers below: neither the arrival retune nor the runner's new plays moved them, except the runaway one.
- **No dry stretch over 2 h from 15 h to the Obsidian: not met.** Six stretches over 2 h remain between 15 h and 52.6 h: 15.5–19.4, 20.0–22.5, 28.0–35.5, 35.5–39.7, 40.3–44.5 and 44.5–52.0. Moving the arrivals filled 39.7–44.5 partly (Noise at 40.3 h) and moved the Formant and Inverter onto existing milestones' hours (23.8 h and 28.0 h). The pacing law says to add unlocks, not flatten costs; those unlocks (further Effects, which the spec invites, or Demo walls that each open something) are left to the maintainer.

### Review fixes

The chunk 07 code review (Standards and Spec), on `spec07/review-fixes`.

- **Copy.** The Effects entry's Reverb line now reads `Reverb · ×1.2 on each oscillator, modulator and striking Arm beside it` (it never lifts an Effect or a Guard Plate, GLOSSARY **Field**). The Prestige entry's Auto line follows GLOSSARY **Auto**: `… each return to upgrade mode buys channel and bus faders, cheapest first`. A filtered wall's pressure line reads `Pressure 16% · filtered`, the glossary's word. A stale comment in the Effects entry is gone.
- **One Mixer rule.** `openMixer` (`conquest.ts`) takes the board and open classes, and the save reader calls it, instead of repeating the Schist test inline.
- **Cable types are table rows.** `CABLE_KINDS` gains `endsOn` (`wall` for the Inverter), and `cableWith` assembles every cable (patch, re-aim, save) from its legs, so `legsOf`, `withLeg`, `shapeRefusal`, `cableOf` and `readCables` ask no type by name; the refusal words come from the row (`An Inverter ends on a wall.`, `A Mult's legs can't end on one cell.`). The Hex detail reads a cable's leg count, charging and damage from the row, with `cable.type` passed to `legShare`/`legDamage`. The board picks the Inverter's jack glyph from a per-type table (`JACK_GLYPHS`, `Cords.tsx`). The `cables.ts` header lists what a new type needs.
- **Rates.** One `deal` helper adds wall damage for cable legs, a Delay's copy and Arm strikes, and one `takesDelivered` holds the "a wall, not `Only Arm damage`" rule for the first two.
- **One "Demo has begun" test.** `demoBegun` (`era.ts`) replaces the three spellings (Auto's availability, the pace probe and the era hold, the prestige's arc move). The save reader still decides a pre-arc save's arc from its prestige count, as its comment now says.
- **Facing derived for striking Arms.** `hasFacing` reads `strike.walls === "faced"`, so the Blade, Striker and Maul rows no longer repeat `faces: true`; a test pins that those three turn and the Pulse doesn't.
- **Shared helpers.** `unit`/`toward` (`ui/board/svg.ts`) serve the Delay's line, the plug inset and the Inverter's glyph; the Hex detail's `facedName` and `idle` replace the repeated name-and-facing line and `No wall in reach` pairs.
- **Arrivals from the ladders.** `arrivalOf` (`levels.ts`) names the class, level and threshold that bring a type; the pace runner's arrival targets are read from it.
- **Arrival retune (improvised).** The Inverter now arrives alongside Producer Lv 5's cable (was Lv 7), the Formant alongside Engineer Lv 5's Oscillator (was Lv 7) and the Noise alongside Engineer Lv 6's Release (was Lv 8). No grant moved. Recorded in `mechanics-sketch.md`; the Encyclopedia's Formant and Noise entries name the new levels.
- **Guardrail tests** (`demo-guardrails.test.ts`): an upgrade-mode advance leaves a board with a Mult, an Inverter, the Striker, Maul and Pulse, a Reverb, a Delay and a Filter deep-equal; and no chunk 07 action (turn, re-aim, unplug, lift, place, a fader, Auto, prestige) adds an open cell, while a conquest does.
- **A genuine chunk-06 save** (`fixtures/saves/v16-chunk06.json`, written by the chunk-06 head `a770bbf`'s own pace runner after its first prestige, with the marked Schist conquered) loads with only the named differences: Mixer opened, the arc at Demo, Auto off, plus the Effects entry Mixer reveals (`save-demo.test.ts`). Provenance in the fixtures README.
- **The pace runner's kit report.** The report ends with each Demo type's first placement and its credited hours on the board.

#### What the runner does with the kit, and why the rest never wins

Two new plays were tried:

1. **A fight started with each striking Arm** (`bestFight`): besides the heaviest-per-charge Arm on every bordering cell, the fight layout is also built starting from each other striking type, and the soonest fall wins. It ships. It changed no number: in every fight of the run a Blade (before 52 h) or the Maul beat a Striker start.
2. **A cross-category oscillator swapped onto a full board with its pattern closed in one step** (`crossCategorySwaps`). It shipped off by default, for the reason below; since the stacking cap (below) it is on by default (`npm run pace -- --no-cross-swaps` turns it off).

With the swaps on, a 60-hour run places the Formant from 24.2 h (33 h on the board), the Noise from 40.8 h and the Delay from 48.3 h, and the Obsidian falls at 45.0 h, before the Maul. But from about 45 h the fader economy runs away: ν/s reads 1e3 at 46.7 h, 4e15 at 51.7 h, 1e76 at 55 h and e1303 at 60.8 h, and auto-buy buying a level at a time makes a 90-hour run take over ten minutes (the 250-hour run didn't finish in 30). The layout it finds stacks, on one Formant, its channel, the Oscillators bus, a Guard Plate's channel (shielding), a Filter's channel (relief) and a Reverb's lift (its channel × the Effects bus). Auto-buy raises every channel and bus about one level each time ν grows by one cost step (×1.48 with Channel and Bus Taper at 4). That stack multiplies the Formant by about 1.1 × 1.05 × 1.1 × 1.1 × (1.1 × 1.05) ≈ 1.6 per step, more than the 1.48 the step costs, so ν grows faster than the costs and never stops. Before Demo the most a cell could stack was a channel, a bus and a Guard Plate (about 1.27 per step), under any growth. The Filter's relief stacking with a Guard Plate's shielding (#70's "both channels" improvisation) and the Reverb's lift are what push it past 1. The maintainer's call is the stacking cap, below.

Without the swaps, faithfully:

- **Formant never goes down.** Placed alone it resonates with nothing, and the greedy pass places oscillators one at a time. Even swapped in with its pattern closed it lost to the Sine–Triangle cluster by 0.1–7% of total ν/s in probes at 25, 30, 35 and 40 h. Its own rate beat the Triangle it replaced (63 vs 50 ν/s at 25 h), but lifting a Triangle breaks its neighbours' resonance, and the Formant's channel (4e4 base) sits at Lv 2–5 in an era where the Sine's and Triangle's sit at 20+.
- **The Inverter never wins.** It deals 5 × output to a wall, while a Patch into a Blade deals 10 × and into a Maul 25 ×, and the Arm allowance always covered the cells bordering the target. It only wins when no owned cell borders the target, which the run never reached in Demo (the pace test for that case passes).
- **The Striker and the Pulse never win.** A Striker beats a Blade only when the modulators feeding it also border it (6 × twice the output is 12 × against 10 ×); the fight's greedy step never laid that out, and the Striker start above didn't either. A Pulse strikes several walls only from a cell bordering several targets, and the Demo targets are one wall at a time.
- **The Obsidian fight is unwinnable from 20 h to 52 h.** No layout nets damage past its 1e4 regen until the Maul arrives, so the runner lays out for ν between, and the Arms, the Inverter and the Delay (whose copy a Maul would multiply) have nothing to do. The Delay never won a step of the ν layout either: its copy is one more charge delivery, under the log, while a Reverb's ×1.2 lifts up to six neighbours for the same Effect allowance.
- **After the Obsidian the Demo Goal is blank,** so the run plays for ν for the last 197 hours and fights nothing; the Maul is on the board for 0.8 h.

#### Levers tried for the Demo eras (4–8 h)

- **Arrival levels** (the retune above): eras 4–12 run 2.5–3.3 h, as before (they were 2.5–3.3 h).
- **The runner's cross-category swaps:** Demo eras 4–9 run 2.5 h, era 10 runs 5.8 h only because the economy is running away inside it, and after the Obsidian there is no further prestige.
- Neither reaches the cause. A Demo era ends at the first visit where the Arete per era-hour stops rising, which comes one visit after the era's first Arete (1e6 era ν), and every prestige resets the faders that make the ν. That is the prestige rule and the fader economy from chunk 06; the walls, the arrivals and the runner's layouts don't move it.

### Stacking cap

The runaway above, capped. A player could reach that layout, so the rule is the game's, not the runner's.

- **The rule.** A **lift** (GLOSSARY) is what another module's channel gives a module: a Reverb's field, a shielding Guard Plate's channel, a relieving Filter's channel. A module takes only its strongest lift, never a product (the first offered on a tie), which generalises the "strongest, never a product" rule two Reverbs or two Filters already had. Each lift rides its giver's channel alone: the Effects bus no longer reaches a Reverb's field (it still multiplies a Delay's copy). #70's "both channels" improvisation is gone.
- **Why the bus came off the field too.** Taking the strongest alone, as proposed, leaves a field climbing 1.1 × 1.05 ≈ 1.155 a level of every fader, so the worst oscillator climbs 1.1 × 1.05 × 1.155 ≈ 1.33 a step. That clears the 1.48 a step costs at Taper 4, but both Tapers go to level 10, where a step costs 1.30, and the economy runs away again there (the growth test measured 1.36 with the charge factor's share, and auto-buy stopped at the level guard in 38 visits). With the field on its channel alone, the worst is the oscillator's channel, its bus and one lift: 1.1 × 1.05 × 1.1 ≈ 1.27, under 1.30 (1.29 measured at level 60, the charge factor's share still above ×1 there; it tends to ×1). Before the cap it was 1.1 × 1.05 × 1.1 × 1.1 × (1.1 × 1.05) ≈ 1.61 (1.64 measured).
- **The other paths that ride faders.** A modulator's output (its channel, the Modulators bus, a field's lift), a Delay's copy (× its channel and the Effects bus) and each Mult leg's 0.6 share reach an oscillator as charge, and the charge factor is `1 + ln(1 + charge)`: it climbs by a constant amount a level, not a constant ratio, so its per-step share tends to ×1. A field lifting both an oscillator and the modulator patched into it doesn't compound: the lift counts once on ν, and on charge only under the log. Arm and copy damage is never ν; walls only fall sooner. Drive is bought with Arete, not ν. None needed a cap.
- **Engine.** `computeBoardRates` (`rates.ts`) collects every lift offered a cell (`offer`) and takes the strongest (`strongest`); `OscillatorRate.faders` is now the oscillator's own channel × bus × Drive, and `reverb` became `lift`, with `liftFrom` (the type that gives it) and `liftsOffered`.
- **Disclosure.** The Hex detail's legs line names the winning lift and, when more than one is offered, that it won: `1.0 ν/s base · ×1.33 Guard Plate lift (strongest of 2)`; a lone field reads `×1.2 Reverb lift` (was `×1.2 reverb`). The Effects entry's `Two fields on one module · the strongest counts` became `Lifts never stack · a module takes its strongest`. No word names the Filter before it arrives. GLOSSARY gains **Lift**; mechanics-sketch.md's Rates gains the cap and the reasoning.
- **Tests.** `stack-cap.test.ts`: the strongest lift alone (Reverb, then a Guard Plate overtaking it); the per-level ν growth of the worst stacked oscillator (Sine, Guard Plate, Filter, Reverb, a lifted Flywheel patched in) under the 1.30 cost growth at both Tapers' cap; and 120 hourly auto-buy visits from a fresh console, where the levels each visit buys fall (before the cap the Sine's channel passed level 80 within 10 visits). Plus the Reverb's bus, the Hex detail line and the Effects entry.

#### The runs

`npm run pace` (now with the swaps) and `npm run pace -- --no-cross-swaps` each finish 250 hours in under 4 minutes.

- **With the swaps (the default):** Obsidian at 49.3 h. The Formant goes down at 24.2 h (30 h on the board) and the Noise at 40.8 h (207.5 h); the Delay, Striker, Pulse, Maul and Inverter are never placed. Final board 2.72e7 ν/s, era ν 9.18e12. Demo eras 4–9 run 2.5 h, 10–12 run 1.7 h, 13 and 14 run 4.2 h and 5.8 h, 15 runs 1.7 h; era 16 runs from 57.5 h to the end.
- **Without:** Obsidian at 48.9 h (52.6 h at the review head). The Formant is never placed and the Noise is on the board 5 h. Final board 6.26e7 ν/s, era ν 1.72e13. Demo eras 4–8 run 3.3 h, 9–16 2.5 h (10 runs 4.2 h), 17 and 18 run 7.5 h and 5.8 h, 19 and 20 1.7 h; era 21 runs from 80.8 h to the end.
- The Obsidian now falls earlier than the 55–60 h target in both, by 6–7 h. The Demo eras still miss 4–8 h, for the reason above (the prestige rule, not the walls). The swaps are the default because they put the cross-category types on the board, as the spec asks; they cost no runaway now.

## Chunk 07 addendum: modified walls

Issues #80–#86 (parent #79), on `integration/spec-07-addendum`. Demo's walls here are tuned under chunk 06's current prestige rule; Demo eras (4–8 h) are not this addendum's target.

### The milestone rule (#80)

- **What closes a stretch.** `MilestoneProbe` gains `closesStretch` (true when absent). Arrivals (`arrives:<type>`), class Lv 5, the first prestige, `Demo begins`, the second and third era ends, and the marked Flint and Schist (each is already a modifier conquest or a class opening) print against their targets as before but close no stretch. Class openings, each wall kind's first conquest and the gates still count.
- **New probes.** `placed:<type>` for every module type and cable type, read off the board (`Maul first placed`; target `after <its arrival>`, plus `, before the Obsidian` for the Demo kit; the opening kit reads `at the start (0h)`). `modified:<rule>` for every modifier in `map.ts`'s `MODIFIERS` (`First Pressure ×2 wall conquered`, `First Only Arm damage wall conquered`). Each modifier's target sits in `MODIFIER_TARGETS`, a `Record<Modifier, string>`, so a new modifier won't typecheck until it has one.
- **The judged window.** A probe may open or close it (`window: "opens" | "closes"`): the first prestige to the first Obsidian, or to the end of the run while the Obsidian stands. `PaceReport.window` holds its stretches, and the report prints `Judged window: … at …h to … at …h` and its DRY lines, then `Whole run:` with the whole run's stretches.

#### Baseline (`npm run pace`, 250 h, swaps on)

```
Judged window: First prestige (Sketch gate) at 10.0h to Obsidian conquered (Demo gate) at 49.3h
DRY 10.8h–20.2h: 9.3h with no new milestone
DRY 20.2h–24.2h: 4.0h with no new milestone
DRY 24.2h–26.7h: 2.5h with no new milestone
DRY 26.7h–40.8h: 14.2h with no new milestone
DRY 40.8h–45.0h: 4.2h with no new milestone
DRY 45.0h–49.3h: 4.3h with no new milestone
```

- Six stretches over 2 h in the window, 38.6 h of its 39.3 h. Under the old rule there were seven, the longest 7.5 h. Counting arrivals and Lv 5 had been hiding the 26.7–40.8 h hole: nothing new is placed or conquered between the Filter (26.7 h) and the Noise and Guard Plate (40.8 h).
- What closes a stretch inside the window: Saw placed (10.8 h), first Gneiss (20.2 h), Formant (24.2 h), Filter (26.7 h), Noise and Guard Plate (40.8 h), Mult (45.0 h). The Obsidian at 49.3 h closes it.
- Never placed: Square, Release, Pulsewell, Striker, Pulse, Maul, Delay, Inverter. `First Pressure ×2 wall conquered` is never reached, since the run never takes the ring-1 Basalt at (−1,0) or a modified Gneiss. The Obsidian still falls 6 h before the 55–60 h target.
- Outside the window, Sketch has 2.5–6.3 h and 6.7–10.8 h, and after the Obsidian it's dry to 250 h (Record is chunk 08's).

### Regen ×4 (#82)

- **The cell.** The ring-3 Gneiss at (−2,−1). It borders the Gneiss (−1,−2) the runner takes first (20.2 h), so it is a target the moment that falls, and leaves (3,−2)/(3,−1) for `Twinned`. Recorded in `mechanics-sketch.md` (Demo, Modified walls).
- **The cap.** The addendum counted 10 modified walls; `map.ts` had 13. Every ring-5 modifier is cleared here, not just (−2,−3)'s: the Corundums (−2,−3) and (2,3) lose `Pressure ×2`, (5,−4) and (−5,4) lose `Only Arm damage`. The map now has 10; rings 1–3 reach 10 and ring 4 keeps 4, 14 of 87, once #83–#85 land. Chunk 08 re-authors the late modifiers.
- **The rule as data.** Each modifier carries a regen and a pressure factor (`map.ts`); the rates and the wall step read `regenOf` / `pressureOf`, never a modifier name. The Maul's halving applies after the factor.
- **The runner.** After the first Gneiss, the fight's targets are the standing Demo puzzle walls an owned cell borders (`DEMO_PUZZLES`), then the nearest Obsidians; the fight takes whichever falls soonest.

#### `npm run pace` after #82

```
Judged window: First prestige (Sketch gate) at 10.0h to Obsidian conquered (Demo gate) at 55.7h
DRY 10.8h–20.2h: 9.3h with no new milestone
DRY 20.2h–24.2h: 4.0h with no new milestone
DRY 24.2h–26.7h: 2.5h with no new milestone
DRY 26.7h–35.8h: 9.2h with no new milestone
DRY 35.8h–50.8h: 15.0h with no new milestone
DRY 51.7h–55.7h: 4.0h with no new milestone
```

- `First Regen ×4 wall conquered` at 50.8 h. The Maul is first placed at 35.8 h (0.3 h after it arrives, against the Regen ×4 wall), and the Delay with it, both before the Obsidian, which now falls at 55.7 h, inside its 55–60 h target (49.1 h before).
- The fight is long: era 9 runs 14.2 h (38.3–52.5 h) on the one wall, which opens a 15.0 h stretch between the Maul and the conquest. The 26.7–40.8 h hole moves to 26.7–35.8 h. The later modifier tickets and the Obsidian retune are where the remaining stretches are to close.

### No damage from beside it (#83)

- **The cell.** The ring-3 Gneiss at (−3,1). It borders the Mixer's Schist (−2,1), which Demo owns from 11 h, and not (−2,−1). The Shale (−1,1) is two cells off, so an Inverter there, or a Delay there facing NW copying a modulator on (0,1), reaches it. (−3,2) beside it stays plain, so `No cables` (#84) can't sit next to it and refuse its Inverter. Recorded in `mechanics-sketch.md`. The map has 11 modified walls.
- **The rule as data.** A modifier may carry `besideDeals: false` (`map.ts`). The rates read `besideDeals(wall)`: an Arm's strike on it deals 0 (so a Maul halves nothing), and so does a cable leg whose jack borders it; a leg from farther off and a Delay's copy land in full. A refused leg is marked on its delivery (`dealsNothing`), so the Inverter's Hex detail reads `0.0/s`.
- **The runner.** The wall joins `DEMO_PUZZLES`; the fight's Arm step doesn't aim an Arm at a wall an Arm can't damage.

#### `npm run pace` after #83

Unchanged from #82: the judged window and every milestone read the same, and `First No damage from beside it wall conquered` and `Inverter first placed` are `not reached`.

- **Why not.** The wall is a target from the first Gneiss (20.2 h) on, but the fight takes whichever target falls soonest, and it never is. Until the Maul, no layout nets an Inverter's 5 × output past its 500/s; from 35.8 h the Maul on the `Regen ×4` wall (25 × against 1 000/s, 2.5 × the damage per charge against the regen) falls sooner, and after 50.8 h the Obsidian does.
- **Fought alone** (a probe with the other puzzle and the Obsidians held back, not shipped): the Inverter and the Delay go down together at 48.3 h and the wall falls at 68.7 h, a 20.4 h fight, and the Obsidian slips to 69.2 h. So the answer works, but it's slower than both other targets in this economy. Putting it ahead of them would cost the Obsidian its 55–60 h. Closing that is for the Obsidian retune and the remaining modifier tickets, which change what else the fight weighs; no wall cost was flattened here.

### No cables (#84)

- **The cell.** The ring-3 Gneiss at (2,−3). No unmodified ring-3 Gneiss borders a cell Demo owns except (−3,2), which #83 keeps plain, so this one is reached through ring 2: the Schist (1,−2) and Flint (2,−2) beside it are both bordered by opening cells. The Schist then holds its Arm, with (1,−1), (0,−1) and the marked Flint (0,−2) around it to feed a Striker. It is two cells from the `Twinned` pair's (3,−2) and nowhere near (−3,1). Recorded in `mechanics-sketch.md`. The map has 12 modified walls.
- **The rule as data.** A modifier may carry `cableEndsBeside: false` (`map.ts`). The cable route rule reads `cableEndsBeside(wall)` for the target and its six neighbours, but only for a standing wall inside the arc, so a dark or conquered one refuses nothing. The refusal is `No cable ends beside this wall.` for a patch, a Mult leg, an Inverter or a re-aim. The save reader runs the same rule, so a refused saved cable is dropped. Two fixtures moved off cells beside the wall: the guardrails' Inverter wall is now the Flint (2,0), and two of the Inverter test's legs were re-aimed.
- **The runner.** The wall joins `DEMO_PUZZLES`. After the first Gneiss, a `No cables` puzzle that no owned cell borders brings its way in (the standing ring-2 walls beside it that an owned cell borders) into the fight's targets. The fight's Arm step now seats Arms on cells beside the most useful targets first, so a cell owned late beside a puzzle isn't left armless when the allowance runs out.

#### `npm run pace` after #84

```
Judged window: First prestige (Sketch gate) at 10.0h to Obsidian conquered (Demo gate) at 45.8h
DRY 10.8h–20.2h: 9.3h with no new milestone
DRY 20.8h–27.0h: 6.2h with no new milestone
DRY 27.5h–35.8h: 8.3h with no new milestone
DRY 35.8h–40.8h: 5.0h with no new milestone
DRY 40.8h–45.0h: 4.2h with no new milestone
```

- `Striker first placed` at 20.8 h, as the first Gneiss falls, and `First No cables wall conquered` at 27.0 h, both before the Obsidian. The Striker was never placed before this. It's on the board for 6.7 h in total. The Pulse is first placed at 45.0 h.
- **The Obsidian moved early, to 45.8 h** (55.7 h after #83), outside its 55–60 h target. The `Regen ×4` wall falls at 45.4 h (50.8 h before). Taking (1,−2) and (2,−3) by 27 h gives the run two more owned cells, which lifts its rates. A probe without the Arm-seating change gives the same run (wall at 27.1 h, Obsidian at 45.8 h), so the extra cells cause the shift, not the runner change. The Obsidian retune named in the addendum is where 55–60 h comes back. No wall cost was changed here.
- The Delay is no longer placed: #82's Maul-and-Delay layout on the `Regen ×4` wall gives way to the faster Maul fight. `No damage from beside it` and the Inverter are still not reached.
- The 26.7–35.8 h hole is now split at 27.0/27.5 h, but 20.8–27.0 h (6.2 h) and 27.5–35.8 h (8.3 h) remain dry.

### Twinned (#85)

- **The cells.** The touching ring-3 Gneisses at (3,−2) and (3,−1), the addendum's example pair. They clash with nothing picked before: two cells from `No cables` (2,−3), far from (−3,1) and (−2,−1). No Demo-owned cell borders them at first; the ring-2 Schist (2,−1), bordered by the opening cells (1,−1) and (1,0), borders both and is their way in. The Flint (2,−2), which borders (3,−2), sits beside `No cables`, so no Patch reaches an Arm there. Recorded in `mechanics-sketch.md`. The Corundum at (−2,−3) was already plain (#82 cleared ring 5), so the map now holds 14 modified walls of 87, the 1-in-6 cap.
- **The rule as data.** A modifier may carry `pooled: true` (`map.ts`); `twinOf`, `poolCells`, `poolKey` and `poolFull` read it. The pool's HP is one `board.walls` entry under the earlier cell in authored order, (3,−2); `wallHp` reads it from either cell. A twin's `WallRate` carries its own damage and pressure, and the pool's full HP, counted regen and net, so the fought wall, the runner's fall times and the wall step need no special case beyond the step moving each pool as one unit. When the pool empties both cells open in the same instant, one tally entry (one `Gneiss conquered`). The save reader checks an entry against the pool's full HP and files an entry under either twin under the pool's key. A Breather's 2× scales the pool's damage (net + regen), not one twin's.
- **The readout and board.** Hex detail: `6e7 / 6e7 HP shared · regen 1 000/s` and `Twinned with Gneiss (3,-1)` (or `(3,-2)`), in the house HP format rather than the addendum's sketch. Board: two touching rings on each slab, and the shared edge engraved along the seam while both stand. Encyclopedia, Walls: `Twinned · two touching walls share one HP pool and fall together`, on first sight.
- **The runner.** The pair joins `DEMO_PUZZLES`. A Twinned pair no owned cell borders brings in its way in: the standing ring-2 walls bordering both. Two pace tests that set up the other puzzles now own the pair and (2,−1) too, so they still fight the wall they're about. The No cables one takes a 20 s timeout: more owned cells means more layouts tried.

#### `npm run pace` after #85

```
Judged window: First prestige (Sketch gate) at 10.0h to Obsidian conquered (Demo gate) at 38.3h
DRY 10.8h–20.2h: 9.3h with no new milestone
DRY 22.5h–29.1h: 6.6h with no new milestone
DRY 29.2h–31.3h: 2.1h with no new milestone
DRY 31.3h–35.8h: 4.5h with no new milestone
DRY 36.1h–38.3h: 2.2h with no new milestone
```

- `First Twinned wall conquered` at 29.1 h, before the Obsidian. The runner takes (2,−1) and fights the pair from it.
- **The Pulse is still never placed.** From (2,−1) a Blade facing one twin nets d − 500 (only the other twin's regen counts), and a Pulse nets 2 × 0.3 d with no regen, so the Pulse wins only while d is under about 1 250/s. When the Pulse arrives (22.5 h) the Blade on (2,−1) already deals 1 866/s, rising to about 2 500/s by 27 h. A further point: the rule as written ("only from a wall that took no damage that second") lets any damage at all on the second twin stop its regen, even 1.4/s from a modulator's reach. A low-charge runner test shows exactly that: a Striker on one twin plus a Flywheel reach grazing the other. If the Pulse is meant to be *the* answer, that's a rule question (say, a twin's regen stops only while its damage outpaces it) for the addendum's owner, not a cost to flatten here.
- **The Obsidian moved earlier again, to 38.3 h** (45.8 h after #84). The pair and (2,−1) give the run three more owned cells by 29 h, which lifts its rates. The Obsidian retune is #86's. The Striker (20.8 h), Maul (35.8 h) and Filter (29.2 h) are placed before it. The Delay, Pulse and Inverter aren't, and `No damage from beside it` is still not reached.
- Walls here are tuned under chunk 06's current prestige rule.

### Obsidian retune (#86)

- **The numbers.** Obsidian regen goes from 1e4 to 2e5, and its HP stays 2.2e7 (pressure 20%). With the Maul striking it the regen nets at 1e5, still far beyond any Blade layout, so the regen is still what makes it the gate. Recorded in `mechanics-sketch.md`. No cost was flattened and the runner wasn't changed.
- **Why regen and not HP.** The runner fights only once a layout nets past a target's regen, and once it does, 2.2e7 HP goes in minutes. So the fall moves in steps set by when the era's damage first beats half the regen. Probes (Obsidian regen at 2.2e7 HP, not shipped): 1e4 → 38.3 h; 2e4–8e4 → 48.3 h; 1.2e5 → 55.0 h; **2e5–2.2e5 → 56.7 h**; 2.3e5–3.5e5 → 60.8 h; 4e5 → 61.7 h. HP barely moves it: 1e8 at 1e4 regen → 42.5 h, and 1e8 at 3e5 → 60.8 h, the same as 2.2e7.
- **The trade-off.** At 2.3e5 and above, `No damage from beside it` falls first, at 57.5 h (the Inverter and the Delay go down at 55.0 h), but the Obsidian then misses its window at 60.8 h. 2e5 keeps the Obsidian at 56.7 h. The Inverter and the Delay are still first placed against (−3,1) at 55.0 h, before the Obsidian, but the Obsidian falls before that wall does.
- Walls here are tuned under chunk 06's current prestige rule.

#### `npm run pace` after #86

```
Judged window: First prestige (Sketch gate) at 10.0h to Obsidian conquered (Demo gate) at 56.7h
DRY 10.8h–20.2h: 9.3h with no new milestone
DRY 22.5h–29.1h: 6.6h with no new milestone
DRY 29.2h–31.3h: 2.1h with no new milestone
DRY 31.3h–35.8h: 4.5h with no new milestone
DRY 36.7h–40.8h: 4.2h with no new milestone
DRY 40.8h–48.3h: 7.5h with no new milestone
DRY 48.3h–55.0h: 6.7h with no new milestone
```

- The Obsidian falls at **56.7 h**, inside 55–60 h. Before the Obsidian the runner places the Striker (20.8 h), Filter (29.2 h), Maul (35.8 h), Formant (36.7 h), Noise (40.8 h), Mult (48.3 h), and the Delay, Inverter and Square (55.0 h). Conquered first: Twinned (29.1 h), No cables (31.3 h) and Regen ×4 (36.1 h). Never placed: the Pulse (the Twinned rule, #107). Not conquered before the Obsidian: `No damage from beside it`.
- **Seven stretches over 2 h remain.** 10.8–20.2 h comes before the first Gneiss, where no modifier reaches. In 40.8–48.3 h no layout nets past any target's regen, so the runner fights nothing. New Effects are the addendum's next lever, and that's opened as a grilling ticket (#106). It notes that the Chorus candidate collides with chunk 08's planned Chorus Record type (#90).

## Chunk 08: Record

Issues #91–#104 (parent #90), on `integration/spec-08-record`.

### Built

- **The matcher's override point (#91).** `instancesOf` and `patternCells` take the origin oscillator, and `resonance.ts` builds one `AdjacencyOverride` per origin (`overrideFor`): `step` replaces a step from the origin itself, and `holds` says a cell counts as holding a type. A partner found through it carries `via` (the Sync's source) or `holds` (a Chorus). An empty override is tested deep-equal to the old matcher. Nothing outside `resonance.ts` builds one.
- **Record begins at the first Obsidian (#92).** `openRecord` in the conquest step moves the arc `demo` → `record` before the one recompute, so ring 4's pressure is in it. The save reader runs it before reading wall HP. `recordBegun`, `recordArc` and `kindOpen` (era.ts) are the readers. The Goal gains `Conquer Granite`, `Quartz` and `Corundum` after Prestige. `tier` and `capstone` join the banned words.
- **Sync (#93).** A cable from an oscillator to another oscillator that doesn't touch it. Every rule is on its `CABLE_KINDS` row (`from`, `endsOn`, `cabled: false`, `pool: sync`), with its own allowance (Producer Lv 8 and Lv 10). For the source's own pattern, a step in the Sync's direction lands on the far oscillator. A dangling Sync stays live and is dropped on load.
- **Drone and Pad (#94).** Breather oscillators (a `breather` catalogue flag) with breather-only patterns (`when: "breather"`). `OscillatorRate.breatherResonance` carries the breather factor; their channels raise breather ν only.
- **The Supersaw (#95)**, Engineer Lv 10: the end of a line of four. **The Sequencer (#96)**, Producer Lv 9: a line reach to the first wall. **The Lance (#97)**, Roadie Lv 9: it pierces to the wall behind (`struckWalls`, `armDeals`). **The Chorus (#98)**, Mixer Lv 8: each bordering oscillator counts its cell as its own type.
- **Ring 4's modifiers (#99, #100).** `Only Pulse damage` on the Granite (1,3), `Only in breathers` on the Quartz (−4,2), `One source counts` on the Corundum (−4,0) and `Pressure reaches 2` on the Granite (−1,−3). The map holds 14 modified walls, and ring 5 holds none. `WallDamage` keeps damage per source.
- **Arms retarget (#101).** From Record on, a faced striking Arm with no damageable wall ahead strikes the weakest one beside it (`aimOf`). A static mark sits on the shared edge.
- **The Corundum burst, the Ram and the Looper (#102); Unison and the Clock (#103).** The burst is a conquest grant in `grantsOf` (any Corundum open): +1 of each allowance and the four capstones. The save reader now passes the loaded board to `grantsOf`.
- **The pace runner plays Record (#104).** It places Syncs, weighs breather ν/s from Record on, aims each Arm by its own strike rules, and fights an `Only in breathers` wall by its fall in one breather. It probes Record's arrivals and first placements (the Sync's included), and judges a second window, the first Obsidian to the first Corundum. It runs about three times as fast. The guardrail tests cover the whole Record kit. Granite, Quartz and Corundum are tuned. See the Pace runner section below.

### Improvised

- **The Chorus's rule ships as the spec words it, not as its Sine test (#98).** Story 34 says a bordering oscillator counts the Chorus's cell as holding a copy of itself, read through the partner rule. The spec's test says a Chorus closes a *Sine's* pattern, but a Sine asks for Triangles, so a copy of a Sine never closes it. Asked, the maintainer kept the copy rule: a wildcard would be far stronger than specced. The test uses a Triangle: Triangle (0,0), Sine (0,1) and Chorus (1,0) resonate ×1.75. A Sine beside a Chorus gains nothing.
- **The Chorus stays an Effect (#98).** Where the partner rule admits what the board holds, that is the partner: a Formant still partners it as its Effect, and a Square counts it as a side. The copy is read only when the real module doesn't fit. The Hex detail reads `Chorus · closes 1 pattern`, and an oscillator's shape names the Chorus (`closes Chorus–Sine`).
- **A Sync stands in for the Supersaw's first step only (#95).** Under #91's seam, the second and third steps continue from the far oscillator, so the line is `Ss ~~~~ A ─ B ─ C`. The spec's sketch drew the cord at the line's far end. No matcher change was needed.
- **Breather oscillators' faders (#94).** "Their faders raise breather ν only" is taken literally. In flow a breather oscillator rides the Oscillators bus and Drive, but not its channel. The Release's flow ν was 0 either way.
- **Breather outlines with no board in a breather (#94).** The breather screen draws no board: the player steps away. `Resonances` takes a `breather` flag that no screen passes today, so breather-only outlines are never on screen. Putting a board on the breather screen is left to a later spec. The browser look for #104 confirmed this.
- **Breather Hex detail (#94).** The effect line reads `Wakes in breathers · ×6.0 when it resonates` (`fmtRate`, hence `×6.0`). A Drone never reads `Resonating ×1` in flow. The Breather entry's `Board × 2 · Release wakes` is unchanged.
- **The retarget mark is always drawn (#101)**, like a Filter's mark, since it's the one board cue that an Arm strikes a wall it doesn't face. With no damageable wall beside it, nothing changes.
- **The burst (#102).** The Ram and Looper glyphs and the Encyclopedia wording are improvised. Each unread entry in the list gets its own quiet dot. A Looper copies its field's modulators as one delivery.
- **The runner's Record heuristics (#104):**
  - **Syncs before cables.** Each placed oscillator with no Sync leaving it is tried against every oscillator 2–3 cells away, while the Sync allowance has room. A Sync is kept only where it raises the layout's worth. It goes before the cables, since a Mult laid first crossed the line it needed.
  - **Breather ν.** From Record on, a layout's worth is its flow ν/s plus its breather ν/s × 1/5. A breather is the credited time before it ÷ 5, so a 50-minute session banks 10 minutes. Before Record, flow ν/s alone, so Sketch and Demo play exactly as before (the 60 h report is unchanged).
  - **The Arm suits the wall.** `heaviestArmFor`, `armOn` and the pierce count ask `armDeals` for each Arm, so an `Only Pulse damage` wall is a Pulse's alone. The feeder step's Arm swap had already found the Pulse.
  - **`Only in breathers`.** Flow regenerates the wall whole, so it falls only where one breather takes it from full HP at 2× its breather damage less its regen. Its time reads as that breather's seconds × 5, or never. The fight layout's "most damage" tie counts its breather damage.
  - **`One source counts`** needed no rule: the feeder step scores by the wall's fall, and a second source adds nothing there.
- **Runner speed (#104).** #94 found that `npm run pace` didn't finish in 10 minutes. Before #104, a 150 h run took 27 min. A profile showed that every `apply` deep-copied the whole state, and the session history grew with every session. The fixes:
  - Trials and plans now lay out on a view without `sessionRecords` and `practiceLog`, which no layout action reads. The chosen actions are applied to the real state.
  - `wallAt` builds each cell's wall once, and `grantsOf` is memoised on the open classes, their levels and the burst.
  - A one-leg cable is tried only onto cells holding a module that takes charge, and in a fight onto the Goal's walls, instead of every lifetime cell within reach.

  The 60 h report is byte-identical, in 103 s instead of 192 s. The full 250 h run with the tuned walls takes 744 s (12.4 min). Every milestone before the Obsidian prints at the same hour as before #104.

### Pace runner

`npm run pace`, 250 credited hours. New probes: an arrival for each Record type on a ladder (`arrives:<type>`, Sync included), a first placement for every type and the Sync (`placed:sync`; the capstones target `after the burst`), each `modified:<rule>`, `First retarget`, `gate:corundum` and `Burst`. Probes are named windows (`window: { demo, record }`): Demo's runs from the first prestige to the first Obsidian, and Record's from the first Obsidian to the first Corundum. The kit list follows the Record types and the capstones too.

#### Tuning

The tuning order was Granite, Quartz and Corundum first. Walls were tuned under the current prestige rule (#87). Arrival levels and the new types' numbers are unchanged.

| Granite HP / regen | Quartz HP / regen | Corundum HP / regen | Granite | Quartz | Corundum |
|---|---|---|---|---|---|
| 1e11 / 3e6 | 1e13 / 2e8 | 1e16 / 1e11 | 68.6 h | 73.3 h | 78.3 h |
| 1e18 / 3e12 | 1e150 / 1e145 | 1e280 / 1e275 | 113.3 h | 121.7 h | 121.7 h |
| **1e18 / 1e13** | **1e150 / 1e145** | **1e280 / 1e275** | **130.0 h** | **135.0 h** | **135.8 h** |
| 1e18 / 2e13 | 1e150 / 1e145 | 1e280 / 1e275 | 143.3 h | 148.3 h | 149.2 h |
| 1e18 / 3e13 | 1e150 / 1e145 | 1e280 / 1e275 | 150.0 h | 155.0 h | 155.8 h |

- **Granite's regen sets the gate. Quartz and Corundum only have to outlast the Arete jump.** While no layout nets past Granite's regen, the player lays out for ν and holds one era from 56.7 h. ν/s grows polynomially then: about 3e6 at 70 h and 3.5e8 at 150 h. Once a fight starts, ν per credited hour stops rising, and the era ends at the next visit. With 1e13 that's era 8: 72.5 h and 2 842 Arete. The master faders that Arete buys, with every channel and bus rebuilt in one session (one run bought them 50–75 levels), lift damage past 1e90 within 5 h and past 1e140 within 25 h. So Quartz and Corundum fall within hours of Granite whatever their numbers. In the resumed runs (next bullet), 1e60 / 1e55 and 1e75 / 1e70 fell within 4 h of Granite, and a Corundum regen of 1e100–1e200 within 3 h. In full runs, 1e150 / 1e145 and 1e280 / 1e275 spread them to 5 and 6 h. No Corundum regen within the Decimal range held it to 130 h on its own. The authored numbers are therefore a measure of the Arete jump, not of any fight, and #87's answer will move them. Grilling ticket: #110.
- **A shortcut that didn't hold.** Tuning first ran from a save taken at the first Obsidian. A resumed run loses the runner's per-turn readings, so it prestiged at 58.3 h where the full run holds the era, and it put Granite at 126.7 h where the full run said 178.1 h. Its relative findings (which wall sets the gate, the spacing after the jump) held up in full runs. Every hour in the table comes from a full run.
- Before #104's changes, the first Corundum fell at 72.5 h (#92's run), and at 78.3 h with the new play.

#### What the runner said

From the 250 h run with the tuned walls:

- The first Granite falls at **130.0 h**, the first Quartz at 135.0 h and the first Corundum (the Record gate, `One source counts` at (−4,0)) at **135.8 h**, with the burst. The Obsidian is still at 56.7 h, and Record begins and the first retarget print there.
- Placed in Record: the Sync (88.3 h) and the Sequencer (130.8 h), then the Looper after the burst (136.7 h). Never placed in 250 h: the Drone, Pad, Chorus, Lance and Supersaw, and Unison, the Clock and the Ram. The Drone, Pad and Chorus arrive at 83.8, 110.8 and 99.7 h and never win a greedy step against the ν layout. The Lance arrives at 122.5 h, after the last fight that needs it. Once the burst lands every wall is far below the economy, so the capstones never win a step either. The Pulse is still never placed (#107), and the Release never has been.
- Conquered in Record: `Pressure reaches 2` (130.0 h, the Granite the runner fights first) and `One source counts` (135.8 h). `Only Pulse damage` and `Only in breathers` are never fought: the runner names a plain Granite and Quartz first and doesn't need these two.
- **The Record window (56.7–135.8 h) has three stretches over 2 h:** 56.7–88.3 h (31.7 h, until the Sync), 88.3–130.0 h (41.7 h, until the first Granite) and 130.8–135.0 h (4.2 h). Earlier arrival levels wouldn't close them, since the runner leaves the Drone, Pad and Chorus unplaced for 30+ hours after they arrive. Grilling ticket #109 asks what Record adds there, and how a Record type can win a step.

### Review fixes (#90)

- **Ram and Maul on `Only in breathers`:** the stop and the halving hold only in a breather, where the wall takes damage. `WallRate.breatherRegen` carries the breather's regen and `scaledWalls` (and the pace runner's breather fall) read it. In flow the Arm's `stops`/`halves` read false, so its Hex detail claims nothing.
- **Unison's Sync partners:** every Sync from it or to it adds its far oscillator as one more partner. The neighbour the Sync leaves through still counts (`syncs: "partners"` on its pattern, read by the matcher's override).
- **ADR-0032:** a stale tab's Sync patch and a stale tab carrying the burst are both refused against a newer save (`shared-save.test.ts`).
- **One effect line:** the Supersaw's Sync clause now sits on its pattern line, and the Ram's entry has one line, `Arm · 60 × charge received to the wall it faces · that wall regenerates nothing`. Unison's Sync line is folded the same way.
- **Record on load:** derived, never read. A saved `record` with no Obsidian open loads as Demo.
- **`One source counts` and the Looper:** each modulator a Looper copies is its own source, so the wall takes the largest copy, not their sum.

# Sketch mechanics

Fully specified for the opening arc. All numbers can be tuned through the pace runner. Later arcs follow the framework in `progression-map.md` and are improvised within it.

## Board

- Axial hex coordinates. A cell's ring is its hex distance from (0,0).
- **Opening**: open cells at (0,0), (1,0), (0,1) and (1,−1). Every other cell up to the current arc's radius is a wall. Cells beyond that radius are dark.
- **Shale** sits at (−1,1), bordering (0,0) and (0,1). The two ring-1 **Basalts** sit at (−1,0), with `Pressure ×2`, and at (0,−1).
- **Flint** (which opens Roadie) sits at (0,−2), with `Only Arm damage`. It borders Basalt (0,−1) and no opening cell. The **marked Schist** (which opens Mixer) sits at (−2,1). The other ten ring-2 cells alternate Flint and Schist going clockwise, starting with Flint at (2,−2).
- Those are Sketch's two modifiers. At most 1 wall in 6 carries one (`src/engine/map.ts` holds the whole map).
- Modules and cables can be freely rearranged in upgrade mode. During flow and breathers, placement is locked.

## Rates (analytic)

The engine computes rates per second and recalculates them whenever the layout changes, never per tick. Time-shaped effects (warm-ups, breather-only effects) are closed-form in session time.

```
oscillator ν/s = base × resonance factor × charge factor × fader multipliers × strongest lift × (1 − pressure)
resonance factor = 1 + R × (1 + 0.5 + 0.25 + …)   // the first satisfied instance gives R, each further instance half the previous
charge factor = 1 + ln(1 + charge/s received)
```

- **Fader multipliers** are the oscillator's own channel, its category's bus and Drive.
- **The stacking cap: lifts never multiply.** A **lift** is what another module's channel gives an oscillator: a Reverb's field (`1 + 0.2 × channel(reverb)`), a shielding Guard Plate's channel, a relieving Filter's channel. An oscillator takes only its strongest lift (the first offered on a tie), never a product, and each lift rides its giver's channel alone, no bus. Why: auto-buy raises every channel and bus about one level each time ν grows by one cost step, so ν stays bounded only while the most an oscillator's ν climbs per level of every fader stays under a level's cost growth, which the Tapers bring down to 1.30. With the cap that climb is its channel, its bus and one lift: 1.1 × 1.05 × 1.1 ≈ 1.27. Lifts multiplied together reached 1.1 × 1.05 × 1.1 × 1.1 × (1.1 × 1.05) ≈ 1.6 and ran away (build log, Chunk 07, Stacking cap); taking the strongest but leaving the Effects bus on the field still climbs 1.1 × 1.05 × 1.155 ≈ 1.33, past 1.30 at the Tapers' cap.
- **What else rides faders stays under the log or off ν.** A modulator's output (its channel, the Modulators bus, a field's lift), a Delay's copy (× its channel and the Effects bus) and each Mult leg reach an oscillator as charge, whose factor is `1 + ln(1 + charge)`: it climbs by a constant amount per level, not a constant ratio, so a field lifting both an oscillator and the modulator feeding it doesn't compound. Arm and copy damage is never ν; it only brings walls down sooner.

## Oscillators (Engineer)

| Type | Arrives | Base ν/s | Pattern | R |
|---|---|---|---|---|
| Sine | Start | 1 | Partners on **two opposite sides**, both Triangles | 1.0 |
| Triangle | Start | 1 | Closes a **triangle**: two adjacent oscillators that also touch each other | 0.75 |
| Square | Engineer Lv 2 | 1.5 | **4 or more** of its 6 sides occupied, by any modules | 1.5 |
| Saw | Engineer Lv 4 | 2 | At the **end of a straight line of 3** oscillators, itself included | 2.0 |
| Release | Engineer Lv 6 | 0 in flow, 6 in breathers | Wakes only during breathers; no pattern | — |

The opening allowance is 2 oscillators. No resonance is possible until the first extra allowance arrives: a third oscillator lets a Sine–Triangle–Triangle close a triangle. A Sine line needs a conquered cell, because the cell opposite (1,0) across (0,0) is a wall. Both facts are deliberate.

## Modulators and cables (Producer)

| Type | Arrives | Output | Reach |
|---|---|---|---|
| Flywheel | Start | 1 charge/s, plus 0.1 per credited hour on Producer habits, up to 3 | 2 cells in a straight line in its facing (rotated in upgrade mode) |
| Pulsewell | Producer Lv 3 | 0.5 charge/s to each target | All 6 neighbours |
| Sequencer | Alongside Producer Lv 9 (30 h) | 4 charge/s to each target | Its whole facing line, out to the arc's edge, stopping at the first wall (in the line, but it takes nothing) |
| Patch cable | Start (1), +1 at Producer Lv 2 and 5 | Carries one modulator's output to one target, replacing its reach | Max length 3, may not cross another cable |

- A modulator's charge can reach an **oscillator** (charge factor), an **Arm** (damage, see below) or a **wall** directly through a Patch. A wall hit directly takes charge as damage at 1:1. That's how the first wall falls before Roadie exists.
- Producer levels alternate: the non-milestone levels give +1 Modulator allowance and +1 cable in turn, starting with a Modulator at Lv 1, and skip the milestone (Lv 3, the Pulsewell). So Lv 1, 4, 6, 8… give +1 Modulator and Lv 2, 5, 7, 9… +1 cable.

## Arms (Roadie)

Roadie opens on first contact with Flint, when a conquest makes an open cell border it.

| Type | Arrives | Effect |
|---|---|---|
| Blade | Roadie Lv 0 | Deals 10 × charge/s received as damage to one bordering wall (rotated to choose) |
| Guard Plate | Roadie Lv 2 | Cancels pressure on its neighbours |

An Arm must sit on a cell that borders a wall. If it doesn't, it does nothing and its Hex detail says `No wall in reach`.

### Modified walls (spec 07 addendum, #79)

- **`Regen ×4` (#82)** sits on the ring-3 Gneiss at (−2,−1). Its regen counts four times: 2 000/s, and 1 000/s with a dealing Maul striking it (the factor applies first, then the Maul's halving, once however many Mauls). An unattacked, wounded one heals at 2 000/s too. It borders the ring-2 Flint (−1,−1) and Schist (−2,0), and the Gneiss (−1,−2) the pace runner takes first, so it is in reach the moment the first Gneiss falls. Hex detail: `Gneiss · Wall · ring 3`, `3e7 / 3e7 HP · regen 2 000/s`, `Regen ×4`. Board: a closing loop engraved in the stone's tone. Encyclopedia, Walls: `Regen ×4 · its regen counts four times`, from the first time a wall carrying it is inside the arc (Demo). Modifiers are data (`map.ts`, a regen and a pressure factor per modifier) that the rates and the wall step read.
- **`No damage from beside it` (#83)** sits on the ring-3 Gneiss at (−3,1). Arms deal it nothing (an Arm is always beside what it strikes, so a fed Blade or Maul facing it reads `0.0/s`, and a Maul halves its regen only where it deals), and nor does a cable leg whose jack borders it (an Inverter from beside reads `Inverter → Gneiss · 0.0/s`). Legs from farther away (a Patch at 1×, an Inverter at 5×, up to 3 cells) and a Delay's copy land in full; a Pulse beside it still strikes its other walls. It borders the Mixer's Schist (−2,1), which Demo owns, and the Obsidian (−3,0); the Shale (−1,1) is two cells off, so an Inverter there or a Delay there facing NW (copying a modulator on (0,1)) reaches it. It doesn't border (−2,−1), and (−3,2) beside it is left plain so `No cables` can't sit next to it and refuse its Inverter. Hex detail: `Gneiss · Wall · ring 3`, `3e7 / 3e7 HP · regen 500.0/s`, `No damage from beside it`. Board: a cross between two bars, engraved in the stone's tone. Encyclopedia, Walls: `No damage from beside it · Arms and cables from beside it deal it nothing`, on first sight (Demo). The rule is modifier data (`besideDeals` in `map.ts`) the rates read.
- **`No cables` (#84)** sits on the ring-3 Gneiss at (2,−3). No cable leg may end on it or on a cell bordering it while it stands inside the arc: a Patch, Mult leg, Inverter or re-aim onto any of those cells reads `No cable ends beside this wall.`, and a saved cable the rule refuses is dropped on load. Reach, Delay copies and a Striker's adjacency feed still work. No Demo-owned cell borders it at first: the ring-2 Schist (1,−2) and Flint (2,−2) beside it are its way in, both bordered by opening cells, and the Schist then holds its Arm, with the opening cells (1,−1), (0,−1) and the Flint (0,−2) around it as feeders. It is two cells from (3,−2), so the `Twinned` pair keeps the Pulse cell (2,−1) and its cables; it is nowhere near (−3,1)'s Inverter. Hex detail: `Gneiss · Wall · ring 3`, `3e7 / 3e7 HP · regen 500.0/s`, `No cables`. Board: a cord cut through, its two ends held apart, engraved in the stone's tone. Encyclopedia, Walls: `No cables · no cable may end on it or beside it`, on first sight (Demo). The rule is modifier data (`cableEndsBeside` in `map.ts`) the cable rules read.
- **`Twinned` (#85)** sits on the touching ring-3 Gneisses at (3,−2) and (3,−1). The two share one HP pool, 6e7, the sum of both, held under (3,−2). Damage to either comes off the pool; the pool regenerates by each wall's 500/s, but only from a wall that took no damage that second, so a Blade on one nets against the other's 500/s and a Pulse striking both stops the pool's regen entirely. Each wall keeps its own pressure, and a Maul or a Filter acts on the wall it faces. When the pool empties both cells are conquered at once, one conquest in the session's tally. No Demo-owned cell borders them at first: the ring-2 Schist (2,−1), bordered by the opening cells (1,−1) and (1,0), borders both and is their way in, and then holds the Pulse. The Flint (2,−2) beside (3,−2) sits beside `No cables`, so no Patch reaches an Arm there. Hex detail: `Gneiss · Wall · ring 3`, `6e7 / 6e7 HP shared · regen 1 000/s`, `Twinned with Gneiss (3,-1)` (or `(3,-2)` from the other). Board: two rings touching, engraved in the stone's tone, on each slab, and the edge the pair shares engraved while both stand. Encyclopedia, Walls: `Twinned · two touching walls share one HP pool and fall together`, on first sight (Demo). The rule is modifier data (`pooled` in `map.ts`, read through `twinOf`/`poolCells`) the rates, the wall step and the save reader read. With it the map holds 14 modified walls of 87, the 1-in-6 cap.
- **Ring 5 is plain.** To keep the cap (at most 1 wall in 6, 14 of 87) with the addendum's five new modified walls, every ring-5 modifier was cleared in #82: the Corundums at (−2,−3) and (2,3) (`Pressure ×2`) and (5,−4) and (−5,4) (`Only Arm damage`). The addendum assumed 10 modified walls; the map had 13. Chunk 08 re-authors the late modifiers. Rings 1–3 end at 10 once #83–#85 land; ring 4's four slots carry Record's rules (#99, #100).

## Walls

| Wall | Band | HP | Regen /s | Pressure on bordering modules |
|---|---|---|---|---|
| Shale | ring 1 | 600 | 0.1 | 5% |
| Basalt | ring 1 | 6e3 | 1 | 8% |
| Flint | ring 1–2 | 6e4 | 10 | 10% |
| Schist | ring 2 | 3e6 | 15 | 12% |
| Gneiss | ring 2–3 | 3e7 | 500 | 15% |
| Obsidian | ring 3 | 2.2e7 | 2e5 | 20% |
| Granite | ring 3–4 | 1e18 | 1e13 | 25% |
| Quartz | ring 4 | 1e150 | 1e145 | 30% |
| Corundum | ring 4–5 | 1e280 | 1e275 | 40% |

- Gneiss and Obsidian were tuned by the pace runner in chunk 07 (issue #77), from 3e7 / 2e3 and 1e9 / 5e4. Demo eras end every 2.5–3.3 h and each prestige zeroes the faders that feed a fight, so a Demo wall has to fall inside one era's fight. Obsidian's HP is now below Gneiss's: its regen is what makes it the harder wall, beyond a Blade's reach until the Maul (25×, halving the regen to 1e5) arrives. Its regen was retuned from 1e4 to 2e5 in the spec 07 addendum (issue #86): the Maul's earlier arrival (Roadie Lv 5) and the cells the four modified walls add had brought the fall forward to 38.3 h, and 2e5 puts it back at 56.7 h. The fall moves in steps, not smoothly, since the runner fights only once a layout nets past the regen: 2e4–8e4 fall at 48.3 h, 1.2e5 at 55.0 h, 2e5–2.2e5 at 56.7 h, 2.3e5–3.5e5 at 60.8 h. HP barely matters (1e8 at 1e4 regen: 42.5 h), so it stays 2.2e7. Tuned under chunk 06's prestige rule.
- Granite, Quartz and Corundum were tuned by the pace runner in chunk 08 (issue #104), from 1e11 / 3e6, 1e13 / 2e8 and 1e16 / 1e11, which fell at 68.6, 73.3 and 78.3 h. **Granite's regen sets the Record gate.** While no layout nets past it, the player lays out for ν and holds one era (56.7 h on); the era ends one visit after the first fight starts, and its Arete (2 842 at 1e13) buys master faders that lift damage by over a hundred orders of magnitude within a few hours. Quartz and Corundum then fall within 6 h of Granite, so their numbers only need to stay out of reach until that jump: at 1e60 / 1e55 and 1e100 / 1e95 they fell within 2 h of Granite; 1e150 / 1e145 and 1e280 / 1e275 spread them to 5 h and 6 h. Granite's regen against the first Corundum, full runs: 3e12 → 121.7 h, **1e13 → 135.8 h**, 2e13 → 149.2 h, 3e13 → 155.8 h. Granite's HP is set at 1e18 (1e5 × its regen, as before). Corundum stays the hardest wall. Tuned under the current prestige rule (#87); the numbers are a measure of the Arete jump, not of a fight, and #87's answer (or #110's) will move them.

- Damage and regen apply only during flow and breathers. Nothing happens to a wall in upgrade mode.
- Pressure from several walls on one module stacks additively, capped at 60%.
- A conquered wall leaves an open, empty cell, owned for life.
- In Sketch, the Goal points at the next wall in authored order.

## Console

- **Channel faders**: one per type the player has. Each level multiplies that type's output (ν for oscillators, charge for modulators, damage for Arms) by ×1.1.
- **Bus faders**: one per category. Each level multiplies the whole category by ×1.05.
- Tuned by the pace runner (issue #64): channel ×1.25 and bus ×1.1 made era ν grow faster than the square of the era's hours, so Arete per hour (`sqrt` of era ν) never stopped rising and no second era ended; with the Guard Plate's fader stacked on an oscillator's own, ν diverged within hours. At ×1.1 and ×1.05 an era's growth settles under that, and an era ends soon after its first Arete.
- Cost is `base × 1.6^level`. Channel bases: Sine 10, Triangle 15, Flywheel 25, Square 200, Saw 1 500, Release 10 000, Pulsewell 2 000, Blade 500, Guard Plate 3 000, Striker 8 000, Pulse 20 000, Maul 60 000, Lance 4e6, Reverb 5 000, Delay 20 000, Filter 20 000, Formant 40 000, Noise 300 000, Sequencer 5 000 000, Supersaw 1e7. Bus bases: 5 000 for each category, Effects included (it shows once Mixer opens, between Modulators and Arms).
- The Reverb's fader: each level multiplies the field's extra lift (0.2) by ×1.1, so level 1 lifts ×1.22. The Effects bus doesn't reach the field (the stacking cap, Rates).
- The Release's fader raises its breather ν only; its flow ν stays 0.
- The Guard Plate's fader: each level multiplies the ν of the oscillators an active Plate shields (beside it, and pressed by a wall but for the Plate) by ×1.1. That multiplier is a lift: a shielded oscillator takes the strongest guarding neighbour's, and only when it beats any other lift on it (the stacking cap, Rates), never a product.
- The console appears the first time any fader is affordable. Click buys +1; shift-click buys the most affordable.

## Prestige

- Available once the era's ν reaches 1e6.
- Arete gained = `floor(sqrt(era ν / 1e6))`.
- The master section (Arete): faders that make channel and bus costs grow more slowly, and one fader that multiplies all ν. The builder authors 3–5 master faders. Shown from the first prestige on; levels survive every prestige. Three are authored:
  - **Channel Taper** (`channel growth −0.03`): each level takes 0.03 off the channel faders' growth, 1.6 down to 1.30 (cap: level 10). The reduced growth applies over the whole curve, `base × g^level`, so a level lowers every channel fader's next cost at once.
  - **Bus Taper** (`bus growth −0.03`): the same for the bus faders.
  - **Drive** (`oscillator ν ×1.5`): each level multiplies all oscillator ν, flow and breather, by ×1.5. Uncapped.
  - Each costs `level + 1` Arete. Click buys +1; shift-click buys the most affordable. A capped fader reads `max` in place of its cost.
- It resets ν and fader levels only (ADR-0093). The first prestige also moves the arc from Sketch into Demo (see Demo).

## Sessions and breathers

- Flow presets are 25, 50 and 90 minutes, plus custom (10–180). Pause is allowed.
- Every session needs a habit (a name plus its class), which can be created inline. Only open classes can be chosen.
- Away time is reconciled by the existing trust accounting and honesty report (ADR-0019).
- A session with at least 10 credited minutes banks a breather. At most one is held, and a newer one replaces it. Starting a flow session does not consume it.
- Breather length is credited time ÷ 5, from a 5-minute minimum to a 15-minute maximum. During it the board runs ×2 and breather oscillators wake. Walls take double damage, and their regen doesn't double. It pays out only if completed, and its result appears the next time the app is opened.

## Demo

Chunk 07 (`docs/spec/07-demo.md`, issue #66). What ships, and what was improvised within the framework.

- **Demo begins at the first prestige.** The prestige sets the arc from Sketch to Demo; a later prestige leaves it alone. The max radius becomes 3, so ring 3's Gneiss and Obsidian walls stand on the map with their kind, HP and modifiers, and press on the ring-2 cells bordering them. Rings 4–5 stay dark. The prestige's one recompute covers the new pressure. The arc is the one exception to "a prestige leaves the board as it was": placements, facings, cables, open cells and wall HP stay.
- A save with a prestige whose arc still reads Sketch (a chunk-06 save) loads in Demo.
- **The Demo Goal**: `Prestige` when available, then `Conquer Gneiss` (any Gneiss cell open), then `Conquer Obsidian` (any Obsidian cell open), then blank. The Sketch list is unchanged.
- **Auto (console auto-buy, #76).** From Demo on, an `Auto` toggle heads the console's channel row; in Sketch it is absent and `setAutoBuy` is refused. It is off until turned on, and saved (`console.autoBuy`; absent reads off). The action is accepted in any mode, as a preference. With it on, one auto-buy run (`autoBuy`, `console.ts`) buys the cheapest affordable channel or bus fader, ties in console order, a level at a time, until none is affordable, and then the rates are recomputed once (never, when nothing was bought). It never buys a master fader. A run happens inside `apply` at each entry into upgrade mode: a session's end, a breather ended early, a completed breather's result dismissed (a breather completes inside `advance`, which never buys), a prestige (which leaves no ν, so it buys nothing in practice), and turning Auto on in upgrade mode. Turned on in flow, it buys nothing until the session ends. Manual clicks keep working. The Encyclopedia's Prestige entry carries its console line.

### Cross-category oscillators (Engineer)

| Type | Arrives | Base ν/s | Pattern | R | Channel base |
|---|---|---|---|---|---|
| Formant | Alongside Engineer Lv 5's Oscillator (8 h on the class) | 3 | **One neighbour holds an Effect**, and a **cable leg ends on it** (a Patch, or either Mult leg). Plain reach and a Delay's copy don't count | 2.5 | 4e4 |
| Noise | Alongside Engineer Lv 6's Release (12 h on the class) | 4 | **Two neighbours that border each other**, one holding an **Arm** and the other a **modulator**, either way round | 3.0 | 3e5 |

- All numbers are improvised (issue #75). The arrivals were Lv 7 and Lv 8 until the chunk 07 review moved them, so both land before the Obsidian falls (the progression map puts cross-category resonance in Demo); no grant moved.
- Pattern data grew two fields, both read by the matcher and never by the type: a partner rule per path (Noise's Arm cell and modulator cell), and `cabled` (Formant). Without the cable a Formant has no instance at all; with it, each bordering Effect is one instance (two Effects: ×1 + 2.5 + 1.25).
- A Guard Plate counts as an Arm partner for Noise, and a Reverb is never a modulator partner.
- Resonance outlines join the oscillator and its partners as for every other type. The Hex detail reads `Resonating ×1 · beside Reverb` / `Not resonating · needs an Effect beside it and a cable in`, and `Resonating ×1 · between Blade–Flywheel` / `Not resonating · needs a touching Arm and modulator beside it`.

### Cables (Producer)

| Type | Arrives | Carries | Rules |
|---|---|---|---|
| Mult | Alongside Producer Lv 6's Modulator | 0.6 × the modulator's output on each of two legs, delivered like a Patch (charge to an oscillator or a striking Arm, damage at 1:1 to a wall) | One cable allowance. Each leg obeys the cable rules (length 3, no crossing another cable, no dark cell, no `Only Arm damage` wall). The two legs share a jack and never count as crossing each other. Both legs on one cell is refused. Replaces the modulator's reach, like a Patch |
| Inverter | Alongside Producer Lv 5's cable (8 h on the class; Lv 7's until the chunk 07 review moved it inside Demo) | 5 × the modulator's output as damage to the wall it ends on, and nothing else (no charge) | One cable allowance, one leg, the usual cable rules. It ends only on a wall (`An Inverter ends on a wall.`), for a patch, a re-aim and a saved cable alike, and an `Only Arm damage` wall refuses it like any cable. Replaces the modulator's reach, like a Patch |

- The board draws an Inverter as a Patch's cord with its own jack glyph: the schematic inverter (a small triangle and bubble) just out of the jack, pointing down the cord, in the cord's hue. Its Hex detail reads `2.7 charge/s · Inverter → Shale · 13.5/s`.
- Either leg is re-aimed on its own (its own plug); unplugging removes both.
- **Grants alongside a level.** A class level can bring a type or a cable type *alongside* its own grant (+1 allowance, or a type). New arrivals never take a level's place, so the ladder doesn't shift and a save at a high level never loses allowance it has placed. The Mult is the first; later Demo types use the same form.

### Effects (Mixer)

Mixer opens when a conquest makes the marked Schist an open cell, which can be in Sketch, a few hours before Demo itself. A save with it already open loads with Mixer open. Effects make neither ν nor charge, work on any open cell (no wall needed), and count as a module for any-module patterns (Square). An Effect placed while Mixer isn't open is dropped on load.

| Type | Arrives | Effect |
|---|---|---|
| Reverb | Mixer Lv 0 | No facing. Lifts every oscillator, modulator and striking Arm among its 6 neighbours (its **field**) by `1 + 0.2 × channel(reverb)`, ×1.2 at level 0; the Effects bus doesn't reach it (the stacking cap) |
| Delay | Mixer Lv 2 | Faced, turned in upgrade mode. When the cell behind it (opposite its facing) holds a modulator, the cell 2 steps ahead gets a **copy**: that modulator's full output (after faders and field) × `channel(delay) × bus(effect)`, on top of its own reach or cable |
| Filter | Mixer Lv 4 | Faces one bordering cell. When it's a wall, that wall presses on no module: its pressure leaves every bordering module's sum (the rest still add up and are capped at 60%), and its `pressed` count reads 0. `Pressure ×2` is cancelled outright. Facing anything else it does nothing (`No wall in reach`) |
| Chorus | Mixer Lv 8, alongside its Effect (Record, #98) | No facing, no fader, no lift: geometry only. For the own pattern of each oscillator bordering it, its cell counts as holding a copy of that oscillator, read through the partner rule (a Triangle or a Saw counts it as an oscillator; a Sine, which asks for Triangles, gets nothing from it). For every other rule it stays an Effect: a Formant still partners it, a Square counts it as a side, and an oscillator not bordering it (a Saw whose line ends on it) sees an Effect |

- **Ladder (improvised):** Lv 0 the Reverb and 1 Effect allowance, Lv 1 +1 Effect, Lv 2 the Delay, Lv 3 +1, Lv 4 the Filter, then +1 Effect each; the Chorus arrives alongside Lv 8's.
- **The Chorus** goes through the matcher's override point (`resonance.ts`, `overrideFor`): for an oscillator bordering it, the cell is read as the board holds it when the partner rule admits that (so the Chorus as an Effect), and otherwise as a copy of the oscillator. A partner standing in reads `{ module: <the copy>, holds: "chorus" }`. Its rate counts the bordering oscillators closed through a copy; the Hex detail reads `Chorus · closes 2 patterns` (idle: `Closes no pattern beside it`), and an oscillator's shape names the Chorus (`closes Chorus–Sine`). A resonance closed through it outlines the Chorus's cell with its members. Encyclopedia, Effects: `Chorus · each oscillator beside it counts it as one of its own type`, once it arrives.
- **A Delay's copy** is a delivery like a Patch leg: charge to an oscillator or a striking Arm, damage at 1:1 to a wall (none to an `Only Arm damage` wall), wasted on an empty or dark cell. Copies are never sources: only a placed modulator behind a Delay is copied, so a Delay behind a Delay copies nothing. With no modulator behind, the Delay is idle (`No modulator behind`). The board draws a dotted Effect-hue line from the source to the landing cell while it copies; the Hex detail reads `Delay · 1.0 charge/s → Triangle` (a wall by name, `Open cell`, or `Dark cell`).
- **The Filter's fader** (channel base 2e4): each oscillator a Filter relieves (one bordering the wall it faces) has its ν × `channel(filter)`, the strongest relieving Filter's, never a product. The channel alone: the Effects bus doesn't reach it (as the Guard Plate's shielding ignores the Arms bus). What a Filter relieves doesn't look at Guard Plates. Its channel is a lift, so an oscillator both shielded and relieved (or also in a field) takes only the strongest of them (the stacking cap, Rates). Wall HP, regen and modifier are never touched. The wall's Hex detail reads `Pressure 16% · filtered`; the Filter's reads `Filter · Basalt · 1 relieved`. The board draws the edge the Filter shares with its wall in the Effect hue, always (it's state, not a selection).
- The lift multiplies an oscillator's ν (its lift leg, flow and breather, when it is the strongest on it), a modulator's output before its deliveries (so reach, Patches, each Mult leg's 0.6 share and wall damage all see it), and a striking Arm's damage. A guarding Arm, a wall, an empty cell and another Effect are never lifted.
- A module in two fields takes the strongest lift, never a product (as every lift, the stacking cap). The Hex detail's legs line names the winner, `×1.33 Guard Plate lift (strongest of 2)`, and the Effects entry reads `Lifts never stack · a module takes its strongest`.
- The rates compute fields first, then modulators × lift, then the Delays' copies, then Arms, then oscillators.

### Arms (Roadie)

| Type | Arrives | Effect |
|---|---|---|
| Striker | Alongside Roadie Lv 3's Arm | Faced. Deals 6 × charge to the wall it faces, where charge is what it receives (reach, Patch, Mult leg) plus the full output of every modulator bordering it |
| Pulse | Alongside Roadie Lv 4's Arm | No facing. Deals 3 × charge received to every wall it borders, each |
| Maul | Alongside Roadie Lv 5's Arm | Faced. Deals 25 × charge received to the wall it faces and, while it deals damage, halves that wall's regen |
| Lance | Alongside Roadie Lv 9's Arm | Faced. Deals 8 × charge received to the wall it faces and, when the cell directly behind it in the same line is a wall, the same to that one |

- The Maul's halving is per wall, not per Maul: two Mauls on one wall halve its regen once (½, never ¼), and a Maul dealing 0 (unfed, or facing an open cell) halves nothing. The wall's rate carries the halved regen, so its `net`, conquest timing in `advance` and the breather's 2× damage all read it; a wall the Maul stops striking regenerates at its full rate again. Channel base 60 000 (improvised).
- Hex detail: `Maul · Arm · facing NW`, `1.4 charge/s received`, `Maul · 35.0/s → Basalt · regen ÷2`; the wall's own readout shows the halved regen (`… HP · regen 0.5/s`).
- The Lance's pierce (#97, `pierce` on its strike) runs along the line from the Lance through the wall it strikes: the wall behind is `struck + (struck − Lance)`, read from the struck cell, not the facing. A dark cell or an open one behind ends it; an open faced cell strikes nothing, whatever stands beyond. Each struck wall is judged on its own (`armDeals` in `rates.ts`): an `Only Arm damage` wall behind takes the hit; a `No damage from beside it` wall behind takes nothing, since Arms deal it nothing, though it stands two cells off. Both walls' rates carry the damage, so their `net` and conquest timing in `advance` read it. Channel base 4e6.
- Hex detail: `Lance · Arm · facing NW`, `1.4 charge/s received`, `Lance · 11.2/s → Basalt, Schist` (the damage each wall takes, the walls by name, faced then behind; `→ Basalt` alone with no wall behind). While it is inspected, each struck wall wears an outline in the Arm hue; nothing draws otherwise. Encyclopedia, Arms: `Lance · 8 × charge received to the wall it faces and the wall behind it`, on arrival. The pace runner weighs it at 8 × the targets it strikes (two where the wall behind is a target too).

- The Striker's adjacency feed needs no reach or cable and takes nothing from the modulator: its reach or cable still delivers in full. A modulator patched into a Striker it borders counts twice, once fed and once delivered.
- Both work only from a cell bordering a wall, like every Arm. Away from one (or, for the Striker, facing an open cell) the Hex detail reads `No wall in reach` and they deal nothing.
- Each has a channel fader (bases 8 000 and 20 000, improvised); its channel, the Arms bus and Reverb multiply its damage.
- Hex detail: `Striker · Arm · facing NW`, `1.4 charge/s received`, then the effect line `Striker · 8.4/s → Basalt`. A Pulse striking several walls reads the damage to each: `Pulse · 4.2/s → 4 walls`. The Blade's effect line now reads the same way (`Blade · 14.0/s → Basalt`).
- An Arm's strike is a capability on its catalogue row (damage per charge, the walls it strikes: faced or bordering, and an optional adjacency feed), so the rates, the Hex detail and the pace runner branch on the role, never the type.

## Record

Chunk 08 (`docs/spec/08-record.md`, issue #90). What ships, and what was improvised within the framework.

### Sync (Producer, #93)

| Type | Arrives | Carries | Rules |
|---|---|---|---|
| Sync | Alongside Producer Lv 8's Modulator (23 h on the class) with 1 Sync allowance; +1 alongside Lv 10's (38 h) | Nothing: no charge, no damage | From an oscillator to another oscillator (`A Sync joins two oscillators.`), never between two that already touch (`Those two already touch.`), one per source oscillator (`That oscillator already has a Sync.`). The usual cable rules: length 3, no crossing another cable (either way), no dark cell. Draws from its own allowance (`Sync allowance is full.`), never the cable allowance |

- **The adjacency rule.** For the source oscillator's own pattern only, a step from the source in the direction the Sync leaves it lands on the far oscillator instead of the real neighbour. That direction is the one whose neighbour lies closest in angle to the line from source to far end (the first cell the straight line enters); a line through a hex corner ties two, and the tie goes in direction order (NE, SE, S, SW, NW, N). Steps from any other cell, and every other oscillator's pattern, see the real board. A Triangle beside the source resonates exactly as it would without the Sync.
- Every rule is on the `sync` row of `CABLE_KINDS` (`from: oscillator`, `endsOn: oscillator`, `cabled: false`, `pool: sync`, share 0, damage 0, no charge), never on the type's name. The touching and oscillator-end rules sit with the shape rules, so a re-aim is held to them too.
- A Sync never satisfies a Formant's `cabled`, and never counts against the cable allowance anywhere: the tray, `Ready`, the save reader.
- Moving, swapping or removing the source unplugs it. When its far cell empties it stays in place and does nothing; its Hex detail reads `No oscillator at the far end`. On reload such a Sync is dropped (the save reader runs the live patch rules, and a Sync with no oscillator at its far end is refused).
- **On the board:** a cord in the oscillator hue (the source's category), with its own jack glyph (two bars across the cord, an equals sign laid across it, just out of the jack), and no beads in flow (it carries nothing). An instance closed through a Sync draws its outline as the two hex loops joined along the cord. The source's Hex detail adds `Sync → Triangle (-2,2)`. The tray's cable group gains a `1 Sync cable` entry on its own count, and the `cables` Encyclopedia entry a Sync line on arrival.

### The Corundum burst (#102)

- **One fact.** `grantsOf` reads "any Corundum cell open" (`burstOpen` in `levels.ts`, through `kindOpen`) as a conquest grant: per open class, its `BURST` row. A boolean, never a count, so a second Corundum adds nothing; derived, never stored, so a save with a Corundum open loads with it (the save reader reads the loaded board, not the opening one). Its arrivals sort after every threshold, in class order.

| Class | The burst brings |
|---|---|
| Engineer | +1 Oscillator, Unison (#103) |
| Producer | +1 Modulator, the Clock (#103) |
| Mixer | +1 Effect, the Looper |
| Roadie | +1 Arm, the Ram |

| Type | Rules |
|---|---|
| Ram (Arm) | Faced. 60 × charge received to the wall it faces; while it deals damage, that wall regenerates nothing (`regen: "none"` on its strike; the Maul's is `"half"`). Several Rams stop it once; a stop beats a Maul's halving (a wall's regen mode is `none`, `half` or `full`). Channel base 1e10 |
| Looper (Effect) | Faced, ring-1 field. Every placed modulator among its 6 neighbours is copied onto the cell 2 steps ahead, × its channel × the Effects bus, under the Delay's copy rules (charge to an oscillator or striking Arm, damage at 1:1 to a wall that takes a copy). Copies are never sources. It offers no lift (role `loop`, not `field`), so the stacking cap is untouched. Channel base 1e10 |

- Hex detail: `Ram · 30.0/s → Corundum · regen stopped`; `Looper · 3 copied → Triangle`, idle `Looper · Effect · facing SE` / `No modulator beside it`. While a Looper is selected or inspected, its field wears the Reverb's dashed outline and its landing cell a solid one; nothing draws otherwise.
- Encyclopedia: a `Ram` and a `Looper` entry, revealed by their arrival, so at the same commit. Every unread entry in the list carries the door's quiet dot.
- Pace: a `Burst` probe, and `gate:corundum` now reads the first Corundum. The two types' first-placement probes target `after the burst`.

### Unison and the Clock (#103)

| Type | Rules |
|---|---|
| Unison (Oscillator) | Base 20. One instance per **distinct oscillator type** among its 6 neighbours and its Sync partners (`distinct: "type"` on its pattern: the matcher groups the partners it finds by type), R 2 with the usual halving, so one type ×3, two ×4, three ×4.5. Channel base 1e10 |
| Clock (Modulator) | No facing. 10 charge/s, full, to every oscillator at either end of a Sync anywhere on the board (`syncEnds` on its reach), once each, so an oscillator ending two Syncs takes it once. A Sync end holding no oscillator takes nothing. Patched, its cable replaces those deliveries. Channel base 1e10 |

- **Unison's Sync partners** are the matcher's override (`syncs: "partners"` on its pattern; review of #90): the oscillator at the far end of every Sync from it or to it counts as one more partner, beside its 6 neighbours. The neighbour a Sync leaves through still counts. A Chorus beside it counts as a Unison (#98), so one more type unless a real Unison already borders it.
- Hex detail: `Resonating ×2 · with Sine, Saw` (each type once, in the order found) / `Not resonating · needs an oscillator beside it or on a Sync`; `Clock · 10.0 charge/s → 2 Sync ends` / `→ no Sync end`. A picked Clock outlines every Sync end it charges as its reach.
- Encyclopedia: a `Unison` and a `Clock` entry, revealed with the burst. Glyphs: three in-step sines stacked; a clock face between two ticks.
- **Stacking cap:** neither offers a lift. `stack-cap.test.ts` adds the worst Record stack (a Supersaw closed through a Sync, beside a Chorus, fed by a Sequencer and a Clock, in a Reverb's field): it still climbs less per level of every fader than a level costs at both Tapers' cap.

### Breather oscillators (Engineer, issue #94)

| Type | Arrives | Base ν/s | Pattern (breathers only) | R | Channel base |
|---|---|---|---|---|---|
| Drone | Alongside Engineer Lv 8's Oscillator (23 h on the class) | 1 in flow, 4 in breathers | Partners on **two opposite sides**, both breather oscillators | 5 | 5e5 |
| Pad | Alongside Engineer Lv 9's Oscillator (30 h on the class) | 0 in flow, 8 in breathers | **3 or more** of its 6 sides hold breather oscillators (the Square's threshold: one instance at most) | 6 | 2e6 |

- A **breather oscillator** (Release, Drone, Pad) is a catalogue flag. The `breather` partner rule admits any of them, read from the flag, never a type list.
- A pattern marked `when: "breather"` resonates only in the breather product. Each `OscillatorRate` carries `resonance` (flow) and `breatherResonance`; a breather-only pattern gives ×1 in flow. `rate` uses the first and `breatherRate` the second, so `total` never sees the resonance and `breatherTotal` (2 × Σ `breatherRate`) does. A Drone between two Releases reads ×1 in flow and ×6 in breathers.
- **Faders:** a breather oscillator's channel fader raises its breather ν only. In flow it rides the Oscillators bus and Drive alone (`faders`), in breathers its channel too. The Release never showed the difference, because its flow base is 0.
- The breather result pays `breatherTotal × length`, so it pays the breather resonance.
- **Board:** a breather-only resonance's outline draws and pulses only in a breather. The shell draws no board during a breather (the player steps away), so on today's screens the outline is never on screen: calm by default. `Resonances` takes a `breather` flag for any later surface that shows the board then.
- **Hex detail** (flow and upgrade mode, the only modes with a board): the effect line reads `Wakes in breathers · ×6.0 when it resonates`, with the live breather factor while it resonates and one instance's (1 + R) otherwise. The legs line has no resonance leg, since flow resonance is ×1.
- The pace runner treats them as any oscillator. Its breather layout heuristic belongs to the Record pace ticket.

### Supersaw (Engineer, #95)

| Type | Arrives | Base ν/s | Pattern | R | Channel base |
|---|---|---|---|---|---|
| Supersaw | Alongside Engineer Lv 10's Oscillator (38 h on the class) | 8 | At the **end of a straight line of 4** oscillators, itself included (the next three cells in one direction). A Sync from it may stand in for the first step | 4.0 | 1e7 |

- All numbers are improvised. Its row is the Saw's pattern one step longer (`paths: [[0], [0, 0], [0, 0, 0]]`, no `atLeast`), so a line of 3 gives nothing.
- **Through a Sync:** the Sync's adjacency rule (#93) replaces the step from the Supersaw itself, in the direction the Sync leaves it. The line's second and third cells then run on from the far oscillator in that same direction, on the real board; they are not the cells beside the Supersaw. So `Ss ~~~~ A ─ B ─ C` resonates when A, B and C line up beyond the far end, whatever lies between the Supersaw and A. Every partner past the cord carries `via`, so the outline is the Supersaw's hex loop and the line's loop joined along the cord.
- Hex detail: `Resonating ×1 · ends Release–Sine–Triangle` / `Not resonating · needs three oscillators in a line from it`, plus the source's `Sync → …` line when it has one. Encyclopedia: a `Supersaw` entry on arrival (`Base · 8 ν/s`, `Pattern · oscillators on the next three cells in one direction · a Sync from it may stand in for the first step`, `R · 4`, `Engineer Lv 10`: one effect line). Glyph: three sawteeth, each doubled by a second ramp just behind it.
- It gives no lift, so the stacking cap is untouched; it rides resonance, channel and bus like any oscillator.

### Arms retarget (#101)

- From Record on (`recordArc(board)`), a striking Arm with a facing (Blade, Striker, Maul, Lance, and later the Ram) whose faced cell isn't a wall it can damage strikes instead the bordering wall it can damage with the fewest HP left (`wallHp`, so a Twinned wall reads its pool). Ties go clockwise from its facing. With no such wall, nothing changes. "Can damage" is `armDeals`, the strike's own rule, so `No damage from beside it` (and any later rule that refuses an Arm) refuses the retarget too. The pick is `aimOf` in `rates.ts`.
- The pick is made in `computeBoardRates`, so the target moves only on a recompute (a layout change, a conquest, a session's end, a load). The facing in state is never written; `StrikeRate` gains `retargeted`.
- Every strike rule follows the target: a Maul halves the struck wall's regen, and a Lance pierces from the struck wall along the line from the Arm through it. The Pulse (bordering walls) and the Guard Plate are unaffected.
- **On the board:** the pointer stays on the facing; a thin Arm-hue mark on the edge shared with the struck wall shows the target, always drawn and static (like a Filter's mark). Hex detail: `Blade · 14.0/s → Flint · weakest beside it`. The `arms` Encyclopedia entry gains `Facing nothing · strikes the weakest wall beside it` when Record begins.

### Outer-wall modifiers I (#99)

Ring 4's modified walls carry Record's rules, and ring 5 carries none. #99 cleared ring 4's four Demo-era modifiers ((−2,−2) and (−2,4) `Only Arm damage`, (3,−4) and (3,1) `Pressure ×2`) and placed two; #100 places the other two (`One source counts` on a ring-4 Corundum), so the map ends at 14 of 87 again.

- **`Only Pulse damage`** sits on the ring-4 Granite at (1,3). Only a strike aimed at every bordering wall (a Pulse's, `walls: bordering` on the Strike row) damages it. A Blade, a Maul, a Lance or a Striker facing it deals `0.0/s`, a Patch into it is allowed but deals nothing (`Patch → Granite · 0.0/s`), and a Delay's copy landing on it deals nothing. The ring-3 Gneiss (1,2) beside it holds the Pulse, which also strikes the plain Quartz (2,2). Hex detail: `Granite · Wall · ring 4`, `1e18 / 1e18 HP · regen 1e13/s`, `Only Pulse damage`. Board: rays from a point, engraved in the stone's tone. Encyclopedia, Walls: `Only Pulse damage · only a Pulse's strike damages it`, on first sight (Record). The rule is modifier data (`delivered: false`, `strikes: "bordering"` in `map.ts`) that `takesDelivered` and `armDeals` read.
- **`Only in breathers`** sits on the ring-4 Quartz at (−4,2). It takes damage only during a breather and regenerates always. In flow its rate reads no damage and `net` −regen, so it only heals; its `WallRate` carries what it would take as `breatherDamage`, and the breather's wall step (`scaledWalls` at 2×) fights it with that. A Maul's halving and a Ram's stop need damage dealt, so they hold in a breather and never in flow: the `WallRate` carries the breather's regen, halved or stopped, as `breatherRegen`, which `scaledWalls` uses, and in flow the Arm's `halves`/`stops` read false, so its Hex detail claims nothing (review of #90). The ring-3 Gneiss (−3,2) beside it holds the Arm. Hex detail: `Quartz · Wall · ring 4`, `1e150 / 1e150 HP · regen 1e145/s`, `Only in breathers`, and once something strikes it `In breathers · taking 28.0/s` (the breather's 2×) in place of `Taking …/s`. Board: a crescent, engraved in the stone's tone. Encyclopedia, Walls: `Only in breathers · it takes damage only in a breather, and regenerates always`, on first sight (Record). The rule is modifier data (`flow: false` in `map.ts`) the rates read. The pace runner weighs it by its fall in one breather (#104).
- **With a retarget (#101):** both rules are read through `armDeals`, so a faced Arm never retargets onto `Only Pulse damage`, and an `Only in breathers` wall is a valid target whose damage counts only in a breather.

### Outer-wall modifiers II (#100)

The last two of ring 4's four slots. With them the map holds 14 modified walls of 87, the 1-in-6 cap.

- **`One source counts`** sits on the ring-4 Corundum at (−4,0). Each second only its largest single damage source counts: one Arm's strike, one cable leg or one copy (a Delay's, or a Looper's of one modulator: a Looper copying two modulators is two sources). A Lance's pierce into it is one source; a Pulse's strike on it is one. The rates keep damage per source (`WallDamage` holds `{ amount, order, regen }` per source) and sum the counted ones: every source on any other wall, the largest on this one. A tie goes to the earliest placed giver (its index in placement order), so it never depends on the order the rates are built in. A Maul's halving and a Ram's stop ride their source, so on this wall they hold only while that Arm is the source that counts: a Ram out-dealt by a Maul doesn't stop its regen (the Maul halves it), and `ArmRate.stops`/`halves` read false for the Arm that doesn't count. `Only in breathers` scaling and the breather's 2× apply to the counted amount. The ring-3 Obsidian (−3,0) is its one ring-3 neighbour; the ring-4 Granites (−3,−1) and (−4,1) beside it are further stands once they fall. Hex detail: `Corundum · Wall · ring 4`, `1e280 / 1e280 HP · regen 1e275/s`, `One source counts`, and with several sources `Taking 14.0/s · largest of 2` (`WallRate.sources`). Board: one tall bar between two short ones, engraved in the stone's tone. Encyclopedia, Walls: `One source counts · each second it takes only its largest single source of damage`, on first sight (Record). The rule is modifier data (`oneSource` in `map.ts`, read through `oneSourceCounts`).
- **`Pressure reaches 2`** sits on the ring-4 Granite at (−1,−3). Its pressure (25%) also lands at full strength on the cells two off along each straight line through a bordering cell (whatever that cell holds): the Flint (−1,−1) through the Gneiss (−1,−2), the Gneiss (1,−3) through the Obsidian (0,−3), the Granite (−3,−1) through the Quartz (−2,−2). A cell two off but off every line, like the Flint (0,−2), takes nothing from it. The total on a module stays capped at 60%. A Filter facing it cancels both rings (it relieves the far oscillators too, and the wall reads `· filtered`); a Guard Plate bordering a wall shields its neighbours from it as from any pressure, and an oscillator it reaches counts as one the Plate shields. The wall's `Pressure 25% on N modules` counts the far cells. Board: an arrow that skips a gap. Encyclopedia, Walls: `Pressure reaches 2 · its pressure also lands two cells off, in a straight line`, on first sight (Record). The rule is modifier data (`pressureReach: 2`, read through `pressureReachOf`); the rates' `pressingWalls`/`pressedCells` own the geometry.

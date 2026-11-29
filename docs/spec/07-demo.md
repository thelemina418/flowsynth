# 07: Demo (framework)

## Fixed

- Max radius 3.
- Mixer opens when the marked Schist falls. **Effects** arrive, and each acts at a distance or across an area. Starting types: **Delay** (copies a neighbour's output to the cell 2 steps beyond it in a line), **Reverb** (a ring-1 field: ×1.2 on everything in it), **Filter** (cancels the pressure of one facing wall).
- New cables at Producer levels: **Mult** (one output to two targets at 60% each) and **Inverter** (patching into a wall deals ×5 damage).
- New Arms at Roadie levels: **Striker**, **Maul** and **Pulse**, adapted from the earlier combat kit as single-layer Arms.
- **Cross-category resonance patterns** arrive with new oscillator types, e.g. a type that resonates only when it borders an Effect and receives a cable.
- **Automation (granted)**: a console auto-buy toggle that buys the cheapest affordable fader.

## Improvise within

- The new oscillator types and their patterns.
- Further Effects. Each changes geometry, not just numbers.

## Guardrails

- One effect line per type.
- No new currency.
- Nothing produces in upgrade mode.
- No module may buy cells.

## Pace targets

- Obsidian falls at about 55–60h cumulative.
- No flat stretch over 2h.

## Addendum: modified walls (#79)

The first build of Demo left seven stretches over 2 h without a new milestone between the first prestige (10 h) and the Obsidian (49.3 h), and the Delay, Striker, Pulse, Maul and Inverter were never placed. This addendum makes the kit that's already there count, before any new type is added. It was settled in a grilling session on #79.

### What counts as a milestone

The pacing law asks for something new the player does, not something that only arrives. From this addendum on, the pace runner counts these toward the dry-stretch check:

- **A type or cable type when the runner first places it**, not when it arrives. An arrival that's never placed closes no stretch.
- **A class opening.**
- **The first conquest of each wall kind.**
- **The first conquest of a wall carrying each modifier** (`modified:<rule>`).

Arrivals, class Lv 5 and era ends are still printed against their targets, but they don't close a stretch. The window this addendum owns is from the first prestige to the first Obsidian. Sketch's stretches and everything after the Obsidian belong elsewhere (Record is chunk 08).

### Four new modifiers

Each makes one idle piece of the kit the answer to a wall. All four sit on **ring-3 Gneisses**, as authored puzzles placed where ring-2 cells the player owns in Demo can reach them. Ring 2 and every Sketch wall are unchanged. Every Obsidian stays plain, except the existing `Only Arm damage` one at (3,0).

| Copy | Rule | The answer |
|---|---|---|
| `Regen ×4` | Its regen counts four times. | The **Maul**: its halving is what nets against it. A Gneiss reads 2 000/s, and 1 000/s with a Maul striking it. |
| `No damage from beside it` | Arms deal it nothing, and nor does a cable leg from a modulator bordering it. Cable legs from farther away and Delay copies land in full. A Maul beside it deals nothing, so it halves nothing. | The **Inverter** (5× from up to 3 cells away), and a **Delay** copying the same modulator onto it. |
| `No cables` | No cable leg may end on it or on a cell bordering it. Reach, copies and a Striker's adjacency feed still work. A patch or re-aim the rule refuses reads `No cable ends beside this wall.`, and a saved cable it refuses is dropped on load, like any refused cable. | The **Striker**, fed by the modulators that touch it. |
| `Twinned` | Two touching Gneisses share one HP pool, the sum of both. Damage to either comes off the pool. The pool regenerates by each wall's regen, but only from a wall that took no damage that second. Each wall keeps its own pressure, and a Maul or a Filter acts on the wall it faces. When the pool empties, both cells are conquered at once, as one milestone. | The **Pulse**, from a cell bordering both. Two Blades also work, at twice the Arm allowance. |

- Wall readouts (Hex detail):

  ```
  Gneiss · 3.0e7 HP · regen 2.0e3/s
  Regen ×4
  ```
  ```
  Gneiss · 3.0e7 HP · regen 500/s
  No damage from beside it
  ```
  ```
  Gneiss · 6.0e7 HP shared · regen 1.0e3/s
  Twinned with Gneiss (3,-1)
  ```

- The Encyclopedia's walls entry gains one line per modifier, the first time the player sees a wall that carries it.
- The board marks each modified wall the way it marks the existing two. A `Twinned` pair also draws the edge it shares.
- The Goal is unchanged (`Prestige`, `Conquer Gneiss`, `Conquer Obsidian`). The modified walls are signposted only by the visible map.
- **The modifier cap holds**: at most 1 wall in 6 (14 of 87). The map has 10 now. The Corundum at (−2,−3) loses its `Pressure ×2`, since chunk 08 re-authors the late modifiers, and the five new modified walls (the twins count as two) bring it to 14.
- Which ring-3 Gneisses carry them is the builder's choice, recorded in `mechanics-sketch.md` and `map.ts`, with the pace runner as the check. The `Twinned` example above, (3,−2) with (3,−1), touches and is bordered by (2,−1) on both.

### The Maul and the Obsidian

- The **Maul** arrives alongside Roadie Lv 5's Arm (8 h on the class, about 35.5 h in the current run), not Lv 6's. No grant moves.
- The **Obsidian** is retuned so it still falls at 55–60 h with the Maul arriving earlier. Its 1e4 regen netting past a Blade stays the reason it's the gate.

### Done

- `npm run pace` shows no stretch over 2 h with no new milestone (as counted above) between the first prestige and the first Obsidian, and the Obsidian falls at 55–60 h. Where a stretch remains, the build log names it, and a follow-up grilling ticket for new Effects (the Chorus is one candidate) is opened rather than costs being flattened.
- The runner places the Delay, Striker, Pulse, Maul and Inverter, each before the Obsidian, wherever its modified wall makes it the best choice.
- Demo eras (4–8 h) are not this addendum's target. Walls tuned here are tuned under chunk 06's current prestige rule, and the build log says so.

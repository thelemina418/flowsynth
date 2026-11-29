# Flowsynth

An incremental game played during real-life focus sessions. Modules on a single hex board resonate in patterns while the player works. The board grows only by conquering the walls that occupy it.

This glossary replaces `CONTEXT.md` as part of the design reset. Terms not listed here are not yet decided.

## Language

### The board

**Board**:
The single-layer hex grid where all production and all conflict happen.
_Avoid_: Rack (as the grid), Modules layer, World layer, lattice

**Cell**:
One hex of the board. Cells are scarce and gained only by conquest, never bought.
_Avoid_: Slot, tile, hex

**Module**:
Anything placed in a cell. It belongs to exactly one category.
_Avoid_: Unit, piece, card

**Category**:
A module's family. Each category has one distinct spatial niche.
_Avoid_: Type (a type is a specific module within a category), class (a class belongs to a habit)

**Oscillator**:
A category of sound-source modules that make nous. Each oscillator type has a resonance pattern.
_Avoid_: Synthesizer, voice, generator

**Supersaw**:
An oscillator that resonates at the end of a straight line of 4 oscillators, itself included: the next three cells in one direction hold oscillators. A Sync from it may stand in for the line's first step; the line then runs on from the Sync's far end, in the same direction. It arrives alongside Engineer Lv 10's Oscillator.
_Avoid_: Super Saw, hypersaw

**Unison**:
An oscillator that resonates once for each distinct oscillator type among its 6 neighbours and its Sync partners, with R 2 and the usual halving per further instance. Several partners of one type are one instance. Its Sync partners are the oscillators at the far end of every Sync from it or to it; each counts beside its 6 neighbours, never in place of one. A Chorus beside it counts as one more Unison. It arrives with the burst.
_Avoid_: Unity, chorus (the Effect)

**Modulator**:
A category of modules that make charge from the player's practice and push it out with a fixed direction and reach.
_Avoid_: Generator, LFO (as the category name), source

**Sequencer**:
A modulator with a facing whose reach is its **line**: every cell in its facing, out to the arc's edge, stopping at the first wall, which takes nothing. Each oscillator and striking Arm on the line receives the full output (4 charge/s). Patched, it delivers to its cable instead, like any modulator. It arrives alongside Producer Lv 9's grant.
_Avoid_: Beam, ray, lane

**Clock**:
A modulator with no facing and no reach of its own: its full output (10 charge/s) goes to every oscillator at either end of a Sync anywhere on the board, once each, however many Syncs it ends. A Sync end that holds no oscillator takes nothing. Patched, it delivers to its cable instead, like any modulator. It arrives with the burst.
_Avoid_: Metronome, tempo, beat

**Effect**:
A category of modules that act at a distance or across an area, e.g. Delay, Reverb, Filter, Chorus.
_Avoid_: Booster, infusor, buff

**Field**:
The 6 neighbours of a Reverb. Every oscillator, modulator and striking Arm in a field is lifted: its ν, charge output or damage is multiplied by the field's **lift** (×1.2 at level 0). A module in two fields, or also shielded or relieved, takes the strongest lift, never a product. Walls, empty cells and other Effects are never lifted.
_Avoid_: Aura, buff, area

**Lift**:
What another module's channel multiplies a module by: a Reverb's field (an oscillator, a modulator or a striking Arm beside it), a Guard Plate's channel on an oscillator it shields, a Filter's channel on an oscillator it relieves. A module takes only its strongest lift, never a product: lifts never stack. Each rides its giver's channel alone, no bus.
_Avoid_: Boost, buff, bonus

**Chorus**:
An Effect with no facing and no fader that changes geometry only. For the resonance pattern of each oscillator bordering it, its cell counts as holding one of that oscillator's own type; for anything else it is an Effect. It gives no lift.
_Avoid_: Mirror, clone, wildcard

**Filter**:
An Effect with a facing. Facing a wall, that wall presses on no module (it is **filtered**), while every other wall's pressure still counts; the oscillators bordering it are **relieved**. Facing anything else, it does nothing. It never touches the wall's HP, regen or modifier.
_Avoid_: Shield, block, mute

**Copy**:
What a Delay lands on the cell 2 steps ahead of it: the full output of the modulator directly behind it (opposite its facing), × the Delay's channel and the Effects bus, on top of that modulator's own reach or cable. A copy is delivered like any other charge (to an oscillator or a striking Arm, or as damage at 1:1 to a wall that isn't `Only Arm damage`) and is wasted on an empty or dark cell. A copy is never a source, so a Delay behind a Delay copies nothing.
_Avoid_: Echo (as the noun; `echo` is the role's code name), relay, mirror

**Looper**:
An Effect with a facing that copies every modulator among its 6 neighbours onto the cell 2 steps ahead of it, each copy × the Looper's channel and the Effects bus, under the Delay's rules for a copy: delivered as charge or as damage at 1:1, never a source, so a Looper beside another's landing copies nothing. It gives no lift. It arrives with the burst.

**Arm**:
A category of combat modules that work only from cells bordering a wall.
_Avoid_: Weapon (as the category name), creature, gear

**Striker**:
An Arm with a facing that strikes the wall it faces for 6 × its charge: what it receives, plus the full output of every modulator bordering it, with no reach or cable needed. Feeding it leaves those modulators' own deliveries alone. It arrives alongside Roadie Lv 3.

**Pulse**:
An Arm with no facing that deals 3 × the charge it receives to every wall it borders, each. It arrives alongside Roadie Lv 4.
_Avoid_: Pulsewell (the modulator), which is a different type

**Maul**:
An Arm with a facing that strikes the wall it faces for 25 × the charge it receives and, while it deals damage, halves that wall's regen. Several Mauls on one wall halve it once; a Maul dealing nothing halves nothing. It arrives alongside Roadie Lv 5.

**Lance**:
An Arm with a facing that strikes the wall it faces for 8 × the charge it receives and, when the cell directly behind that wall in the same line is also a wall, strikes that one for the same. Each struck wall takes its own modifier's rule. It arrives alongside Roadie Lv 9.

**Ram**:
An Arm with a facing that strikes the wall it faces for 60 × the charge it receives and, while it deals damage, stops that wall's regen. Several Rams on one wall stop it once, and a stop beats a Maul's halving. It arrives with the burst.

**Burst**:
What the first Corundum's conquest brings at once: for each open class, +1 of its craft's allowance and its new types (Unison, the Clock, the Ram, the Looper). It is derived from "any Corundum cell open", never stored, so it happens once and a save with a Corundum open already has it.
_Avoid_: Capstone, tier, unlock (in copy)

**Retarget**:
From Record on, what an Arm with a facing does when the cell it faces isn't a wall it can damage: it strikes the wall beside it with the fewest HP left among those it can damage, ties going clockwise from its facing. The target is picked when the rates are recomputed, and the facing stays as the player set it. The Pulse and the Guard Plate never retarget.
_Avoid_: Auto-aim, retargeting as a setting (there is no toggle)

**Cable**:
A link from one module's output jack to another module within a maximum length. A cable occupies no cell and may not cross another cable. Cable types are Patch, Mult, Inverter and Sync. Cables belong to the Producer class.
_Avoid_: Wire, spacer, conduit, connector, link

**Patch**:
A cable that carries a modulator's charge to one module, in place of that output's fixed reach.

**Mult**:
A cable that splits one output to two targets at reduced strength: each leg carries 0.6 × the output. It arrives alongside Producer Lv 6 and uses one cable allowance.

**Inverter**:
A cable that turns a modulator's output against a wall: it ends only on a wall and deals 5 × the output there as damage, delivering no charge. It arrives alongside Producer Lv 5 and uses one cable allowance.

**Sync**:
A rare cable from one oscillator to another that makes them count as adjacent for one resonance pattern: the source's own. For that pattern, the far oscillator stands in as the source's neighbour in the direction the Sync leaves it (the hex direction of the first cell its straight line passes through, ties in direction order). It carries no charge, never counts as a cable in for a Formant, and has its own Sync allowance, apart from the cable allowance. It arrives alongside Producer Lv 8 (1 Sync), with +1 alongside Lv 10.

**Resonance**:
The effect an oscillator gains while its resonance pattern is satisfied. One module can take part in several resonances at once.
_Avoid_: Chord, synergy, combo, harmony

**Resonance pattern**:
An oscillator type's required shape of neighbouring partner modules. Each partner cell can ask for its own category, and a pattern can also require a cable leg ending on the oscillator.
_Avoid_: Formation, voicing, recipe

**Cross-category oscillator**:
An oscillator type whose resonance pattern needs partners from other categories. **Formant** resonates beside an Effect while a cable leg (a Patch or a Mult leg) ends on it; plain reach and a Delay's copy don't count. **Noise** resonates between an Arm and a modulator on two of its neighbours that border each other.
_Avoid_: Hybrid, combo

**Breather oscillator**:
An oscillator that wakes in breathers, and the partner a breather-only resonance pattern asks for: the **Release**, the **Drone** and the **Pad**. A **Drone** makes a little ν in flow and resonates in breathers between breather oscillators on two opposite sides. A **Pad** makes nothing in flow and resonates in breathers when 3 or more of its sides hold breather oscillators. Their resonance counts only in breathers, and their channel faders raise breather ν only.
_Avoid_: Sleeper, idle oscillator

**Wall**:
A hostile presence that occupies a cell on the board. It has HP and regen, and applies pressure. Conquering it gains that cell for the player's lifetime. Walls come in nine named kinds, from Shale to Corundum, in an authored outward order.
_Avoid_: Enemy (in copy), boss, blocker, creature

**Modifier**:
A wall's authored rule that changes how it is fought: `Pressure ×2`, `Only Arm damage`, `Regen ×4`, `No damage from beside it`, `No cables`, `Twinned`, `Only Pulse damage`, `Only in breathers`, `One source counts` and `Pressure reaches 2`. Copy names the rule, never the word itself.
_Avoid_: Affix, trait, mutator, (in copy) modifier

**Twinned**:
The modifier of two touching walls that share one HP pool. Damage to either comes off the pool, and it regenerates from whichever of the two is not being struck. When the pool empties, both cells are conquered at once.
_Avoid_: Linked, paired, bonded

**Pressure**:
A wall's reduction of nous from the modules bordering it.
_Avoid_: Penalty, debuff, drain

**Facing**:
The one of six directions a modulator or Arm points, rotated in upgrade mode.
_Avoid_: Orientation, rotation (as a noun)

**Reach**:
The cells a modulator's charge goes to when it isn't patched. Most reaches are fixed cells turned with the facing; a Sequencer's is its line.
_Avoid_: Range, aura, area

### Resources

**Nous (ν)**:
The main currency, made by oscillators and spent on console faders.
_Avoid_: Money, points, score

**Charge**:
The single resource modulators make from practice and deliver to other modules.
_Avoid_: Energy, mana, power

### Progression

**Habit class**:
The kind of development a habit is attuned to. Each class grants allowance of its craft: Engineer → Oscillators, Producer → Modulators and Cables, Mixer → Effects, Roadie → Arms.
_Avoid_: Role, job, skill tree

**Class level**:
A habit class's standing, earned from credited flow time. It grants allowance and new module types. Nous cannot buy it.
_Avoid_: XP (in copy), rank

**Allowance**:
How many modules of a category the player may have placed at once. Allowance is granted by class level, never drafted, rolled or merged.
_Avoid_: Inventory, draft, roll, hand

**Console**:
The always-visible strip of faders, and the only way nous (or Arete) buys strength. It holds channel faders (one per type), bus faders (one per category) and the master section (Arete).
_Avoid_: Global row, shop, upgrade tree, module level, upgrade all

**Fader**:
One console upgrade. Its throw shows its level.
_Avoid_: Upgrade button, perk, node

**Auto**:
The console's automation toggle, granted by Demo. While it is on, each return to upgrade mode buys the cheapest affordable channel or bus fader, a level at a time, until none is affordable. It never spends Arete.
_Avoid_: Autobuyer, bot, auto-upgrade

**Arete**:
The prestige currency. It is earned when an era ends and spent on the master section.
_Avoid_: Prestige points

**Master section**:
The console's Arete faders, shown from the first prestige on. Their levels survive every prestige. It holds Channel Taper, Bus Taper and Drive.
_Avoid_: Arete row, prestige shop, perks

**Taper**:
A master fader that makes one section's fader costs grow more slowly: **Channel Taper** for the channel faders, **Bus Taper** for the bus faders.
_Avoid_: Discount, cost reduction

**Drive**:
The master fader that multiplies all oscillator ν.
_Avoid_: Global multiplier

**Era**:
The span between prestiges. Prestige resets only nous and fader levels; the board, cables, class levels and allowance stay.
_Avoid_: Run, loop, cycle

**Prestige**:
Ending an era by choice, once the era's nous reaches 1e6. It banks the era's Arete and resets nous and fader levels; everything else stays. In copy it is the Goal that offers it, the button that confirms it and the title of the confirmation.
_Avoid_: Reset (as the act's name), rebirth, ascend, prestige points

**Arc**:
One of the four macro stages of the game, Sketch, Demo, Record and Master, followed by Encore. Each arc adds new play and automates old play.
_Avoid_: Act, chapter, tier, era

**Master**:
The final multi-era build project. Finishing it ends the designed game.
_Avoid_: Endgame, win

**Encore**:
The endless post-game after the Master.
_Avoid_: Infinity, NG+

**Goal**:
The single line on the board that always names the next visible thing worth reaching.
_Avoid_: Quest, objective (Intentions are the player's own targets)

### Play cadence

**Flow session**:
A timed period of real-world practice on one habit, during which the board produces without player input.
_Avoid_: Focus session, run

**Breather**:
A timed step away from the screen. It is banked at the end of a flow session (at most one held) and taken before the next one, and pays out only if completed. The board runs stronger during it and has breather-only effects.
_Avoid_: Break, rest

**Habit**:
A real-world practice. It is a name plus its attuned habit class.
_Avoid_: Task, activity

**Upgrade mode**:
The interactive time between flow sessions, when the board is frozen and the player buys faders and arranges modules and cables.
_Avoid_: Tending (that is mindhive's term), edit mode, shop

### Planning

**Almanac**:
The planning view: habit stats, Intentions, Notes, the calendar and history. Nothing in it affects the board.
_Avoid_: Habit app, planner, dashboard

**Intention**:
A player-set target for a habit, tracked in the Almanac. It has no effect on the board.
_Avoid_: Goal (Goal is the board's signpost line), milestone

**Hex detail**:
The fixed panel that shows the full readout of a clicked cell.
_Avoid_: Tooltip, inspector, popover

**Encyclopedia**:
The voluntary reference where concepts are explained.
_Avoid_: Help, tutorial, codex

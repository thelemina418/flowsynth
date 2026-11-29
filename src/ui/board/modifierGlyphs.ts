import type { Modifier } from "../../engine/map";

// A modifier's engraved glyph (issue #48): small, in the stone's own tone,
// never a hue, at the slab's upper right. `Pressure ×2`: two chevrons
// pressing inward. `Only Arm damage`: a blade's wedge. `Regen ×4`: a
// closing loop, the wall growing back (issue #82). `No damage from beside
// it`: a cross between two bars, nothing landing from the sides (issue #83).
// `No cables`: a cord cut through, its two ends held apart (issue #84).
// `Twinned`: two rings touching, one pool held by two walls (issue #85).
// `Only Pulse damage`: rays from a point, a strike all around (issue #99).
// `Only in breathers`: a crescent, the wall that yields only at rest (#99).
// `One source counts`: one tall bar between two short ones, the largest
// alone (issue #100). `Pressure reaches 2`: an arrow that skips a gap,
// pressing two cells off (#100).
export const MODIFIER_GLYPHS: Record<Modifier, string> = {
  pressureDouble: "M -3 -3 L 0 0 L -3 3 M 1 -3 L 4 0 L 1 3",
  armOnly: "M -3 3 L 3 -3 L 3 0 L 0 3 Z",
  regenX4: "M 3 0 A 3 3 0 1 1 0 -3 M -1 -5 L 1 -3 L -1 -1",
  noDamageBeside: "M -4 -3 L -4 3 M 4 -3 L 4 3 M -1.5 -1.5 L 1.5 1.5 M -1.5 1.5 L 1.5 -1.5",
  noCables: "M -4 1 L -1.5 1 M -1.5 -2 L -1.5 3 M 1.5 -3 L 1.5 2 M 1.5 -1 L 4 -1",
  twinned: "M -4 0 A 2 2 0 1 1 0 0 A 2 2 0 1 1 -4 0 M 0 0 A 2 2 0 1 1 4 0 A 2 2 0 1 1 0 0",
  onlyPulse: "M 0 -4 L 0 -2 M 0 2 L 0 4 M -3.5 -2 L -1.7 -1 M 1.7 1 L 3.5 2 M -3.5 2 L -1.7 1 M 1.7 -1 L 3.5 -2",
  breatherOnly: "M 1 -4 A 4 4 0 1 0 1 4 A 3 3 0 1 1 1 -4 Z",
  oneSource: "M 0 -4 L 0 4 M -3 1.5 L -3 4 M 3 1.5 L 3 4",
  pressureReach: "M -4 0 L -2.5 0 M -1 0 L 4 0 M 1.5 -2.5 L 4 0 L 1.5 2.5",
};

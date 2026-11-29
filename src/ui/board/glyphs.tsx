import type { ModuleType } from "../../engine/types";

// Each module type's glyph (philosophy.md: every hue is paired with a
// glyph). The type is told by glyph and nameplate, never by hue. Paths are
// drawn in an 18 × 8 box centred on the origin, as stroked waveforms.
const PATHS: Record<ModuleType, string> = {
  sine: "M -9 0 C -6.5 -8 -2.5 -8 0 0 S 6.5 8 9 0",
  triangle: "M -9 4 L -4.5 -4 L 0 4 L 4.5 -4 L 9 4",
  square: "M -9 4 L -9 -4 L 0 -4 L 0 4 L 9 4 L 9 -4",
  saw: "M -9 4 L -1 -4 L -1 4 L 8 -4 L 8 4",
  // Detuned saws stacked: three teeth, each doubled by a second ramp just
  // behind it (issue #95).
  supersaw: "M -9 4 L -4 -4 L -4 4 L 1 -4 L 1 4 L 6 -4 L 6 4 M -7 4 L -2 -4 M -2 4 L 3 -4 M 3 4 L 8 -4",
  release: "M -9 -4 Q -5 4 9 4",
  // Three voices of one sine in step, stacked: the Engineer's capstone
  // (issue #103).
  unison: "M -9 -2.5 C -6.5 -5 -2.5 -5 0 -2.5 S 6.5 0 9 -2.5 M -9 0 C -6.5 -2.5 -2.5 -2.5 0 0 S 6.5 2.5 9 0 M -9 2.5 C -6.5 0 -2.5 0 0 2.5 S 6.5 5 9 2.5",
  // A held tone: one long flat line with a slow swell under it (issue #94).
  drone: "M -9 -1 L 9 -1 M -9 3 Q 0 1 9 3",
  // A soft swell rising and falling back: a pad's slow attack and release
  // (issue #94).
  pad: "M -9 4 C -4 -5 4 -5 9 4",
  // A voice's resonant peaks: two humps of falling height over a flat
  // line (issue #75).
  formant: "M -9 3 Q -6 -6 -3 3 Q 0.5 -1 3 3 L 9 3",
  // A jagged run with no period (issue #75).
  noise: "M -9 1 L -7 -3 L -5.5 3 L -3.5 -4 L -2 2 L 0 -1 L 1.5 4 L 3.5 -3 L 5 2 L 7 -2 L 9 1",
  // A disc on its axle.
  flywheel: "M -4 0 A 4 4 0 1 0 4 0 A 4 4 0 1 0 -4 0 M -9 0 L -4 0 M 4 0 L 9 0 M 0 -4 L 0 4",
  // A pulse rising out of a flat line and back (chunk 04 brings it on).
  pulsewell: "M -9 2 L -4 2 L -2 -4 L 2 4 L 4 2 L 9 2",
  // A step sequencer's row: four steps of differing height down one
  // line, then an arrow on (issue #96).
  sequencer: "M -9 4 L -9 -1 L -6 -1 L -6 4 M -4.5 4 L -4.5 -4 L -1.5 -4 L -1.5 4 M 0 4 L 0 1 L 3 1 L 3 4 M 4.5 0 L 9 0 M 6.5 -2.5 L 9 0 L 6.5 2.5",
  // A clock face with its two hands, a tick standing to each side
  // (issue #103).
  clock: "M -4 0 A 4 4 0 1 0 4 0 A 4 4 0 1 0 -4 0 M 0 0 L 0 -3 M 0 0 L 2.5 0 M -8 -3 L -8 3 M 8 -3 L 8 3",
  // A blade's edge: a hilt, then a wedge tapering to its point (issue #53).
  blade: "M -9 0 L -5 0 M -5 -4 L -5 4 M -5 -2.5 L 9 0 L -5 2.5",
  // A plate's outline: a flat top over a shield's point, with a rib down
  // its middle (issue #54).
  guardPlate: "M -6 -4 L 6 -4 L 6 0 L 0 4 L -6 0 Z M 0 -4 L 0 4",
  // A striker's hammer: a shaft ending in a square head (issue #73).
  striker: "M -9 0 L 3 0 M 3 -4 L 9 -4 L 9 4 L 3 4 Z",
  // A maul: a short shaft ending in a broad head crossed through, heavier
  // than the Striker's (issue #74).
  maul: "M -9 0 L -2 0 M -2 -4 L 9 -4 L 9 4 L -2 4 Z M -2 -4 L 9 4 M -2 4 L 9 -4",
  // A lance: a long shaft through a short guard to a narrow point that
  // runs on past its tip, for the Arm that strikes two walls in a line
  // (issue #97).
  lance: "M -9 0 L 5 0 M -5 -3 L -5 3 M 5 -2 L 9 0 L 5 2 Z",
  // A ram's head: a heavy shaft into a blunt, wide face with a lip at
  // each corner, broader than the Maul's (issue #102).
  ram: "M -9 0 L 0 0 M 0 -4 L 6 -4 L 9 -2 L 9 2 L 6 4 L 0 4 Z M 0 -1.5 L -3 -1.5 M 0 1.5 L -3 1.5",
  // A burst: a centre bar with a chevron out to each side, for the Arm
  // that strikes every wall around it (issue #73).
  pulse: "M 0 -4 L 0 4 M -4 -4 L -9 0 L -4 4 M 4 -4 L 9 0 L 4 4",
  // A source with two rings of echo spreading to both sides: the field
  // (issue #68).
  reverb: "M -1 0 L 1 0 M -3 -3 A 4.2 4.2 0 0 0 -3 3 M 3 -3 A 4.2 4.2 0 0 1 3 3 M -6.5 -4 A 6 6 0 0 0 -6.5 4 M 6.5 -4 A 6 6 0 0 1 6.5 4",
  // A loop: one closed turn, then an arrow carrying it on (issue #102).
  looper: "M -7.5 0 A 3.5 3.5 0 1 0 -0.5 0 A 3.5 3.5 0 1 0 -7.5 0 M -0.5 0 L 9 0 M 6.5 -2.5 L 9 0 L 6.5 2.5",
  // A wave passing a gate: the tall side cut short past it (issue #70).
  filter: "M -9 0 C -7 -6 -5 -6 -3 0 S 1 6 3 0 M 3 -4 L 3 4 M 3 0 L 9 0",
  // A pulse, then two fading repeats of it down the line: the echo
  // (issue #69).
  delay: "M -9 3 L -7 -4 L -5 3 M -2 3 L -0.5 -2 L 1 3 M 4 3 L 5 0 L 6 3 M -9 3 L 9 3",
  // Two sine waves a little out of step, one over the other: the copy
  // (issue #98).
  chorus: "M -9 -1 C -6.5 -7 -2.5 -7 0 -1 S 6.5 5 9 -1 M -9 2 C -6.5 8 -2.5 8 0 2 S 6.5 -4 9 2",
};

// The glyph inside the board's SVG, at a cell's centre.
export function Glyph({ module, x, y }: { module: ModuleType; x: number; y: number }) {
  return <path class="glyph" data-glyph={module} d={PATHS[module]} transform={`translate(${x} ${y})`} />;
}

// A cable's tray icon (issue #33): a slack cord between a jack and a plug.
export function CableIcon() {
  return (
    <svg class="glyph-icon" data-glyph="cable" viewBox="-11 -6 22 12" aria-hidden="true">
      <path class="glyph" d="M -8 -2 Q 0 7 8 -2" />
      <circle class="glyph" cx="-8" cy="-2" r="1.8" />
      <circle class="glyph" cx="8" cy="-2" r="1.8" />
    </svg>
  );
}

// The glyph as a standalone icon, for the tray.
export function GlyphIcon({ module }: { module: ModuleType }) {
  return (
    <svg class="glyph-icon" data-glyph={module} viewBox="-11 -6 22 12" aria-hidden="true">
      <path class="glyph" d={PATHS[module]} />
    </svg>
  );
}

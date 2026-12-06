import type { BeamConfig } from '../mechanics/beam/sim';
import type { CascadeConfig } from '../mechanics/cascade/sim';
import type { SlideConfig } from '../mechanics/slide/sim';
import type { SpectrumConfig } from '../mechanics/spectrum/sim';
import { generateLevels } from './generator';

/**
 * The level rotation (S1). Each entry names exactly one mechanic, so adding a
 * mechanic never touches the loop that drives the game: it only adds entries.
 * No mechanic ever appears twice in a row.
 *
 * Every beam/spectrum board is proven solvable by test/game/levels.test.ts,
 * which brute-forces every piece orientation; cascade and slide boards are
 * small and order-checked there too.
 */
export type LevelSpec =
  | { readonly mechanic: 'beam'; readonly seed: number; readonly options: BeamConfig }
  | { readonly mechanic: 'spectrum'; readonly seed: number; readonly options: SpectrumConfig }
  | { readonly mechanic: 'cascade'; readonly seed: number; readonly options: CascadeConfig }
  | { readonly mechanic: 'slide'; readonly seed: number; readonly options: SlideConfig };

/** Curated intro: one gentle first contact with each mechanic. */
const CURATED: readonly LevelSpec[] = [
  {
    mechanic: 'beam',
    seed: 101,
    // One mirror, one turn: the beam must climb to the target.
    options: {
      width: 5,
      height: 5,
      emitters: [{ row: 2, column: 0, dir: 'right' }],
      targets: [{ row: 0, column: 3 }],
      pieces: [{ row: 2, column: 3, kind: 'mirror', orient: 1 }],
    },
  },
  {
    mechanic: 'cascade',
    seed: 202,
    options: { width: 5, height: 7, tiers: 4 },
  },
  {
    mechanic: 'spectrum',
    seed: 303,
    // One red beam, one mirror: the target wants exactly red.
    options: {
      width: 5,
      height: 5,
      emitters: [{ row: 2, column: 0, dir: 'right', color: 'red' }],
      targets: [{ row: 0, column: 3, wants: ['red'] }],
      pieces: [{ row: 2, column: 3, kind: 'mirror', orient: 1 }],
    },
  },
  {
    mechanic: 'slide',
    seed: 404,
    // Three independent prisms: every one can leave on its own.
    options: {
      width: 5,
      height: 5,
      pieces: [
        { row: 0, column: 0, dir: 'right' },
        { row: 2, column: 2, dir: 'down' },
        { row: 4, column: 4, dir: 'left' },
      ],
    },
  },
  {
    mechanic: 'beam',
    seed: 505,
    // Two mirrors, two turns: down, right, down again.
    options: {
      width: 6,
      height: 6,
      emitters: [{ row: 0, column: 2, dir: 'down' }],
      targets: [{ row: 5, column: 5 }],
      pieces: [
        { row: 3, column: 2, kind: 'mirror', orient: 0 },
        { row: 3, column: 5, kind: 'mirror', orient: 0 },
      ],
    },
  },
  {
    mechanic: 'spectrum',
    seed: 606,
    // Red and blue must both reach one target: blue alone is not enough.
    options: {
      width: 6,
      height: 6,
      emitters: [
        { row: 0, column: 1, dir: 'down', color: 'red' },
        { row: 0, column: 4, dir: 'down', color: 'blue' },
      ],
      targets: [{ row: 5, column: 3, wants: ['red', 'blue'] }],
      pieces: [
        { row: 5, column: 1, kind: 'mirror', orient: 0 },
        { row: 5, column: 4, kind: 'mirror', orient: 0 },
      ],
    },
  },
  {
    mechanic: 'cascade',
    seed: 707,
    options: { width: 6, height: 8, tiers: 5 },
  },
  {
    mechanic: 'slide',
    seed: 808,
    // The right-facing prism blocks nothing, but the up prism must leave
    // before the middle-right prism can reach the edge.
    options: {
      width: 5,
      height: 5,
      pieces: [
        { row: 0, column: 1, dir: 'right' },
        { row: 2, column: 3, dir: 'up' },
        { row: 2, column: 1, dir: 'right' },
      ],
    },
  },
];

/** Curated intro, then the seeded, solvability-verified generated pack. */
export const LEVELS: readonly LevelSpec[] = [
  ...CURATED,
  ...generateLevels(24, 20260207),
];
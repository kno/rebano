import type { AntsConfig } from '../mechanics/ants/sim';
import type { BlastLevelOptions } from '../mechanics/blast/sim';
import type { TubeSortConfig } from '../mechanics/tube-sort/sim';

/**
 * The level rotation (S1). Each entry names exactly one mechanic, so adding a
 * mechanic never touches the loop that drives the game: it only adds entries.
 * No mechanic ever appears twice in a row.
 */
export type LevelSpec =
  | { readonly mechanic: 'blast'; readonly seed: number; readonly options: BlastLevelOptions }
  | {
      readonly mechanic: 'tube-sort';
      readonly seed: number;
      readonly options: TubeSortConfig;
    }
  | {
      readonly mechanic: 'ants';
      readonly seed: number;
      readonly options: AntsConfig;
    };

export const LEVELS: readonly LevelSpec[] = [
  {
    mechanic: 'blast',
    seed: 101,
    // Tall board and a fed rack: nine shots minimum, not a four-tap tutorial.
    options: {
      columns: 5,
      maxHeight: 4,
      split: 1,
      palette: ['coral', 'teal', 'amber', 'violet'],
      rackSlots: 8,
    },
  },
  {
    mechanic: 'tube-sort',
    seed: 201,
    options: { colors: ['coral', 'teal'], capacity: 3, emptyTubes: 2 },
  },
  {
    mechanic: 'ants',
    seed: 301,
    // A smaller picture and a generous stack of boxes: the first colony level.
    options: {
      columns: 26,
      rows: 30,
      stacks: 3,
      boxesPerStack: 12,
      antsPerBox: 7,
      quotaShare: 0.7,
    },
  },
  {
    mechanic: 'blast',
    seed: 202,
    options: {
      columns: 5,
      maxHeight: 6,
      split: 2,
      palette: ['coral', 'teal', 'amber', 'violet', 'lime'],
      rackSlots: 8,
    },
  },
  {
    mechanic: 'tube-sort',
    seed: 402,
    options: {
      colors: ['coral', 'teal', 'amber'],
      capacity: 4,
      emptyTubes: 2,
    },
  },
  {
    mechanic: 'ants',
    seed: 503,
    // Higher resolution and a tighter stack: every box has to be earned.
    options: {
      columns: 34,
      rows: 38,
      stacks: 3,
      boxesPerStack: 14,
      antsPerBox: 7,
      quotaShare: 0.72,
    },
  },
  {
    mechanic: 'blast',
    seed: 303,
    options: {
      columns: 5,
      maxHeight: 8,
      split: 2,
      palette: ['coral', 'teal', 'amber', 'violet', 'lime', 'sky'],
      rackSlots: 10,
    },
  },
];

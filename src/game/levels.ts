import type { BlastLevelOptions } from '../mechanics/blast/sim';
import type { LoopSortConfig } from '../mechanics/loop-sort/sim';

/**
 * The level rotation (S1). Each entry names exactly one mechanic, so adding a
 * mechanic never touches the loop that drives the game: it only adds entries.
 * No mechanic ever appears twice in a row.
 */
export type LevelSpec =
  | { readonly mechanic: 'blast'; readonly seed: number; readonly options: BlastLevelOptions }
  | {
      readonly mechanic: 'loop-sort';
      readonly seed: number;
      readonly options: LoopSortConfig;
    };

export const LEVELS: readonly LevelSpec[] = [
  {
    mechanic: 'blast',
    seed: 101,
    options: { columns: 4, maxHeight: 2, split: 1, palette: ['coral', 'teal', 'amber'] },
  },
  {
    mechanic: 'loop-sort',
    seed: 201,
    options: { colors: ['coral', 'teal'], capacity: 3, emptyTubes: 2, slots: 3, stepMs: 1400 },
  },
  {
    mechanic: 'blast',
    seed: 202,
    options: { columns: 5, maxHeight: 3, split: 1, palette: ['coral', 'teal', 'amber', 'violet'] },
  },
  {
    mechanic: 'loop-sort',
    seed: 402,
    options: {
      colors: ['coral', 'teal', 'amber'],
      capacity: 3,
      emptyTubes: 2,
      slots: 4,
      stepMs: 1200,
    },
  },
  {
    mechanic: 'blast',
    seed: 303,
    options: {
      columns: 5,
      maxHeight: 4,
      split: 2,
      palette: ['coral', 'teal', 'amber', 'violet', 'lime'],
    },
  },
];

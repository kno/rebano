import type { BlastLevelOptions } from '../mechanics/blast/sim';
import type { LoopSortConfig } from '../mechanics/loop-sort/sim';
import type { SandFlowConfig } from '../mechanics/sand-flow/sim';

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
    }
  | {
      readonly mechanic: 'sand-flow';
      readonly seed: number;
      readonly options: SandFlowConfig;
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
    mechanic: 'sand-flow',
    seed: 301,
    // Forgiving: few columns, a thin rock band and plenty of spare digs.
    options: {
      colors: ['coral', 'teal'],
      grainsPerColor: 5,
      columns: 6,
      rows: 8,
      rockRows: 2,
      bedrockRate: 0.15,
      quotaShare: 0.8,
      spareDigs: 4,
    },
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
    mechanic: 'sand-flow',
    seed: 503,
    // Tight: more bedrock, a lower quota share and barely any slack.
    options: {
      colors: ['coral', 'teal', 'amber'],
      grainsPerColor: 6,
      columns: 7,
      rows: 10,
      rockRows: 3,
      bedrockRate: 0.32,
      quotaShare: 0.7,
      spareDigs: 1,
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

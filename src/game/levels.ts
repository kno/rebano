import type { BlastLevelOptions } from '../mechanics/blast/sim';

/**
 * The level rotation (S1). Each entry names exactly one mechanic, so adding a
 * mechanic never touches the loop that drives the game: it only adds entries.
 */
export type LevelSpec = {
  readonly mechanic: 'blast';
  readonly seed: number;
  readonly options: BlastLevelOptions;
};

export const LEVELS: readonly LevelSpec[] = [
  { mechanic: 'blast', seed: 101, options: { columns: 4, maxHeight: 2, split: 1, palette: ['coral', 'teal', 'amber'] } },
  { mechanic: 'blast', seed: 202, options: { columns: 5, maxHeight: 3, split: 1, palette: ['coral', 'teal', 'amber', 'violet'] } },
  { mechanic: 'blast', seed: 303, options: { columns: 5, maxHeight: 4, split: 2, palette: ['coral', 'teal', 'amber', 'violet', 'lime'] } },
];

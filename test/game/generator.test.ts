import { describe, expect, it } from 'vitest';
import { difficultyOf, generateLevels, isLevelSolvable } from '../../src/game/generator';
import { createBeamState } from '../../src/mechanics/beam/sim';
import { createSpectrumState } from '../../src/mechanics/spectrum/sim';
import { cascadeMechanic } from '../../src/mechanics/cascade/sim';
import { createSlideState } from '../../src/mechanics/slide/sim';
import { mulberry32 } from '../../src/core/rng';
import type { LevelSpec } from '../../src/game/levels';

/**
 * The generator contract (T1, S1): deterministic, rotating, difficulty
 * ramping, and solvable. Solvability is verified through the generator's own
 * exported `isLevelSolvable` — the same code path the generator ran before
 * accepting each level — never through a copy of it.
 */

const SEEDS = [1, 7, 42, 123, 2024, 987654321];
const MECHANICS = ['beam', 'cascade', 'slide', 'spectrum'] as const;

function cellKey(row: number, column: number): string {
  return `${row},${column}`;
}

/** Every cell of a config must sit on the board, with no two entities sharing one. */
function expectCellsAreValid(
  cells: readonly { row: number; column: number }[],
  width: number,
  height: number,
): void {
  const keys = cells.map((cell) => cellKey(cell.row, cell.column));
  expect(new Set(keys).size, 'cells overlap').toBe(keys.length);
  for (const cell of cells) {
    expect(cell.row).toBeGreaterThanOrEqual(0);
    expect(cell.row).toBeLessThan(height);
    expect(cell.column).toBeGreaterThanOrEqual(0);
    expect(cell.column).toBeLessThan(width);
  }
}

describe('generateLevels determinism', () => {
  it('the same (count, seed) always yields the identical pack', () => {
    for (const seed of [42, 7, 2024]) {
      expect(generateLevels(12, seed)).toEqual(generateLevels(12, seed));
    }
  });

  it('different seeds yield different packs', () => {
    expect(generateLevels(12, 42)).not.toEqual(generateLevels(12, 43));
    expect(generateLevels(8, 1)).not.toEqual(generateLevels(8, 2));
    expect(generateLevels(24, 999)).not.toEqual(generateLevels(24, 1000));
  });

  it('an empty pack is empty', () => {
    expect(generateLevels(0, 42)).toEqual([]);
  });
});

describe('generateLevels rotation', () => {
  it('never repeats a mechanic twice in a row', () => {
    for (const seed of SEEDS) {
      const levels = generateLevels(24, seed);
      for (let index = 1; index < levels.length; index += 1) {
        expect(levels[index]!.mechanic, `seed ${seed} index ${index}`).not.toBe(
          levels[index - 1]!.mechanic,
        );
      }
    }
  });

  it('ships all four mechanics in a full pack', () => {
    for (const seed of SEEDS) {
      const mechanics = new Set(generateLevels(24, seed).map((spec) => spec.mechanic));
      expect([...mechanics].sort()).toEqual([...MECHANICS].sort());
    }
  });
});

describe('generateLevels solvability', () => {
  it('every generated level passes its mechanic solvability check', () => {
    for (const seed of SEEDS) {
      for (const count of [8, 12, 24]) {
        const levels = generateLevels(count, seed);
        expect(levels).toHaveLength(count);
        levels.forEach((spec, index) => {
          expect(
            isLevelSolvable(spec),
            `seed ${seed} level ${index} (${spec.mechanic}) is not solvable`,
          ).toBe(true);
        });
      }
    }
  });
});

describe('generateLevels difficulty ramp', () => {
  /**
   * The metric is per mechanic (beam/spectrum: pieces + targets, slide:
   * pieces, cascade: width * height * tiers), so the ramp is checked within
   * each mechanic's own sequence across the pack.
   */
  it('the difficulty metric is non-decreasing within each mechanic', () => {
    for (const seed of SEEDS) {
      const levels = generateLevels(24, seed);
      for (const mechanic of MECHANICS) {
        const series = levels
          .filter((spec) => spec.mechanic === mechanic)
          .map(difficultyOf);
        expect(series.length).toBeGreaterThan(0);
        for (let index = 1; index < series.length; index += 1) {
          expect(
            series[index]!,
            `${mechanic} seed ${seed} dropped in difficulty at step ${index}`,
          ).toBeGreaterThanOrEqual(series[index - 1]!);
        }
      }
    }
  });

  it('early levels stay near the curated pack, later ones grow', () => {
    // The curated pack opens with a 1-piece/1-target beam and a 3-prism slide.
    const levels = generateLevels(24, 42);
    const beam = levels.find((spec) => spec.mechanic === 'beam')!;
    expect(difficultyOf(beam)).toBeLessThanOrEqual(3);
    const slide = levels.find((spec) => spec.mechanic === 'slide')!;
    expect(difficultyOf(slide)).toBeLessThanOrEqual(3);
    const lastSlide = levels
      .filter((spec) => spec.mechanic === 'slide')
      .at(-1)!;
    expect(difficultyOf(lastSlide)).toBeGreaterThanOrEqual(difficultyOf(slide));
  });
});

describe('generateLevels structural validity', () => {
  it('specs fold into the LevelSpec union and their options match the sim config shapes', () => {
    for (const seed of SEEDS) {
      for (const spec of generateLevels(24, seed) as readonly LevelSpec[]) {
        expect(MECHANICS).toContain(spec.mechanic);
        expect(Number.isInteger(spec.seed)).toBe(true);
        expect(spec.seed).toBeGreaterThan(0);

        switch (spec.mechanic) {
          case 'beam': {
            expect(() => createBeamState(spec.options)).not.toThrow();
            const state = createBeamState(spec.options);
            expect(state.width).toBeGreaterThanOrEqual(1);
            expect(state.height).toBeGreaterThanOrEqual(1);
            expect(spec.options.pieces.length).toBeLessThanOrEqual(6);
            expect(spec.options.targets.length).toBeGreaterThan(0);
            expectCellsAreValid(
              [
                ...spec.options.emitters,
                ...spec.options.targets,
                ...spec.options.pieces,
              ],
              spec.options.width,
              spec.options.height,
            );
            break;
          }
          case 'spectrum': {
            expect(() => createSpectrumState(spec.options)).not.toThrow();
            const state = createSpectrumState(spec.options);
            expect(state.width).toBeGreaterThanOrEqual(1);
            expect(state.height).toBeGreaterThanOrEqual(1);
            expect(spec.options.pieces.length).toBeLessThanOrEqual(6);
            expect(spec.options.targets.length).toBeGreaterThan(0);
            for (const target of spec.options.targets) {
              expect(target.wants.length).toBeGreaterThan(0);
            }
            expectCellsAreValid(
              [
                ...spec.options.emitters,
                ...spec.options.targets,
                ...spec.options.pieces,
              ],
              spec.options.width,
              spec.options.height,
            );
            break;
          }
          case 'cascade': {
            expect(() =>
              cascadeMechanic.create(spec.options, mulberry32(spec.seed)),
            ).not.toThrow();
            const state = cascadeMechanic.create(spec.options, mulberry32(spec.seed));
            expect(state.width).toBeGreaterThanOrEqual(1);
            expect(state.height).toBeGreaterThanOrEqual(1);
            expect(spec.options.tiers).toBeGreaterThanOrEqual(1);
            expect(spec.options.tiers).toBeLessThanOrEqual(6);
            break;
          }
          case 'slide': {
            expect(() => createSlideState(spec.options)).not.toThrow();
            const state = createSlideState(spec.options);
            expect(state.width).toBeGreaterThanOrEqual(1);
            expect(state.height).toBeGreaterThanOrEqual(1);
            expect(spec.options.pieces.length).toBeGreaterThan(0);
            expectCellsAreValid(
              spec.options.pieces,
              spec.options.width,
              spec.options.height,
            );
            break;
          }
        }
      }
    }
  });
});
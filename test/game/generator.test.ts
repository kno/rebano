import { describe, expect, it } from 'vitest';
import {
  difficultyOf,
  generateLevels,
  isLevelSolvable,
  levelSolution,
  slideDependencyDepth,
  slideSolutionCount,
  slideSolutionDepth,
  slideStartBlockedFraction,
  solutionsAreTight,
} from '../../src/game/generator';
import { createBeamState } from '../../src/mechanics/beam/sim';
import { createSpectrumState } from '../../src/mechanics/spectrum/sim';
import { cascadeMechanic } from '../../src/mechanics/cascade/sim';
import { createSlideState } from '../../src/mechanics/slide/sim';
import { mulberry32 } from '../../src/core/rng';
import type { LevelSpec } from '../../src/game/levels';

/**
 * The generator contract (T4-T6 of odd/tasks/content-and-visuals-v2.md, S1;
 * originally T1): deterministic, rotating, difficulty ramping, solvable, and
 * genuinely interesting — tight solutions, decoys, mixed-colour targets,
 * interlocked slide boards with real branching, tall late cascades. Slide
 * boards must also fit the board they declare (T6 bounds) and solve in
 * multiple distinct move sequences (T6 decision space). Solvability,
 * necessity and solution details all go through the generator's own exported
 * verification paths (`isLevelSolvable`, `levelSolution`,
 * `solutionsAreTight`, `slideSolutionDepth`, `slideSolutionCount`,
 * `slideStartBlockedFraction`, `slideDependencyDepth`) — never through a
 * copy of them.
 */

const SEEDS = [1, 7, 42, 123, 2024, 987654321];
/** A smaller seed set for the heavier per-level interest assertions. */
const INTEREST_SEEDS = [1, 42, 2024];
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

type BeamLikeSpec = Extract<LevelSpec, { mechanic: 'beam' | 'spectrum' }>;
type SpectrumSpec = Extract<LevelSpec, { mechanic: 'spectrum' }>;
type SlideSpec = Extract<LevelSpec, { mechanic: 'slide' }>;

function isBeamLike(spec: LevelSpec): spec is BeamLikeSpec {
  return spec.mechanic === 'beam' || spec.mechanic === 'spectrum';
}

/**
 * Pieces on the constructive solution route, per the generator's own
 * solution trace: pieces whose cell the solution beams travel through.
 * Everything else is a decoy.
 */
function solutionPieceCount(spec: BeamLikeSpec): number {
  const solution = levelSolution(spec);
  expect(solution, 'level must have a solution').not.toBeNull();
  const route = new Set(solution!.routeCells);
  return spec.options.pieces.filter((piece) =>
    route.has(cellKey(piece.row, piece.column)),
  ).length;
}

function decoyCount(spec: BeamLikeSpec): number {
  return spec.options.pieces.length - solutionPieceCount(spec);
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

  it('the pack no longer opens at curated difficulty and keeps growing', () => {
    // The curated intro opens with a 1-piece/1-target beam; the generated
    // pack must start harder (criterion 7) and still grow within a mechanic.
    for (const seed of SEEDS) {
      const levels = generateLevels(24, seed);
      const first = levels[0]!;
      if (isBeamLike(first)) {
        expect(
          solutionPieceCount(first),
          `seed ${seed}: index 1 opens too simple`,
        ).toBeGreaterThanOrEqual(2);
      }
      const beamSeries = levels.filter((spec) => spec.mechanic === 'beam').map(difficultyOf);
      expect(beamSeries.at(-1)!).toBeGreaterThanOrEqual(beamSeries[0]!);
    }
  });
});

/* ------------------------------------------------------------------ */
/* Interest criteria (T4)                                              */
/* ------------------------------------------------------------------ */

describe('necessity — every solution piece matters (criterion 1)', () => {
  it('beam and spectrum solutions are tight: no slack, no decoy in the route', () => {
    for (const seed of INTEREST_SEEDS) {
      generateLevels(24, seed).forEach((spec, index) => {
        if (!isBeamLike(spec)) {
          return;
        }
        // levelSolution is the generator's own enumeration; it must find one.
        expect(levelSolution(spec), `seed ${seed} level ${index}`).not.toBeNull();
        // solutionsAreTight flips each route piece from the verified
        // solution and demands the level stops solving — the same gate the
        // generator ran before accepting the level.
        expect(
          solutionsAreTight(spec),
          `seed ${seed} level ${index} (${spec.mechanic}) has slack`,
        ).toBe(true);
      });
    }
  });
});

describe('piece ramp (criterion 2)', () => {
  it('solution pieces grow 2-3, 3-5, 5-6 across the pack', () => {
    for (const seed of INTEREST_SEEDS) {
      generateLevels(24, seed).forEach((spec, index) => {
        if (!isBeamLike(spec)) {
          return;
        }
        const pieces = solutionPieceCount(spec);
        const position = index + 1;
        const label = `seed ${seed} level ${position} (${spec.mechanic})`;
        if (position <= 8) {
          expect(pieces, label).toBeGreaterThanOrEqual(2);
          expect(pieces, label).toBeLessThanOrEqual(3);
        } else if (position <= 16) {
          expect(pieces, label).toBeGreaterThanOrEqual(3);
          expect(pieces, label).toBeLessThanOrEqual(5);
        } else {
          expect(pieces, label).toBeGreaterThanOrEqual(5);
          expect(pieces, label).toBeLessThanOrEqual(6);
        }
      });
    }
  });
});

describe('decoys (criterion 3)', () => {
  it('levels from index 9 carry decoys, scaling with position', () => {
    for (const seed of INTEREST_SEEDS) {
      generateLevels(24, seed).forEach((spec, index) => {
        if (!isBeamLike(spec)) {
          return;
        }
        const position = index + 1;
        if (position < 9) {
          return;
        }
        // Decoys sit off the constructive solution route (they may reflect
        // stray beams — that misdirection is the point).
        expect(
          decoyCount(spec),
          `seed ${seed} level ${position} (${spec.mechanic}) has no decoy`,
        ).toBeGreaterThanOrEqual(Math.max(1, Math.floor(position / 8)));
      });
    }
  });
});

describe('spectrum mixing (criterion 4)', () => {
  it('at least half of the late spectrum levels mix colours and deploy splits', () => {
    for (const seed of INTEREST_SEEDS) {
      const levels = generateLevels(24, seed);
      const late = levels.filter(
        (spec, index): spec is SpectrumSpec =>
          spec.mechanic === 'spectrum' && index + 1 >= 9 && index + 1 <= 24,
      );
      expect(late.length).toBeGreaterThan(0);
      const mixed = late.filter(
        (spec): spec is SpectrumSpec =>
          spec.options.targets.some((target) => new Set(target.wants).size >= 2),
      );
      expect(
        mixed.length,
        `seed ${seed}: only ${mixed.length}/${late.length} late spectrum levels mix`,
      ).toBeGreaterThanOrEqual(Math.ceil(late.length / 2));
      for (const spec of mixed) {
        // The sim supports split prisms; mixed levels must actually use one.
        expect(spec.options.pieces.some((piece) => piece.kind === 'split')).toBe(true);
      }
    }
  });
});

describe('slide interlock (criterion 5, T5)', () => {
  it('prisms ramp 4→7, start mostly blocked, and force deep exit chains', () => {
    for (const seed of INTEREST_SEEDS) {
      const levels = generateLevels(24, seed);
      const slides = levels
        .map((spec, index) => ({ spec, index }))
        .filter(
          (entry): entry is { spec: SlideSpec; index: number } =>
            entry.spec.mechanic === 'slide',
        );
      expect(slides.length).toBeGreaterThan(0);
      expect(slides[0]!.spec.options.pieces.length).toBe(4);
      expect(slides.at(-1)!.spec.options.pieces.length).toBe(7);
      for (const { spec, index } of slides) {
        const position = index + 1;
        const label = `seed ${seed} level ${position} slide`;
        // Solvability (with the safety valve) still gates every board.
        expect(slideSolutionDepth(spec.options), `${label} is unsolvable`).not.toBeNull();
        // Criterion 1: a board where everything can leave freely is
        // rejected — at least 60% of prisms start with their exit path
        // (the straight run to the edge in their facing direction)
        // blocked by at least one other prism.
        const fraction = slideStartBlockedFraction(spec);
        expect(fraction, `${label} blocked fraction`).not.toBeNull();
        expect(fraction!, `${label} is not interlocked`).toBeGreaterThanOrEqual(0.6);
        // Criterion 2: the longest forced-exit-order chain (A's exit path
        // blocked by B means B must exit before A) reaches the band.
        const depth = slideDependencyDepth(spec);
        expect(depth, `${label} dependency depth`).not.toBeNull();
        if (position >= 9 && position <= 16) {
          expect(depth!, `${label} dependency chain is too short`).toBeGreaterThanOrEqual(3);
        }
        if (position >= 17) {
          expect(depth!, `${label} dependency chain is too short`).toBeGreaterThanOrEqual(4);
        }
      }
    }
  });
});

describe('slide bounds (T6)', () => {
  it('every prism sits inside the declared board across seeds and counts', () => {
    // The user screenshots showed prisms drawn beyond the board plate: the
    // view sizes the plate from state.width/state.height, so a declared
    // board smaller than the constructed lanes puts prisms outside it. The
    // generator must never declare a board that cannot contain its pieces.
    for (const seed of [1, 42, 2024]) {
      for (const count of [8, 12, 24]) {
        const levels = generateLevels(count, seed);
        levels.forEach((spec, index) => {
          if (spec.mechanic !== 'slide') {
            return;
          }
          const { width, height, pieces } = spec.options;
          const label = `seed ${seed} level ${index + 1} slide`;
          expect(pieces.length, label).toBeGreaterThan(0);
          for (const piece of pieces) {
            expect(piece.row, `${label} row`).toBeGreaterThanOrEqual(0);
            expect(piece.row, `${label} row < height`).toBeLessThan(height);
            expect(piece.column, `${label} column`).toBeGreaterThanOrEqual(0);
            expect(piece.column, `${label} column < width`).toBeLessThan(width);
          }
        });
      }
    }
  });
});

describe('slide decision space (T6)', () => {
  it('every slide board solves in multiple distinct move sequences, deepening with position', () => {
    // A single-lane board has a forced edge-first exit order — zero
    // decisions. Boards are built from two crossing lanes whose exit paths
    // share an intersection cell, so the two lane chains interleave once
    // the intersection clears: slideSolutionCount (the generator's own DFS
    // over legalMoves) must show real branching, ramping 2 → 3+ across the
    // pack.
    for (const seed of INTEREST_SEEDS) {
      const levels = generateLevels(24, seed);
      levels.forEach((spec, index) => {
        if (spec.mechanic !== 'slide') {
          return;
        }
        const position = index + 1;
        const label = `seed ${seed} level ${position} slide`;
        const solutions = slideSolutionCount(spec.options);
        expect(solutions, `${label} is a forced-order board`).toBeGreaterThanOrEqual(2);
        if (position >= 9 && position <= 16) {
          expect(solutions, label).toBeGreaterThanOrEqual(2);
        }
        if (position >= 17) {
          expect(solutions, label).toBeGreaterThanOrEqual(3);
        }
      });
    }
  });
});

describe('cascade depth (criterion 6)', () => {
  it('late cascade levels are tall and demand deep fusions', () => {
    for (const seed of INTEREST_SEEDS) {
      generateLevels(24, seed).forEach((spec, index) => {
        if (spec.mechanic !== 'cascade' || index + 1 < 17) {
          return;
        }
        expect(spec.options.tiers, `seed ${seed} level ${index + 1}`).toBeGreaterThanOrEqual(5);
        expect(spec.options.height, `seed ${seed} level ${index + 1}`).toBeGreaterThanOrEqual(8);
      });
    }
  });
});

describe('ramp start (criterion 7)', () => {
  it('generated index 1 already satisfies necessity with ≥2 solution pieces', () => {
    for (const seed of INTEREST_SEEDS) {
      const first = generateLevels(24, seed)[0]!;
      if (!isBeamLike(first)) {
        continue; // rotation may open on cascade/slide; necessity is beam/spectrum-only
      }
      expect(
        solutionPieceCount(first),
        `seed ${seed}: index 1 opens too simple`,
      ).toBeGreaterThanOrEqual(2);
      expect(solutionsAreTight(first), `seed ${seed}: index 1 is not tight`).toBe(true);
    }
  });
});

describe('generation performance (criterion 8)', () => {
  it('the full 24-level pack generates fast across seeds', () => {
    const start = performance.now();
    for (const seed of [1, 42, 2024]) {
      expect(generateLevels(24, seed)).toHaveLength(24);
    }
    const elapsed = performance.now() - start;
    // The criterion is "well under ~10 seconds"; this bound is far tighter
    // and still leaves headroom for slow machines.
    expect(elapsed).toBeLessThan(5000);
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
            // Up to 6 solution pieces plus up to 3 decoys (criterion 2/3).
            expect(spec.options.pieces.length).toBeLessThanOrEqual(9);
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
            expect(spec.options.pieces.length).toBeLessThanOrEqual(9);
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
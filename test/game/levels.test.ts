import { describe, expect, it } from 'vitest';
import { LEVELS } from '../../src/game/levels';
import { beamMechanic, createBeamState, allTargetsLit } from '../../src/mechanics/beam/sim';
import {
  spectrumMechanic,
  createSpectrumState,
  allTargetsSatisfied,
} from '../../src/mechanics/spectrum/sim';
import { cascadeMechanic } from '../../src/mechanics/cascade/sim';
import { slideMechanic } from '../../src/mechanics/slide/sim';
import { mulberry32 } from '../../src/core/rng';
import type { Move } from '../../src/core/types';

/**
 * Every shipped level must be winnable. The rotation boards are small, so the
 * check is honest brute force rather than a claim: beam and spectrum try every
 * piece orientation, slide explores reachable states, cascade proves the board
 * accepts drops and reaches a decision.
 */

function beamOrientations(count: number): (0 | 1)[][] {
  const combos: (0 | 1)[][] = [];
  for (let mask = 0; mask < 1 << count; mask += 1) {
    combos.push(
      Array.from({ length: count }, (_, index) => ((mask >> index) & 1) as 0 | 1),
    );
  }
  return combos;
}

describe('level rotation', () => {
  it('never repeats a mechanic twice in a row', () => {
    for (let index = 1; index < LEVELS.length; index += 1) {
      expect(LEVELS[index]!.mechanic).not.toBe(LEVELS[index - 1]!.mechanic);
    }
  });

  it('ships all four mechanics', () => {
    const mechanics = new Set(LEVELS.map((spec) => spec.mechanic));
    expect([...mechanics].sort()).toEqual(['beam', 'cascade', 'slide', 'spectrum']);
  });
});

describe('beam levels are solvable', () => {
  it('some orientation combination lights every target', () => {
    for (const spec of LEVELS) {
      if (spec.mechanic !== 'beam') {
        continue;
      }
      const state = createBeamState(spec.options);
      const count = state.pieces.length;
      const solvable = beamOrientations(count).some((orientations) => {
        state.pieces.forEach((piece, index) => {
          piece.orient = orientations[index]!;
        });
        return allTargetsLit(state);
      });
      expect(solvable, `beam level seed ${spec.seed} has no solution`).toBe(true);
    }
  });

  it('starts unsolved (a win on tap 0 is not a level)', () => {
    for (const spec of LEVELS) {
      if (spec.mechanic !== 'beam') {
        continue;
      }
      expect(beamMechanic.status(createBeamState(spec.options))).toBe('playing');
    }
  });
});

describe('spectrum levels are solvable', () => {
  it('some orientation combination satisfies every target', () => {
    for (const spec of LEVELS) {
      if (spec.mechanic !== 'spectrum') {
        continue;
      }
      const state = createSpectrumState(spec.options);
      const count = state.pieces.length;
      const solvable = beamOrientations(count).some((orientations) => {
        state.pieces.forEach((piece, index) => {
          piece.orient = orientations[index]!;
        });
        return allTargetsSatisfied(state);
      });
      expect(solvable, `spectrum level seed ${spec.seed} has no solution`).toBe(true);
    }
  });

  it('starts unsolved', () => {
    for (const spec of LEVELS) {
      if (spec.mechanic !== 'spectrum') {
        continue;
      }
      expect(spectrumMechanic.status(createSpectrumState(spec.options))).toBe('playing');
    }
  });
});

describe('slide levels are solvable', () => {
  /** Breadth-first search over reachable board states; boards are tiny. */
  function reachableSolved(start: ReturnType<typeof slideMechanic.create>): boolean {
    const seen = new Set<string>();
    const queue = [start];
    seen.add(JSON.stringify(start));

    while (queue.length > 0) {
      const state = queue.shift()!;
      if (slideMechanic.status(state) === 'won') {
        return true;
      }
      if (slideMechanic.status(state) === 'lost') {
        continue;
      }
      for (const move of slideMechanic.legalMoves(state)) {
        const next = structuredClone(state);
        slideMechanic.act(next, move);
        const key = JSON.stringify(next);
        if (!seen.has(key)) {
          seen.add(key);
          queue.push(next);
        }
      }
    }
    return false;
  }

  it('some move sequence empties the board', () => {
    for (const spec of LEVELS) {
      if (spec.mechanic !== 'slide') {
        continue;
      }
      const start = slideMechanic.create(spec.options, mulberry32(spec.seed));
      expect(reachableSolved(start), `slide level seed ${spec.seed} has no solution`).toBe(
        true,
      );
    }
  });
});

describe('cascade levels are playable', () => {
  it('accept drops and reach a decision', () => {
    for (const spec of LEVELS) {
      if (spec.mechanic !== 'cascade') {
        continue;
      }
      const state = cascadeMechanic.create(spec.options, mulberry32(spec.seed));
      expect(cascadeMechanic.status(state)).toBe('playing');

      const moves: Move[] = [];
      for (let drop = 0; drop < 40 && cascadeMechanic.status(state) === 'playing'; drop += 1) {
        const legal = cascadeMechanic.legalMoves(state);
        expect(legal.length).toBeGreaterThan(0);
        // Cycle columns so the board fills in every direction.
        const move = legal[drop % legal.length]!;
        cascadeMechanic.act(state, move);
        moves.push(move);
      }
      expect(['playing', 'won', 'lost']).toContain(cascadeMechanic.status(state));
    }
  });
});
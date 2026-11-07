import { describe, expect, it } from 'vitest';
import type { Move } from '../../src/core/types';
import {
  blastMechanic,
  createBlastState,
  findLaunchTarget,
  generateBlastLevel,
  type BlastShooter,
  type BlastState,
} from '../../src/mechanics/blast/sim';

const shooter = (color: BlastShooter['color'], charges: number): BlastShooter => ({
  color,
  charges,
});

/** Column contents from bottom to top, as the player sees them. */
function column(state: BlastState, index: number): readonly (string | null)[] {
  return state.columnTiles[index]!;
}

describe('blast shooter: firing resolution', () => {
  it('clears consecutive same-colour tiles from the bottom and stops at a different colour', () => {
    const state = createBlastState({
      columnTiles: [['coral', 'coral', 'teal']],
      shooters: [shooter('coral', 3)],
    });

    const result = blastMechanic.act(state, { kind: 'fire', shooterIndex: 0, column: 0 });

    expect(result.accepted).toBe(true);
    expect(column(state, 0)).toEqual(['teal']);
    expect(state.cleared).toBe(2);
    expect(state.shooters[0]).toBeNull();
  });

  it('stops at the charge limit even when more matching tiles are stacked', () => {
    const state = createBlastState({
      columnTiles: [['coral', 'coral', 'coral']],
      shooters: [shooter('coral', 1)],
    });

    blastMechanic.act(state, { kind: 'fire', shooterIndex: 0, column: 0 });

    expect(column(state, 0)).toEqual(['coral', 'coral']);
    expect(state.cleared).toBe(1);
  });

  it('consumes the shooter without clearing anything when the bottom tile is another colour', () => {
    const state = createBlastState({
      columnTiles: [['teal', 'coral']],
      shooters: [shooter('coral', 2)],
    });

    const result = blastMechanic.act(state, { kind: 'fire', shooterIndex: 0, column: 0 });

    expect(result.accepted).toBe(true);
    expect(result.events.map((event) => event.type)).toEqual(['shot-wasted']);
    expect(column(state, 0)).toEqual(['teal', 'coral']);
    expect(state.cleared).toBe(0);
    expect(state.shooters[0]).toBeNull();
  });

  it('only touches the targeted column', () => {
    const state = createBlastState({
      columnTiles: [
        ['coral'],
        ['coral'],
      ],
      shooters: [shooter('coral', 1)],
    });

    blastMechanic.act(state, { kind: 'fire', shooterIndex: 0, column: 1 });

    expect(column(state, 0)).toEqual(['coral']);
    expect(column(state, 1)).toEqual([]);
  });
});

describe('blast shooter: rejected moves', () => {
  const cases: readonly { label: string; move: Move }[] = [
      { label: 'unknown move kind', move: { kind: 'paint', shooterIndex: 0, column: 0 } },
      { label: 'column out of range', move: { kind: 'fire', shooterIndex: 0, column: 9 } },
      { label: 'negative column', move: { kind: 'fire', shooterIndex: 0, column: -1 } },
      { label: 'shooter index out of range', move: { kind: 'fire', shooterIndex: 4, column: 0 } },
      { label: 'non-integer column', move: { kind: 'fire', shooterIndex: 0, column: 0.5 } },
    ];

  for (const testCase of cases) {
    it(`rejects ${testCase.label} and leaves the level untouched`, () => {
      const state = createBlastState({
        columnTiles: [['coral', 'teal']],
        shooters: [shooter('coral', 2), shooter('teal', 1)],
      });
      const before = blastMechanic.snapshot(state);

      const result = blastMechanic.act(state, testCase.move);

      expect(result.accepted).toBe(false);
      expect(typeof result.reason).toBe('string');
      expect(blastMechanic.snapshot(state)).toEqual(before);
      expect(blastMechanic.progress(state)).toEqual({ done: 0, total: 2 });
    });
  }

  it('rejects a shooter that was already consumed', () => {
    const state = createBlastState({
      columnTiles: [['coral']],
      shooters: [shooter('coral', 1)],
    });

    blastMechanic.act(state, { kind: 'fire', shooterIndex: 0, column: 0 });
    const before = blastMechanic.snapshot(state);
    const result = blastMechanic.act(state, { kind: 'fire', shooterIndex: 0, column: 0 });

    expect(result.accepted).toBe(false);
    expect(blastMechanic.snapshot(state)).toEqual(before);
  });
});

describe('blast shooter: level outcome', () => {
  it('reports playing, then won once the board is empty', () => {
    const state = createBlastState({
      columnTiles: [['coral']],
      shooters: [shooter('coral', 1)],
    });

    expect(blastMechanic.status(state)).toBe('playing');
    blastMechanic.act(state, { kind: 'fire', shooterIndex: 0, column: 0 });
    expect(blastMechanic.status(state)).toBe('won');
    expect(blastMechanic.progress(state)).toEqual({ done: 1, total: 1 });
  });

  it('reports lost immediately when no shooter can reach any column', () => {
    // The only shooter is coral but both columns are bottomed by another colour,
    // so nothing can ever be cleared: the level is dead on arrival.
    const state = createBlastState({
      columnTiles: [['teal', 'coral']],
      shooters: [shooter('coral', 2)],
    });

    expect(blastMechanic.status(state)).toBe('lost');
  });

  it('reports lost once the last usable shooter is spent with tiles left', () => {
    const state = createBlastState({
      columnTiles: [['coral'], ['teal']],
      shooters: [shooter('coral', 1)],
    });

    expect(blastMechanic.status(state)).toBe('playing');
    blastMechanic.act(state, { kind: 'launch', shooterIndex: 0 });
    expect(blastMechanic.status(state)).toBe('lost');
  });

  it('offers one automatic launch per shooter that has a target', () => {
    const state = createBlastState({
      columns: 2,
      columnTiles: [
        ['coral'],
        ['teal'],
      ],
      shooters: [shooter('coral', 1), shooter('teal', 1), shooter('amber', 1)],
    });

    const moves = blastMechanic.legalMoves(state);

    // The amber shooter has no column it could clear, so it offers nothing.
    expect(moves.map((move) => move.shooterIndex)).toEqual([0, 1]);
    for (const move of moves) {
      expect(move.kind).toBe('launch');
      expect(findLaunchTarget(state, move.shooterIndex as number)).not.toBeNull();
    }
  });
});

describe('blast shooter: automatic launch', () => {
  it('fires into the column where it clears the most tiles', () => {
    const state = createBlastState({
      columnTiles: [['coral'], ['coral', 'coral'], ['teal']],
      shooters: [shooter('coral', 3)],
    });

    const result = blastMechanic.act(state, { kind: 'launch', shooterIndex: 0 });

    expect(result.accepted).toBe(true);
    expect(result.events[0]?.type).toBe('tiles-cleared');
    expect(result.events[0]?.column).toBe(1);
    expect(column(state, 0)).toEqual(['coral']);
    expect(column(state, 1)).toEqual([]);
    expect(state.cleared).toBe(2);
  });

  it('breaks a tie by choosing the leftmost column', () => {
    const state = createBlastState({
      columnTiles: [['coral'], ['coral'], ['coral']],
      shooters: [shooter('coral', 1)],
    });

    blastMechanic.act(state, { kind: 'launch', shooterIndex: 0 });

    expect(column(state, 0)).toEqual([]);
    expect(column(state, 1)).toEqual(['coral']);
    expect(column(state, 2)).toEqual(['coral']);
  });

  it('counts tiles capped by its charges when comparing columns', () => {
    const state = createBlastState({
      columnTiles: [['coral', 'coral', 'coral'], ['coral', 'coral']],
      shooters: [shooter('coral', 2)],
    });

    blastMechanic.act(state, { kind: 'launch', shooterIndex: 0 });

    // Both columns offer 2 hits, so the leftmost wins and keeps one tile.
    expect(column(state, 0)).toEqual(['coral']);
    expect(column(state, 1)).toEqual(['coral', 'coral']);
  });

  it('never aims at a column whose bottom tile is another colour', () => {
    const state = createBlastState({
      columnTiles: [['teal', 'coral'], ['coral']],
      shooters: [shooter('coral', 2)],
    });

    blastMechanic.act(state, { kind: 'launch', shooterIndex: 0 });

    expect(column(state, 0)).toEqual(['teal', 'coral']);
    expect(column(state, 1)).toEqual([]);
  });

  it('refuses the launch and keeps the shooter when no column matches', () => {
    const state = createBlastState({
      columnTiles: [['teal']],
      shooters: [shooter('coral', 3)],
    });
    const before = blastMechanic.snapshot(state);

    const result = blastMechanic.act(state, { kind: 'launch', shooterIndex: 0 });

    expect(result.accepted).toBe(false);
    expect(typeof result.reason).toBe('string');
    expect(blastMechanic.snapshot(state)).toEqual(before);
    expect(state.shooters[0]).not.toBeNull();
  });

  it('reports lost when shooters remain but none of them has a target', () => {
    const state = createBlastState({
      columnTiles: [['teal']],
      shooters: [shooter('coral', 1)],
    });

    expect(blastMechanic.status(state)).toBe('lost');
    expect(blastMechanic.legalMoves(state)).toEqual([]);
  });
});

describe('blast shooter: generated levels', () => {
  it('is deterministic for a given seed', () => {
    const first = generateBlastLevel(1234);
    const second = generateBlastLevel(1234);

    expect(first.state).toEqual(second.state);
    expect(first.solution).toEqual(second.solution);
  });

  it('produces a different level for a different seed', () => {
    expect(generateBlastLevel(1).state).not.toEqual(generateBlastLevel(2).state);
  });

  for (const seed of [1, 7, 42, 99, 1234]) {
    it(`generates a solvable level for seed ${seed}`, () => {
      const { state, solution } = generateBlastLevel(seed, { columns: 5, maxHeight: 4, split: 2 });
      const expectedTiles = state.totalTiles;

      expect(expectedTiles).toBeGreaterThan(0);

      for (const step of solution) {
        const result = blastMechanic.act(state, {
          kind: 'fire',
          shooterIndex: step.shooterIndex,
          column: step.column,
        });
        expect(result.accepted).toBe(true);
      }

      expect(state.cleared).toBe(expectedTiles);
      expect(blastMechanic.status(state)).toBe('won');
    });
  }

  for (const seed of [1, 7, 42, 99, 1234]) {
    it(`is completable using only automatic launches for seed ${seed}`, () => {
      const { state, solution } = generateBlastLevel(seed, {
        columns: 5,
        maxHeight: 4,
        split: 2,
      });

      // The player never picks a column, so the shipped rack order alone has to
      // be enough to finish the level.
      for (const step of solution) {
        const result = blastMechanic.act(state, {
          kind: 'launch',
          shooterIndex: step.shooterIndex,
        });
        expect(result.accepted).toBe(true);
      }

      expect(blastMechanic.status(state)).toBe('won');
    });
  }

  it('keeps every column within the requested height budget and accounts for every tile', () => {
    const { state, solution } = generateBlastLevel(2026, { columns: 5, maxHeight: 4, split: 2 });
    const columnsWithTiles = state.columnTiles.filter((tiles) => tiles.length > 0);

    expect(state.columnTiles).toHaveLength(5);
    expect(columnsWithTiles).toHaveLength(5);
    for (const tiles of state.columnTiles) {
      expect(tiles.length).toBeGreaterThanOrEqual(1);
      expect(tiles.length).toBeLessThanOrEqual(4);
    }
    expect(state.totalTiles).toBe(
      state.columnTiles.reduce((sum, tiles) => sum + tiles.length, 0),
    );
    expect(state.shooters).toHaveLength(solution.length);
    expect(state.shooters.every((entry) => entry !== null)).toBe(true);
  });
});

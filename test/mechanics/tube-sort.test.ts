import { describe, expect, it } from 'vitest';
import type { Move, TileColor } from '../../src/core/types';
import {
  createTubeSortState,
  generateTubeSortLevel,
  isTubeDone,
  legalPours,
  poursFrom,
  solveTubeSort,
  topRun,
  tubeSortMechanic,
  type TubeSortState,
} from '../../src/mechanics/tube-sort/sim';

const pour = (from: number, to: number): Move => ({ kind: 'pour', from, to });

const layersOf = (state: TubeSortState): Map<TileColor, number> => {
  const counts = new Map<TileColor, number>();
  for (const layer of state.tubes.flat()) {
    counts.set(layer, (counts.get(layer) ?? 0) + 1);
  }
  return counts;
};

describe('tube sort: reading a tube', () => {
  it('counts the run of matching layers on top', () => {
    expect(topRun(['coral', 'coral', 'teal', 'teal'])).toEqual({ color: 'teal', count: 2 });
    expect(topRun(['coral'])).toEqual({ color: 'coral', count: 1 });
    expect(topRun([])).toEqual({ color: null, count: 0 });
  });
});

describe('tube sort: pouring', () => {
  it('moves the whole matching run onto a matching tube', () => {
    const state = createTubeSortState({
      capacity: 4,
      tubes: [
        ['coral', 'coral', 'teal', 'teal'],
        [],
      ],
    });

    const result = tubeSortMechanic.act(state, pour(0, 1));

    expect(result.accepted).toBe(true);
    expect(result.events[0]).toMatchObject({ type: 'pour', color: 'teal', count: 2 });
    expect(state.tubes[0]).toEqual(['coral', 'coral']);
    expect(state.tubes[1]).toEqual(['teal', 'teal']);
  });

  it('moves only what fits in the destination', () => {
    const state = createTubeSortState({
      capacity: 4,
      tubes: [
        ['teal', 'teal', 'teal'],
        // Same colour on top is what makes it a legal destination; only one
        // layer of room is left, so only one layer moves.
        ['coral', 'teal', 'teal'],
      ],
    });

    tubeSortMechanic.act(state, pour(0, 1));

    expect(state.tubes[0]).toEqual(['teal', 'teal']);
    expect(state.tubes[1]).toEqual(['coral', 'teal', 'teal', 'teal']);
    expect(isTubeDone(state, 1)).toBe(false);
  });

  it('reports a completed tube', () => {
    const state = createTubeSortState({
      capacity: 3,
      tubes: [
        ['coral', 'coral'],
        ['coral'],
      ],
    });

    const result = tubeSortMechanic.act(state, pour(1, 0));

    expect(result.events.map((event) => event.type)).toEqual(['pour', 'tube-complete']);
    expect(tubeSortMechanic.progress(state)).toEqual({ done: 1, total: 1 });
  });

  it('refuses illegal pours and leaves every tube untouched', () => {
    const state = createTubeSortState({
      capacity: 2,
      tubes: [
        ['coral', 'coral'],
        ['teal', 'teal'],
        ['coral'],
      ],
    });
    const before = tubeSortMechanic.snapshot(state);

    for (const move of [
      { kind: 'pour', from: 0, to: 0 },
      { kind: 'pour', from: 1, to: 2 },
      { kind: 'pour', from: 0, to: 1 },
      { kind: 'pour', from: 2, to: 2 },
      { kind: 'pour', from: 0, to: 9 },
      { kind: 'pour', from: -1, to: 0 },
      { kind: 'pour', from: 0.5, to: 1 },
      { kind: 'pour', from: '0', to: 1 },
      { kind: 'stir', from: 0, to: 1 },
    ] satisfies Move[]) {
      expect(tubeSortMechanic.act(state, move).accepted).toBe(false);
    }

    expect(tubeSortMechanic.snapshot(state)).toEqual(before);
  });

  it('refuses to fill a full tube even when the colour matches', () => {
    const state = createTubeSortState({
      capacity: 2,
      tubes: [
        ['coral', 'coral'],
        ['coral'],
      ],
    });
    const before = tubeSortMechanic.snapshot(state);

    expect(tubeSortMechanic.act(state, pour(1, 0)).accepted).toBe(false);
    expect(tubeSortMechanic.snapshot(state)).toEqual(before);
  });

  it('refuses to pour from an empty tube', () => {
    const state = createTubeSortState({ capacity: 2, tubes: [[], ['coral']] });

    expect(tubeSortMechanic.act(state, pour(0, 1)).accepted).toBe(false);
    expect(poursFrom(state, 0)).toEqual([]);
  });
});

describe('tube sort: outcome', () => {
  it('wins when every tube is empty or holds a single colour', () => {
    const state = createTubeSortState({
      capacity: 2,
      tubes: [
        ['coral', 'coral'],
        ['teal', 'teal'],
        [],
      ],
    });

    expect(tubeSortMechanic.status(state)).toBe('won');
    expect(tubeSortMechanic.progress(state)).toEqual({ done: 2, total: 2 });
  });

  it('loses when nothing can be poured and the board is not sorted', () => {
    const state = createTubeSortState({
      capacity: 2,
      tubes: [
        ['coral', 'teal'],
        ['teal', 'coral'],
      ],
    });

    expect(legalPours(state)).toEqual([]);
    expect(tubeSortMechanic.status(state)).toBe('lost');
  });

  it('stays playing while a legal pour exists', () => {
    const state = createTubeSortState({
      capacity: 3,
      tubes: [
        ['coral', 'teal'],
        ['teal'],
        [],
      ],
    });

    expect(tubeSortMechanic.status(state)).toBe('playing');
  });
});

describe('tube sort: generated levels', () => {
  it('is deterministic for a given seed', () => {
    expect(generateTubeSortLevel(11).state).toEqual(generateTubeSortLevel(11).state);
  });

  it('deals one full tube worth of layers per colour plus the empty tubes', () => {
    const { state } = generateTubeSortLevel(77, {
      colors: ['coral', 'teal', 'amber'],
      capacity: 4,
      emptyTubes: 2,
    });

    expect(state.tubes).toHaveLength(5);
    expect(state.tubes.filter((tube) => tube.length === 0)).toHaveLength(2);
    expect([...layersOf(state).entries()].sort()).toEqual([
      ['amber', 4],
      ['coral', 4],
      ['teal', 4],
    ]);
    for (const tube of state.tubes) {
      expect(tube.length).toBeLessThanOrEqual(4);
    }
  });

  for (const seed of [2, 11, 77, 404, 9001]) {
    it(`only ships levels it can prove solvable for seed ${seed}`, () => {
      const { state } = generateTubeSortLevel(seed, {
        colors: ['coral', 'teal', 'amber', 'violet'],
        capacity: 4,
        emptyTubes: 2,
      });

      expect(tubeSortMechanic.status(state)).toBe('playing');

      const solution = solveTubeSort(state);
      expect(solution).not.toBeNull();

      for (const step of solution!) {
        const result = tubeSortMechanic.act(state, pour(step.from, step.to));
        expect(result.accepted).toBe(true);
      }

      expect(tubeSortMechanic.status(state)).toBe('won');
    });
  }

  it('never starts already solved', () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const { state } = generateTubeSortLevel(seed, {
        colors: ['coral', 'teal'],
        capacity: 3,
        emptyTubes: 2,
      });
      expect(tubeSortMechanic.status(state)).toBe('playing');
    }
  });
});

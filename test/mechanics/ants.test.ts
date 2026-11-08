import { describe, expect, it } from 'vitest';
import type { Move } from '../../src/core/types';
import {
  antsInReserve,
  antsMechanic,
  createAntsState,
  findAntTarget,
  generateAntsLevel,
  isReachable,
  usableBoxes,
  type AntsState,
} from '../../src/mechanics/ants/sim';

const open = (box: number): Move => ({ kind: 'open-box', box });

function settle(state: AntsState): void {
  let guard = 0;
  while (guard < 40000) {
    guard += 1;
    const canFall = state.grid.some((row, index) =>
      row.some((cell, column) => cell !== null && state.grid[index + 1]?.[column] === null),
    );
    const pending = state.boxes.some(
      (box) => box.ants > 0 && findAntTarget(state, box.color) !== null,
    );
    if (!pending && !canFall) {
      return;
    }
    antsMechanic.tick?.(state, state.stepMs);
  }
}

describe('ants: what can be reached', () => {
  it('only reaches a pixel with a free side', () => {
    const state = createAntsState({
      grid: [
        ['coral', 'coral', 'coral'],
        ['coral', 'coral', 'coral'],
        ['coral', 'coral', 'coral'],
      ],
      boxes: [{ color: 'coral', pending: [5] }],
      quota: 9,
    });

    // The middle pixel is walled in on all four sides.
    expect(isReachable(state, 1, 1)).toBe(false);
    // The centre of an edge has a free side.
    expect(isReachable(state, 0, 1)).toBe(true);
    expect(isReachable(state, 2, 1)).toBe(true);
  });

  it('never picks a walled-in pixel, only an exposed one of its colour', () => {
    const state = createAntsState({
      grid: [
        ['coral', 'teal', 'coral'],
        ['teal', 'coral', 'teal'],
        ['coral', 'teal', 'coral'],
      ],
      boxes: [{ color: 'coral', pending: [5] }],
      quota: 5,
    });

    const target = findAntTarget(state, 'coral');

    expect(target).not.toBeNull();
    expect(isReachable(state, target!.row, target!.column)).toBe(true);
    // Bottom row first, then leftmost.
    expect(target).toEqual({ row: 2, column: 0 });
  });

  it('opens up the inside as the outside is peeled away', () => {
    const state = createAntsState({
      grid: [
        ['coral', 'coral', 'coral'],
        ['coral', 'coral', 'coral'],
        ['coral', 'coral', 'coral'],
      ],
      boxes: [{ color: 'coral', pending: [9] }],
      quota: 9,
      antMs: 10,
      stepMs: 10,
    });

    expect(isReachable(state, 1, 1)).toBe(false);

    antsMechanic.act(state, open(0));
    settle(state);

    expect(state.removed).toBe(9);
    expect(state.grid.flat().filter((cell) => cell !== null)).toHaveLength(0);
  });
});

describe('ants: the box stack', () => {
  it('spends the top box whole and pushes the next one up', () => {
    const state = createAntsState({
      grid: [['coral']],
      boxes: [{ color: 'coral', pending: [12, 30] }],
      quota: 1,
    });

    const result = antsMechanic.act(state, open(0));

    expect(result.accepted).toBe(true);
    expect(result.events[0]).toMatchObject({ type: 'box-opened', count: 12, nextBox: 30 });
    expect(state.boxes[0]?.ants).toBe(12);
    expect(state.boxes[0]?.pending).toEqual([30]);
    expect(antsInReserve(state)).toBe(30);
  });

  it('refuses a colour with no boxes left and leaves the state untouched', () => {
    const state = createAntsState({
      grid: [['coral', 'teal']],
      boxes: [
        { color: 'coral', pending: [] },
        { color: 'teal', pending: [9] },
      ],
      quota: 1,
    });
    const before = antsMechanic.snapshot(state);

    expect(antsMechanic.act(state, open(0)).accepted).toBe(false);
    expect(antsMechanic.act(state, { kind: 'open-box', box: 9 }).accepted).toBe(false);
    expect(antsMechanic.act(state, { kind: 'poke', box: 1 }).accepted).toBe(false);
    expect(antsMechanic.snapshot(state)).toEqual(before);
    expect(usableBoxes(state)).toEqual([1]);
  });
});

describe('ants: carrying pixels', () => {
  it('spends one ant per pixel and never refills the box', () => {
    const state = createAntsState({
      grid: [
        ['coral', 'coral', 'coral'],
        [null, null, null],
      ],
      boxes: [{ color: 'coral', pending: [2] }],
      quota: 3,
      antMs: 100,
      stepMs: 100,
    });

    antsMechanic.act(state, open(0));
    settle(state);

    expect(state.removed).toBe(2);
    expect(state.boxes[0]?.ants).toBe(0);
    expect(antsMechanic.status(state)).toBe('lost');
  });

  it('only carries its own colour', () => {
    const state = createAntsState({
      grid: [['teal', 'coral']],
      boxes: [{ color: 'coral', pending: [3] }],
      quota: 2,
      antMs: 100,
      stepMs: 100,
    });

    antsMechanic.act(state, open(0));
    settle(state);

    expect(state.removed).toBe(1);
    expect(state.grid[0]?.[0]).toBe('teal');
  });

  it('makes pixels above fall once the ones below are gone', () => {
    const state = createAntsState({
      grid: [['coral'], ['coral'], ['coral']],
      boxes: [{ color: 'coral', pending: [1] }],
      quota: 3,
      antMs: 100,
      stepMs: 100,
    });

    antsMechanic.act(state, open(0));
    antsMechanic.tick?.(state, 100);
    expect(state.grid[2]).toEqual([null]);

    antsMechanic.tick?.(state, 100);
    expect(state.grid[0]).toEqual([null]);
    expect(state.grid[2]).toEqual(['coral']);
  });
});

describe('ants: outcome', () => {
  it('wins on reaching the quota', () => {
    const state = createAntsState({
      grid: [['coral', 'coral']],
      boxes: [{ color: 'coral', pending: [5] }],
      quota: 1,
      antMs: 100,
      stepMs: 100,
    });

    antsMechanic.act(state, open(0));
    antsMechanic.tick?.(state, 100);

    expect(state.removed).toBe(1);
    expect(antsMechanic.status(state)).toBe('won');
    expect(antsMechanic.progress(state)).toEqual({ done: 1, total: 1 });
  });

  it('loses when the boxes and the working ants are spent short of the quota', () => {
    const state = createAntsState({
      grid: [
        ['teal'],
        ['teal'],
      ],
      boxes: [{ color: 'coral', pending: [] }],
      quota: 2,
    });

    expect(antsMechanic.status(state)).toBe('lost');
  });
});

describe('ants: generated levels', () => {
  it('is deterministic for a given seed', () => {
    expect(generateAntsLevel(7, { columns: 20, rows: 24, antsPerBox: 12 })).toEqual(
      generateAntsLevel(7, { columns: 20, rows: 24, antsPerBox: 12 }),
    );
  });

  it('stacks several boxes per colour and never starts already solved', () => {
    const state = generateAntsLevel(7, {
      columns: 26,
      rows: 30,
      boxesPerColor: 3,
      antsPerBox: 24,
      quotaShare: 0.7,
    });

    expect(state.totalPixels).toBeGreaterThan(200);
    expect(state.boxes).toHaveLength(4);
    for (const box of state.boxes) {
      expect(box.pending).toHaveLength(3);
      expect(box.pending[0]).toBeGreaterThan(4);
    }
    expect(state.quota).toBeGreaterThan(0);
    expect(antsMechanic.status(state)).toBe('playing');
  });

  for (const seed of [3, 7, 21]) {
    it(`only ships a quota the boxes can actually deliver for seed ${seed}`, () => {
      const state = generateAntsLevel(seed, {
        columns: 26,
        rows: 30,
        boxesPerColor: 3,
        antsPerBox: 24,
        quotaShare: 0.7,
      });

      const probe = createAntsState({
        grid: state.grid,
        boxes: state.boxes.map((box) => ({ color: box.color, pending: box.pending })),
        quota: state.totalPixels,
        antMs: state.antMs,
        stepMs: state.stepMs,
      });

      for (let index = 0; index < probe.boxes.length; index += 1) {
        while ((probe.boxes[index]!.pending[0] ?? 0) > 0) {
          if (!antsMechanic.act(probe, open(index)).accepted) {
            break;
          }
        }
      }
      settle(probe);

      expect(state.quota).toBeLessThanOrEqual(probe.removed);
    });
  }
});

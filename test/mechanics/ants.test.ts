import { describe, expect, it } from 'vitest';
import type { Move } from '../../src/core/types';
import {
  antsMechanic,
  createAntsState,
  findAntTarget,
  generateAntsLevel,
  openableBoxes,
  type AntsState,
} from '../../src/mechanics/ants/sim';

const open = (box: number): Move => ({ kind: 'open-box', box });

function clone(state: AntsState): AntsState {
  return createAntsState({
    grid: state.grid,
    boxes: state.boxes.map((box) => ({ color: box.color, ants: box.ants })),
    maxOpenBoxes: state.maxOpenBoxes,
    reach: state.reach,
    quota: state.quota,
    antMs: state.antMs,
    stepMs: state.stepMs,
  });
}

function runUntilSettled(state: AntsState): void {
  let guard = 0;
  while (guard < 20000) {
    guard += 1;
    const canFall = state.grid.some((row, index) =>
      row.some((cell, column) => cell !== null && state.grid[index + 1]?.[column] === null),
    );
    const pending = state.boxes.some((box) => {
      if (!box.open || box.ants <= 0) {
        return false;
      }
      return findAntTarget(state, box.color) !== null;
    });
    if (!pending && !canFall) {
      return;
    }
    antsMechanic.tick?.(state, state.stepMs);
  }
}

describe('ants: choosing what an ant carries', () => {
  it('takes the pixel of its colour closest to the hole', () => {
    const state = createAntsState({
      grid: [
        ['coral', null, 'coral'],
        [null, null, null],
        [null, 'coral', null],
      ],
      boxes: [{ color: 'coral', ants: 5 }],
      reach: 3,
      quota: 3,
    });

    // Bottom row wins, then the leftmost column.
    expect(findAntTarget(state, 'coral')).toEqual({ row: 2, column: 1 });
  });

  it('only sees the rows within reach, so gravity is what brings pixels down', () => {
    const state = createAntsState({
      grid: [
        ['coral'],
        [null],
        [null],
        [null],
      ],
      boxes: [{ color: 'coral', ants: 5 }],
      reach: 2,
      quota: 1,
    });

    expect(findAntTarget(state, 'coral')).toBeNull();

    const opened = clone(state);
    antsMechanic.act(opened, open(0));
    runUntilSettled(opened);

    // Once it falls into range, it is carried away.
    expect(findAntTarget(opened, 'coral')).toBeNull();
    expect(opened.removed).toBe(1);
  });
});

describe('ants: opening a box', () => {
  it('opens the box and counts it against the budget', () => {
    const state = createAntsState({
      grid: [['coral', 'teal']],
      boxes: [
        { color: 'coral', ants: 3 },
        { color: 'teal', ants: 3 },
        { color: 'amber', ants: 3 },
      ],
      maxOpenBoxes: 2,
      quota: 1,
      reach: 1,
    });

    const result = antsMechanic.act(state, open(0));

    expect(result.accepted).toBe(true);
    expect(result.events[0]?.type).toBe('box-opened');
    expect(state.boxes[0]?.open).toBe(true);
    expect(state.openedBoxes).toBe(1);
  });

  it('refuses a second open, an empty box and one too many', () => {
    const state = createAntsState({
      grid: [['coral', 'teal', 'amber']],
      boxes: [
        { color: 'coral', ants: 3 },
        { color: 'teal', ants: 0 },
        { color: 'amber', ants: 3 },
      ],
      maxOpenBoxes: 1,
      quota: 1,
      reach: 1,
    });
    antsMechanic.act(state, open(0));
    const before = antsMechanic.snapshot(state);

    expect(antsMechanic.act(state, open(0)).accepted).toBe(false);
    expect(antsMechanic.act(state, open(1)).accepted).toBe(false);
    expect(antsMechanic.act(state, open(2)).accepted).toBe(false);
    expect(antsMechanic.act(state, { kind: 'poke', box: 0 }).accepted).toBe(false);
    expect(antsMechanic.snapshot(state)).toEqual(before);
    expect(openableBoxes(state)).toEqual([]);
  });
});

describe('ants: carrying pixels', () => {
  it('spends one ant per pixel and never refills the box', () => {
    const state = createAntsState({
      grid: [
        ['coral', 'coral', 'coral'],
        [null, null, null],
      ],
      boxes: [{ color: 'coral', ants: 2 }],
      reach: 2,
      quota: 5,
      antMs: 100,
      stepMs: 100,
    });

    antsMechanic.act(state, open(0));
    runUntilSettled(state);

    expect(state.removed).toBe(2);
    expect(state.boxes[0]?.ants).toBe(0);
    // The box is spent, so the level cannot reach its quota any more.
    expect(antsMechanic.status(state)).toBe('lost');
  });

  it('only carries its own colour', () => {
    const state = createAntsState({
      grid: [['teal', 'coral']],
      boxes: [{ color: 'coral', ants: 3 }],
      reach: 1,
      quota: 2,
      antMs: 100,
      stepMs: 100,
    });

    antsMechanic.act(state, open(0));
    runUntilSettled(state);

    expect(state.removed).toBe(1);
    expect(state.grid[0]?.[0]).toBe('teal');
  });

  it('makes pixels above fall once the ones below are gone', () => {
    const state = createAntsState({
      grid: [
        ['coral'],
        ['coral'],
        ['coral'],
      ],
      boxes: [{ color: 'coral', ants: 1 }],
      reach: 1,
      quota: 3,
      antMs: 100,
      stepMs: 100,
    });

    antsMechanic.act(state, open(0));

    // First the ant carries the bottom pixel away.
    antsMechanic.tick?.(state, 100);
    expect(state.grid[2]).toEqual([null]);

    // Then gravity brings the stack down one row per step.
    antsMechanic.tick?.(state, 100);
    expect(state.grid[0]).toEqual([null]);
    expect(state.grid[2]).toEqual(['coral']);
  });
});

describe('ants: outcome', () => {
  it('wins on reaching the quota', () => {
    const state = createAntsState({
      grid: [['coral', 'coral']],
      boxes: [{ color: 'coral', ants: 5 }],
      reach: 1,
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

  it('loses when the colony cannot reach its colour and no box is left to open', () => {
    const state = createAntsState({
      grid: [
        ['teal'],
        ['teal'],
      ],
      boxes: [{ color: 'coral', ants: 5, open: true }],
      maxOpenBoxes: 1,
      reach: 1,
      quota: 2,
    });

    expect(openableBoxes(state)).toEqual([]);
    expect(antsMechanic.status(state)).toBe('lost');
  });

  it('stays playing while an open box still has ants and work', () => {
    const state = createAntsState({
      grid: [
        ['coral'],
        ['coral'],
      ],
      boxes: [{ color: 'coral', ants: 1 }],
      maxOpenBoxes: 1,
      reach: 2,
      quota: 2,
    });

    expect(antsMechanic.status(state)).toBe('playing');
  });
});

describe('ants: generated levels', () => {
  it('is deterministic for a given seed', () => {
    expect(generateAntsLevel(7, { columns: 12, rows: 14, reach: 4 })).toEqual(
      generateAntsLevel(7, { columns: 12, rows: 14, reach: 4 }),
    );
  });

  it('paints a picture big enough to last', () => {
    const state = generateAntsLevel(7, { columns: 15, rows: 18, reach: 5 });
    const filled = state.grid.flat().filter((cell) => cell !== null).length;

    expect(filled).toBe(state.totalPixels);
    expect(state.totalPixels).toBeGreaterThan(150);
    expect(state.boxes).toHaveLength(4);
    for (const box of state.boxes) {
      expect(box.ants).toBeGreaterThan(10);
    }
  });

  for (const seed of [3, 7, 21, 99, 404]) {
    it(`only ships a quota some pair of boxes can actually deliver for seed ${seed}`, () => {
      const state = generateAntsLevel(seed, {
        columns: 15,
        rows: 18,
        reach: 5,
        quotaShare: 0.7,
        maxOpenBoxes: 2,
      });

      // Play every pair the player is allowed to open and keep the best result.
      let best = 0;
      for (let first = 0; first < state.boxes.length; first += 1) {
        for (let second = first; second < state.boxes.length; second += 1) {
          const probe = clone(state);
          antsMechanic.act(probe, open(first));
          if (second !== first) {
            antsMechanic.act(probe, open(second));
          }
          runUntilSettled(probe);
          best = Math.max(best, probe.removed);
        }
      }

      expect(state.quota).toBeGreaterThan(0);
      expect(state.quota).toBeLessThanOrEqual(best);
      expect(antsMechanic.status(state)).toBe('playing');
    });
  }
});

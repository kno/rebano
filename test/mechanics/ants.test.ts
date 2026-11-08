import { describe, expect, it } from 'vitest';
import type { Move } from '../../src/core/types';
import {
  antsMechanic,
  createAntsState,
  findAntTarget,
  generateAntsLevel,
  sendableBoxes,
  type AntsState,
} from '../../src/mechanics/ants/sim';

const send = (box: number): Move => ({ kind: 'send-squad', box });

function clone(state: AntsState): AntsState {
  return createAntsState({
    grid: state.grid,
    boxes: state.boxes.map((box) => ({ color: box.color, ants: box.ants })),
    reserve: state.reserve,
    squadSize: state.squadSize,
    reach: state.reach,
    quota: state.quota,
    antMs: state.antMs,
    stepMs: state.stepMs,
  });
}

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

describe('ants: what an ant carries', () => {
  it('takes the pixel of its colour closest to the hole', () => {
    const state = createAntsState({
      grid: [
        ['coral', null, 'coral'],
        [null, 'coral', null],
      ],
      boxes: [{ color: 'coral' }],
      reach: 2,
      quota: 3,
    });

    // Bottom row wins, then the leftmost column.
    expect(findAntTarget(state, 'coral')).toEqual({ row: 1, column: 1 });
  });

  it('only sees the rows within reach', () => {
    const state = createAntsState({
      grid: [['coral'], [null], [null], [null]],
      boxes: [{ color: 'coral' }],
      reach: 2,
      quota: 1,
    });

    expect(findAntTarget(state, 'coral')).toBeNull();
  });
});

describe('ants: spending the colony', () => {
  it('sends one squad and takes those ants out of the nest', () => {
    const state = createAntsState({
      grid: [['coral']],
      boxes: [{ color: 'coral' }],
      reserve: 30,
      squadSize: 12,
      reach: 1,
      quota: 1,
    });

    const result = antsMechanic.act(state, send(0));

    expect(result.accepted).toBe(true);
    expect(result.events[0]).toMatchObject({ type: 'squad-sent', count: 12 });
    expect(state.boxes[0]?.ants).toBe(12);
    expect(state.reserve).toBe(18);
  });

  it('sends only what is left when the nest runs low', () => {
    const state = createAntsState({
      grid: [['coral']],
      boxes: [{ color: 'coral' }],
      reserve: 5,
      squadSize: 12,
      reach: 1,
      quota: 1,
    });

    antsMechanic.act(state, send(0));

    expect(state.boxes[0]?.ants).toBe(5);
    expect(state.reserve).toBe(0);
  });

  it('refuses to send from an empty nest and leaves everything untouched', () => {
    const state = createAntsState({
      grid: [['coral']],
      boxes: [{ color: 'coral' }],
      reserve: 0,
      reach: 1,
      quota: 1,
    });
    const before = antsMechanic.snapshot(state);

    expect(antsMechanic.act(state, send(0)).accepted).toBe(false);
    expect(antsMechanic.act(state, { kind: 'send-squad', box: 9 }).accepted).toBe(false);
    expect(antsMechanic.act(state, { kind: 'poke', box: 0 }).accepted).toBe(false);
    expect(antsMechanic.snapshot(state)).toEqual(before);
    expect(sendableBoxes(state)).toEqual([]);
  });
});

describe('ants: carrying pixels', () => {
  it('spends one ant per pixel and never refills the queue', () => {
    const state = createAntsState({
      grid: [
        ['coral', 'coral', 'coral'],
        [null, null, null],
      ],
      boxes: [{ color: 'coral' }],
      reserve: 2,
      squadSize: 2,
      reach: 2,
      quota: 5,
      antMs: 100,
      stepMs: 100,
    });

    antsMechanic.act(state, send(0));
    settle(state);

    expect(state.removed).toBe(2);
    expect(state.boxes[0]?.ants).toBe(0);
    expect(antsMechanic.status(state)).toBe('lost');
  });

  it('only carries its own colour', () => {
    const state = createAntsState({
      grid: [['teal', 'coral']],
      boxes: [{ color: 'coral' }],
      reserve: 3,
      squadSize: 3,
      reach: 1,
      quota: 2,
      antMs: 100,
      stepMs: 100,
    });

    antsMechanic.act(state, send(0));
    settle(state);

    expect(state.removed).toBe(1);
    expect(state.grid[0]?.[0]).toBe('teal');
  });

  it('makes pixels above fall once the ones below are gone', () => {
    const state = createAntsState({
      grid: [['coral'], ['coral'], ['coral']],
      boxes: [{ color: 'coral' }],
      reserve: 1,
      squadSize: 1,
      reach: 1,
      quota: 3,
      antMs: 100,
      stepMs: 100,
    });

    antsMechanic.act(state, send(0));
    antsMechanic.tick?.(state, 100);
    expect(state.grid[2]).toEqual([null]);

    antsMechanic.tick?.(state, 100);
    expect(state.grid[0]).toEqual([null]);
    expect(state.grid[2]).toEqual(['coral']);
  });

  it('waits instead of wasting ants when its colour is out of reach', () => {
    const state = createAntsState({
      grid: [
        ['teal'],
        [null],
        [null],
        [null],
      ],
      boxes: [{ color: 'teal' }],
      reserve: 4,
      squadSize: 4,
      reach: 2,
      quota: 1,
      antMs: 100,
      stepMs: 100,
    });

    antsMechanic.act(state, send(0));
    settle(state);

    // The pixel fell into reach and was taken by exactly one ant.
    expect(state.removed).toBe(1);
    expect(state.boxes[0]?.ants).toBe(3);
  });
});

describe('ants: outcome', () => {
  it('wins on reaching the quota', () => {
    const state = createAntsState({
      grid: [['coral', 'coral']],
      boxes: [{ color: 'coral' }],
      reserve: 5,
      squadSize: 5,
      reach: 1,
      quota: 1,
      antMs: 100,
      stepMs: 100,
    });

    antsMechanic.act(state, send(0));
    antsMechanic.tick?.(state, 100);

    expect(state.removed).toBe(1);
    expect(antsMechanic.status(state)).toBe('won');
    expect(antsMechanic.progress(state)).toEqual({ done: 1, total: 1 });
  });

  it('loses when the nest and the queues are spent and the quota is out of reach', () => {
    const state = createAntsState({
      grid: [
        ['teal'],
        ['teal'],
      ],
      boxes: [{ color: 'coral' }],
      reserve: 0,
      reach: 2,
      quota: 2,
    });

    expect(antsMechanic.status(state)).toBe('lost');
  });
});

describe('ants: generated levels', () => {
  it('is deterministic for a given seed', () => {
    expect(generateAntsLevel(7, { columns: 20, rows: 24, colony: 200 })).toEqual(
      generateAntsLevel(7, { columns: 20, rows: 24, colony: 200 }),
    );
  });

  it('paints a fine picture with a colony big enough to work it', () => {
    const state = generateAntsLevel(7, {
      columns: 26,
      rows: 30,
      reach: 6,
      colony: 320,
      quotaShare: 0.7,
    });
    const filled = state.grid.flat().filter((cell) => cell !== null).length;

    expect(filled).toBe(state.totalPixels);
    expect(state.totalPixels).toBeGreaterThan(300);
    expect(state.reserve).toBe(320);
    expect(state.boxes).toHaveLength(4);
  });

  for (const seed of [3, 7, 21, 99]) {
    it(`only ships a quota the colony can actually deliver for seed ${seed}`, () => {
      const state = generateAntsLevel(seed, {
        columns: 26,
        rows: 30,
        reach: 6,
        colony: 320,
        squadSize: 14,
        quotaShare: 0.7,
      });

      // Spend the whole colony proportionally and see what the ants deliver.
      const counts = state.boxes.map((box) => {
        let count = 0;
        for (const row of state.grid) {
          for (const cell of row) {
            if (cell === box.color) {
              count += 1;
            }
          }
        }
        return count;
      });
      const total = counts.reduce((sum, count) => sum + count, 0);

      const probe = clone(state);
      counts.forEach((count, index) => {
        const share = Math.round((count / total) * state.reserve);
        for (let spent = 0; spent < share; spent += state.squadSize) {
          antsMechanic.act(probe, send(index));
        }
      });
      settle(probe);

      expect(state.quota).toBeGreaterThan(0);
      expect(state.quota).toBeLessThanOrEqual(probe.removed);
      expect(antsMechanic.status(state)).toBe('playing');
    });
  }
});

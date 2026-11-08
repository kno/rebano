import { describe, expect, it } from 'vitest';
import type { Move } from '../../src/core/types';
import {
  antsInBoxes,
  antsMechanic,
  antsOfColor,
  createAntsState,
  findAntTarget,
  generateAntsLevel,
  isReachable,
  usableStacks,
  type AntsState,
} from '../../src/mechanics/ants/sim';

const open = (stack: number): Move => ({ kind: 'open-box', stack });

function settle(state: AntsState): void {
  let guard = 0;
  while (guard < 60000) {
    guard += 1;
    const canFall = state.grid.some((row, index) =>
      row.some((cell, column) => cell !== null && state.grid[index + 1]?.[column] === null),
    );
    const pending = state.workers.some(
      (worker) => worker.ants > 0 && findAntTarget(state, worker.color) !== null,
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
      stacks: [{ boxes: [{ color: 'coral', ants: 5 }] }],
      quota: 9,
    });

    expect(isReachable(state, 1, 1)).toBe(false);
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
      stacks: [{ boxes: [{ color: 'coral', ants: 5 }] }],
      quota: 5,
    });

    const target = findAntTarget(state, 'coral');

    expect(target).not.toBeNull();
    expect(isReachable(state, target!.row, target!.column)).toBe(true);
    expect(target).toEqual({ row: 2, column: 0 });
  });

  it('opens up the inside as the outside is peeled away', () => {
    const state = createAntsState({
      grid: [
        ['coral', 'coral', 'coral'],
        ['coral', 'coral', 'coral'],
        ['coral', 'coral', 'coral'],
      ],
      stacks: [
        { boxes: [
          { color: 'coral', ants: 5 },
          { color: 'coral', ants: 4 },
        ] },
      ],
      quota: 9,
      antMs: 10,
      stepMs: 10,
    });

    expect(isReachable(state, 1, 1)).toBe(false);

    antsMechanic.act(state, open(0));
    settle(state);
    antsMechanic.act(state, open(0));
    settle(state);

    expect(state.removed).toBe(9);
    expect(state.grid.flat().filter((cell) => cell !== null)).toHaveLength(0);
  });
});

describe('ants: the box stacks', () => {
  it('opens the top box, removes it and lets the next one climb up', () => {
    const state = createAntsState({
      grid: [['coral']],
      stacks: [
        { boxes: [
          { color: 'coral', ants: 6 },
          { color: 'teal', ants: 5 },
        ] },
      ],
      quota: 1,
    });

    const result = antsMechanic.act(state, open(0));

    expect(result.accepted).toBe(true);
    expect(result.events[0]).toMatchObject({ type: 'box-opened', ants: 6, next: 'teal' });
    expect(state.stacks[0]?.boxes).toHaveLength(1);
    expect(state.stacks[0]?.boxes[0]?.color).toBe('teal');
    expect(antsOfColor(state, 'coral')).toBe(6);
    expect(antsInBoxes(state)).toBe(5);
  });

  it('gives each colour its own workers', () => {
    const state = createAntsState({
      grid: [['coral', 'teal']],
      stacks: [
        { boxes: [{ color: 'coral', ants: 4 }] },
        { boxes: [{ color: 'teal', ants: 7 }] },
      ],
      quota: 2,
    });

    antsMechanic.act(state, open(0));
    antsMechanic.act(state, open(1));

    expect(antsOfColor(state, 'coral')).toBe(4);
    expect(antsOfColor(state, 'teal')).toBe(7);
  });

  it('refuses an empty stack and leaves the state untouched', () => {
    const state = createAntsState({
      grid: [['coral']],
      stacks: [{ boxes: [] }],
      quota: 1,
    });
    const before = antsMechanic.snapshot(state);

    expect(antsMechanic.act(state, open(0)).accepted).toBe(false);
    expect(antsMechanic.act(state, { kind: 'open-box', stack: 9 }).accepted).toBe(false);
    expect(antsMechanic.act(state, { kind: 'poke', stack: 0 }).accepted).toBe(false);
    expect(antsMechanic.snapshot(state)).toEqual(before);
    expect(usableStacks(state)).toEqual([]);
  });
});

describe('ants: carrying pixels', () => {
  it('spends one ant per pixel and never refills the box', () => {
    const state = createAntsState({
      grid: [
        ['coral', 'coral', 'coral'],
        [null, null, null],
      ],
      stacks: [{ boxes: [{ color: 'coral', ants: 2 }] }],
      quota: 3,
      antMs: 100,
      stepMs: 100,
    });

    antsMechanic.act(state, open(0));
    settle(state);

    expect(state.removed).toBe(2);
    expect(antsOfColor(state, 'coral')).toBe(0);
    expect(antsMechanic.status(state)).toBe('lost');
  });

  it('only carries its own colour', () => {
    const state = createAntsState({
      grid: [['teal', 'coral']],
      stacks: [{ boxes: [{ color: 'coral', ants: 3 }] }],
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
      stacks: [{ boxes: [{ color: 'coral', ants: 1 }] }],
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
      stacks: [{ boxes: [{ color: 'coral', ants: 5 }] }],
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

  it('loses when every stack is empty and the workers are spent short of the quota', () => {
    const state = createAntsState({
      grid: [
        ['teal'],
        ['teal'],
      ],
      stacks: [{ boxes: [] }],
      quota: 2,
    });

    expect(antsMechanic.status(state)).toBe('lost');
  });
});

describe('ants: generated levels', () => {
  it('is deterministic for a given seed', () => {
    expect(generateAntsLevel(7, { columns: 20, rows: 24, antsPerBox: 5 })).toEqual(
      generateAntsLevel(7, { columns: 20, rows: 24, antsPerBox: 5 }),
    );
  });

  it('builds several vertical stacks of small boxes, never one per colour', () => {
    const state = generateAntsLevel(7, {
      columns: 26,
      rows: 30,
      stacks: 3,
      boxesPerStack: 12,
      antsPerBox: 7,
      quotaShare: 0.7,
    });

    expect(state.totalPixels).toBeGreaterThan(200);
    expect(state.stacks).toHaveLength(3);
    for (const stack of state.stacks) {
      expect(stack.boxes).toHaveLength(12);
      for (const box of stack.boxes) {
        expect(box.ants).toBeLessThanOrEqual(10);
      }
    }
    // A single box is nowhere near enough for the whole picture.
    const firstBox = state.stacks[0]!.boxes[0]!;
    expect(firstBox.ants).toBeLessThan(state.totalPixels);

    // Not every stack opens on the same colour.
    const opening = state.stacks.map((stack) => stack.boxes[0]!.color);
    expect(new Set(opening).size).toBeGreaterThan(1);
  });

  for (const seed of [3, 7, 21]) {
    it(`only ships a quota the boxes can actually deliver for seed ${seed}`, () => {
      const state = generateAntsLevel(seed, {
        columns: 26,
        rows: 30,
        stacks: 3,
        boxesPerStack: 12,
        antsPerBox: 7,
        quotaShare: 0.7,
      });

      const probe = createAntsState({
        grid: state.grid,
        stacks: state.stacks.map((stack) => ({ boxes: stack.boxes })),
        quota: state.totalPixels,
        antMs: state.antMs,
        stepMs: state.stepMs,
      });

      for (let index = 0; index < probe.stacks.length; index += 1) {
        while (probe.stacks[index]!.boxes.length > 0) {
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

import { describe, expect, it } from 'vitest';
import type { Move } from '../../src/core/types';
import {
  createSandFlowState,
  generateSandFlowLevel,
  isGrain,
  sandFlowMechanic,
  type SandCell,
  type SandFlowState,
} from '../../src/mechanics/sand-flow/sim';

const dig = (column: number, row: number): Move => ({ kind: 'dig', column, row });

const cellAt = (state: SandFlowState, row: number, column: number): SandCell =>
  state.grid[row]![column] ?? null;

describe('sand flow: digging', () => {
  it('clears a rock cell and reports it', () => {
    const state = createSandFlowState({ grid: [['coral'], ['rock']] });

    const result = sandFlowMechanic.act(state, dig(0, 1));

    expect(result.accepted).toBe(true);
    expect(result.events.map((event) => event.type)).toEqual(['rock-dug']);
    expect(cellAt(state, 1, 0)).toBeNull();
  });

  it('refuses to dig grains, air, or anything out of range and leaves the grid untouched', () => {
    const state = createSandFlowState({
      grid: [
        ['coral', null],
        ['rock', 'rock'],
      ],
    });
    const before = sandFlowMechanic.snapshot(state);

    for (const move of [
      { kind: 'dig', column: 0, row: 0 },
      { kind: 'dig', column: 1, row: 0 },
      { kind: 'dig', column: 9, row: 1 },
      { kind: 'dig', column: -1, row: 1 },
      { kind: 'dig', column: 0, row: 0.5 },
      { kind: 'dig', column: '0', row: 1 },
      { kind: 'paint', column: 0, row: 1 },
    ] satisfies Move[]) {
      expect(sandFlowMechanic.act(state, move).accepted).toBe(false);
    }

    expect(sandFlowMechanic.snapshot(state)).toEqual(before);
  });
});

describe('sand flow: gravity', () => {
  it('moves a grain exactly one cell per step', () => {
    const state = createSandFlowState({
      grid: [['coral'], [null], [null], ['rock']],
      stepMs: 100,
    });

    expect(sandFlowMechanic.tick?.(state, 99)).toEqual([]);
    expect(cellAt(state, 0, 0)).toBe('coral');

    sandFlowMechanic.tick?.(state, 1);
    expect(cellAt(state, 0, 0)).toBeNull();
    expect(cellAt(state, 1, 0)).toBe('coral');

    sandFlowMechanic.tick?.(state, 100);
    expect(cellAt(state, 2, 0)).toBe('coral');

    // Rock below: the grain rests instead of falling through.
    sandFlowMechanic.tick?.(state, 100);
    sandFlowMechanic.tick?.(state, 100);
    expect(cellAt(state, 2, 0)).toBe('coral');
    expect(cellAt(state, 3, 0)).toBe('rock');
  });

  it('runs one pass per elapsed step, so a burst of time still moves one cell per pass', () => {
    const state = createSandFlowState({
      grid: [['coral'], [null], [null], [null]],
      stepMs: 50,
    });

    sandFlowMechanic.tick?.(state, 50);
    expect(cellAt(state, 1, 0)).toBe('coral');

    sandFlowMechanic.tick?.(state, 50);
    expect(cellAt(state, 2, 0)).toBe('coral');
  });

  it('never lets a grain fall through rock', () => {
    const state = createSandFlowState({
      grid: [['teal'], ['rock'], [null]],
      stepMs: 10,
    });

    for (let step = 0; step < 5; step += 1) {
      sandFlowMechanic.tick?.(state, 10);
    }

    expect(cellAt(state, 0, 0)).toBe('teal');
    expect(cellAt(state, 1, 0)).toBe('rock');
    expect(sandFlowMechanic.progress(state)).toEqual({ done: 0, total: 1 });
  });
});

describe('sand flow: collector', () => {
  it('drops a grain out of the bottom row into the collector', () => {
    const state = createSandFlowState({ grid: [['coral'], [null]], stepMs: 100 });

    sandFlowMechanic.tick?.(state, 100);
    expect(cellAt(state, 1, 0)).toBe('coral');
    expect(state.collectedCount).toBe(0);

    const events = sandFlowMechanic.tick?.(state, 100) ?? [];

    expect(events.map((event) => event.type)).toEqual(['grain-collected']);
    expect(events[0]?.color).toBe('coral');
    expect(state.grid[1]![0]).toBeNull();
    expect(state.collectedCount).toBe(1);
    expect(state.collected['coral']).toBe(1);
    expect(sandFlowMechanic.progress(state)).toEqual({ done: 1, total: 1 });
  });

  it('counts each colour separately', () => {
    const state = createSandFlowState({
      grid: [
        ['coral', 'teal'],
        [null, null],
      ],
      stepMs: 100,
    });

    sandFlowMechanic.tick?.(state, 100);
    sandFlowMechanic.tick?.(state, 100);

    expect(state.collected['coral']).toBe(1);
    expect(state.collected['teal']).toBe(1);
    expect(state.targets['coral']).toBe(1);
    expect(sandFlowMechanic.progress(state)).toEqual({ done: 2, total: 2 });
  });

  it('reports won once every grain is collected and never reports lost', () => {
    const state = createSandFlowState({ grid: [['coral'], [null]], stepMs: 100 });

    expect(sandFlowMechanic.status(state)).toBe('playing');
    sandFlowMechanic.tick?.(state, 100);
    sandFlowMechanic.tick?.(state, 100);
    expect(sandFlowMechanic.status(state)).toBe('won');
  });
});

describe('sand flow: legal moves', () => {
  it('offers one dig per remaining rock cell', () => {
    const state = createSandFlowState({
      grid: [
        ['coral', null],
        ['rock', 'rock'],
      ],
    });

    const moves = sandFlowMechanic.legalMoves(state);

    expect(moves).toHaveLength(2);
    for (const move of moves) {
      expect(cellAt(state, move.row as number, move.column as number)).toBe('rock');
    }
  });
});

describe('sand flow: generated levels', () => {
  it('is deterministic for a given seed', () => {
    expect(generateSandFlowLevel(31).state).toEqual(generateSandFlowLevel(31).state);
  });

  it('deals the requested grains per colour above a band of rock', () => {
    const { state } = generateSandFlowLevel(88, {
      colors: ['coral', 'teal', 'amber'],
      grainsPerColor: 5,
      columns: 7,
      rows: 9,
      rockRows: 3,
    });

    const counts = new Map<string, number>();
    let rocks = 0;
    for (const row of state.grid) {
      for (const cell of row) {
        if (cell === 'rock') {
          rocks += 1;
        } else if (isGrain(cell)) {
          counts.set(cell, (counts.get(cell) ?? 0) + 1);
        }
      }
    }

    expect([...counts.values()].sort((a, b) => a - b)).toEqual([5, 5, 5]);
    expect(rocks).toBeGreaterThan(0);
    expect(state.totalGrains).toBe(15);
    expect(state.collectedCount).toBe(0);
    expect(sandFlowMechanic.status(state)).toBe('playing');
  });

  it('keeps every grain above the rock band so each level needs digging', () => {
    const { state } = generateSandFlowLevel(2024, { columns: 7, rows: 9, rockRows: 3 });

    for (let row = state.rows - 3; row < state.rows; row += 1) {
      for (const cell of state.grid[row]!) {
        expect(isGrain(cell)).toBe(false);
      }
    }
  });
});

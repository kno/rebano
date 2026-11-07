import { describe, expect, it } from 'vitest';
import type { Move } from '../../src/core/types';
import {
  columnCost,
  columnGrains,
  createSandFlowState,
  generateSandFlowLevel,
  isColumnReachable,
  isGrain,
  planColumns,
  planCostForQuota,
  sandFlowMechanic,
  type SandCell,
  type SandFlowState,
} from '../../src/mechanics/sand-flow/sim';

const dig = (column: number, row: number): Move => ({ kind: 'dig', column, row });

const cellAt = (state: SandFlowState, row: number, column: number): SandCell =>
  state.grid[row]![column] ?? null;

describe('sand flow: digging costs digs', () => {
  it('spends one dig and reports how many are left', () => {
    const state = createSandFlowState({
      grid: [['coral'], ['rock'], ['rock']],
      digBudget: 2,
    });

    const result = sandFlowMechanic.act(state, dig(0, 1));

    expect(result.accepted).toBe(true);
    expect(result.events[0]?.type).toBe('rock-dug');
    expect(result.events[0]?.digsLeft).toBe(1);
    expect(state.digsUsed).toBe(1);
    expect(cellAt(state, 1, 0)).toBeNull();
  });

  it('refuses once the budget is gone and leaves the grid untouched', () => {
    const state = createSandFlowState({
      grid: [['coral'], ['rock'], ['rock']],
      digBudget: 1,
    });
    sandFlowMechanic.act(state, dig(0, 1));
    const before = sandFlowMechanic.snapshot(state);

    const result = sandFlowMechanic.act(state, dig(0, 2));

    expect(result.accepted).toBe(false);
    expect(result.reason).toBe('no digs left');
    expect(sandFlowMechanic.snapshot(state)).toEqual(before);
    expect(sandFlowMechanic.legalMoves(state)).toEqual([]);
  });

  it('refuses bedrock, grains, air and out-of-range cells', () => {
    const state = createSandFlowState({
      grid: [['coral', 'bedrock'], ['rock', null]],
      digBudget: 5,
    });
    const before = sandFlowMechanic.snapshot(state);

    for (const move of [
      { kind: 'dig', column: 0, row: 0 },
      { kind: 'dig', column: 1, row: 0 },
      { kind: 'dig', column: 1, row: 1 },
      { kind: 'dig', column: 9, row: 1 },
      { kind: 'dig', column: -1, row: 1 },
      { kind: 'dig', column: 0, row: 0.5 },
      { kind: 'dig', column: '0', row: 1 },
      { kind: 'paint', column: 0, row: 1 },
    ] satisfies Move[]) {
      expect(sandFlowMechanic.act(state, move).accepted).toBe(false);
    }

    expect(sandFlowMechanic.snapshot(state)).toEqual(before);
    expect(state.digsUsed).toBe(0);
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
    expect(cellAt(state, 1, 0)).toBe('coral');

    sandFlowMechanic.tick?.(state, 100);
    expect(cellAt(state, 2, 0)).toBe('coral');

    sandFlowMechanic.tick?.(state, 100);
    sandFlowMechanic.tick?.(state, 100);
    expect(cellAt(state, 2, 0)).toBe('coral');
    expect(cellAt(state, 3, 0)).toBe('rock');
  });

  it('never lets a grain fall through rock or bedrock', () => {
    for (const solid of ['rock', 'bedrock'] as const) {
      const state = createSandFlowState({
        grid: [['teal'], [solid], [null]],
        stepMs: 10,
      });

      for (let step = 0; step < 5; step += 1) {
        sandFlowMechanic.tick?.(state, 10);
      }

      expect(cellAt(state, 0, 0)).toBe('teal');
      expect(cellAt(state, 1, 0)).toBe(solid);
      expect(state.collectedCount).toBe(0);
    }
  });
});

describe('sand flow: the quota decides the win', () => {
  it('wins on reaching the quota even with grains still on the board', () => {
    const state = createSandFlowState({
      grid: [
        ['coral', 'teal'],
        [null, 'amber'],
      ],
      quota: 1,
      stepMs: 100,
    });

    expect(sandFlowMechanic.status(state)).toBe('playing');

    sandFlowMechanic.tick?.(state, 100);

    expect(state.collectedCount).toBe(1);
    expect(sandFlowMechanic.status(state)).toBe('won');
    expect(sandFlowMechanic.progress(state)).toEqual({ done: 1, total: 1 });
  });

  it('reports progress against the quota, not against every grain', () => {
    const state = createSandFlowState({
      grid: [['coral'], ['teal'], [null]],
      quota: 1,
    });

    expect(sandFlowMechanic.progress(state)).toEqual({ done: 0, total: 1 });
    expect(state.totalGrains).toBe(2);
  });

  it('loses when no dig is left and nothing can fall', () => {
    const state = createSandFlowState({
      grid: [['coral'], ['rock']],
      quota: 1,
      digBudget: 0,
    });

    expect(sandFlowMechanic.status(state)).toBe('lost');
  });

  it('loses when bedrock seals the grains away even with digs to spare', () => {
    const state = createSandFlowState({
      grid: [['coral'], ['bedrock']],
      quota: 1,
      digBudget: 5,
    });

    expect(sandFlowMechanic.status(state)).toBe('lost');
  });

  it('stays playing while a grain is still on its way out', () => {
    const state = createSandFlowState({
      grid: [['coral'], [null], [null]],
      quota: 1,
      digBudget: 0,
      stepMs: 100,
    });

    expect(sandFlowMechanic.status(state)).toBe('playing');
    sandFlowMechanic.tick?.(state, 100);
    expect(sandFlowMechanic.status(state)).toBe('playing');
    sandFlowMechanic.tick?.(state, 100);
    expect(sandFlowMechanic.status(state)).toBe('playing');
    sandFlowMechanic.tick?.(state, 100);
    expect(sandFlowMechanic.status(state)).toBe('won');
  });

  it('loses when the grain is stranded on rock with no digs left', () => {
    const state = createSandFlowState({
      grid: [['coral'], [null], ['rock']],
      quota: 1,
      digBudget: 0,
      stepMs: 100,
    });

    expect(sandFlowMechanic.status(state)).toBe('playing');
    sandFlowMechanic.tick?.(state, 100);
    expect(sandFlowMechanic.status(state)).toBe('lost');
  });
});

describe('sand flow: reading the board', () => {
  const state = createSandFlowState({
    grid: [
      ['coral', 'teal', 'amber'],
      ['rock', 'bedrock', 'rock'],
      ['rock', 'rock', 'rock'],
    ],
    digBudget: 10,
    quota: 3,
  });

  it('counts the diggable rocks of a column, never the bedrock', () => {
    expect(columnCost(state, 0)).toBe(2);
    // Column 1 has one rock and one bedrock: only the rock is payable.
    expect(columnCost(state, 1)).toBe(1);
    expect(columnGrains(state, 0)).toBe(1);
  });

  it('knows which columns bedrock has sealed off', () => {
    expect(isColumnReachable(state, 0)).toBe(true);
    expect(isColumnReachable(state, 1)).toBe(false);
    expect(isColumnReachable(state, 2)).toBe(true);
  });

  it('only plans reachable columns', () => {
    const planned = planColumns(state).map((plan) => plan.column);

    expect(planned).not.toContain(1);
    expect(planned.sort()).toEqual([0, 2]);
  });

  it('prices the quota and gives up when it cannot be reached', () => {
    expect(planCostForQuota(state, 1)).toBe(2);
    expect(planCostForQuota(state, 2)).toBe(4);
    expect(planCostForQuota(state, 3)).toBe(Number.POSITIVE_INFINITY);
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
      bedrockRate: 0.25,
    });

    const counts = new Map<string, number>();
    let rock = 0;
    let bedrock = 0;
    for (const row of state.grid) {
      for (const cell of row) {
        if (cell === 'rock') {
          rock += 1;
        } else if (cell === 'bedrock') {
          bedrock += 1;
        } else if (isGrain(cell)) {
          counts.set(cell, (counts.get(cell) ?? 0) + 1);
        }
      }
    }

    expect([...counts.values()].sort((a, b) => a - b)).toEqual([5, 5, 5]);
    expect(state.totalGrains).toBe(15);
    expect(rock).toBeGreaterThan(0);
    expect(bedrock).toBeGreaterThan(0);
  });

  it('keeps every grain above the rock band so each level needs digging', () => {
    const { state } = generateSandFlowLevel(2024, { columns: 7, rows: 9, rockRows: 3 });

    for (let row = state.rows - 3; row < state.rows; row += 1) {
      for (const cell of state.grid[row]!) {
        expect(isGrain(cell)).toBe(false);
      }
    }
  });

  for (const seed of [3, 31, 88, 512, 2024]) {
    it(`only ships levels whose quota is payable with the digs granted for seed ${seed}`, () => {
      const { state } = generateSandFlowLevel(seed, {
        colors: ['coral', 'teal', 'amber'],
        grainsPerColor: 6,
        columns: 7,
        rows: 10,
        rockRows: 3,
        bedrockRate: 0.3,
        quotaShare: 0.75,
        spareDigs: 2,
      });

      expect(state.quota).toBeGreaterThan(0);
      expect(state.quota).toBeLessThanOrEqual(state.totalGrains);
      expect(planCostForQuota(state, state.quota)).toBeLessThanOrEqual(state.digBudget);
      expect(sandFlowMechanic.status(state)).toBe('playing');
    });
  }
});

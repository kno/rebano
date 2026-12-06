import { describe, expect, it } from 'vitest';
import { mulberry32 } from '../../src/core/rng';
import type { Move, Rng } from '../../src/core/types';
import {
  cascadeMechanic,
  createCascadeState,
  drawTier,
  wavelengthColor,
  type CascadeState,
} from '../../src/mechanics/cascade/sim';

const drop = (column: number): Move => ({ kind: 'drop', column });

/** A deterministic rng that replays a fixed script of values. */
function scriptedRng(...values: number[]): Rng {
  let index = 0;
  return () => values[Math.min(index++, values.length - 1)]!;
}

/** Builds a state from top-to-bottom rows on a small board. */
function board(
  rows: readonly (readonly (number | null)[])[],
  width = 4,
  height = 6,
  tiers = 4,
): CascadeState {
  const grid = rows.map((row) => [...row]);
  while (grid.length < height) {
    grid.push(new Array<number | null>(width).fill(null));
  }
  return {
    width,
    height,
    tiers,
    grid,
    current: 1,
    next: 1,
    rng: mulberry32(1),
  };
}

const cell = (state: CascadeState, row: number, column: number): number | null =>
  state.grid[row]![column]!;

describe('cascade: drops', () => {
  it('drops the current prism to the bottom of the column', () => {
    const state = createCascadeState({ width: 4, height: 6, tiers: 4 }, scriptedRng(0.5, 0.25, 0.9));
    expect(state.current).toBe(2);
    expect(state.next).toBe(1);

    const result = cascadeMechanic.act(state, drop(2));

    expect(result.accepted).toBe(true);
    expect(result.events).toEqual([{ type: 'dropped', column: 2 }]);
    expect(cell(state, 5, 2)).toBe(2);
    // The queue rotated: current took next, next is a fresh draw.
    expect(state.current).toBe(1);
    expect(state.next).toBe(3);
  });

  it('refuses a drop into a full column and leaves the snapshot unchanged', () => {
    const state = board([
      [1, null, null, null],
      [2, null, null, null],
      [1, null, null, null],
      [2, null, null, null],
      [1, null, null, null],
      [2, null, null, null],
    ]);
    const before = cascadeMechanic.snapshot(state);

    const result = cascadeMechanic.act(state, drop(0));

    expect(result.accepted).toBe(false);
    expect(result.reason).toBe('column is full');
    expect(result.events).toEqual([]);
    expect(cascadeMechanic.snapshot(state)).toEqual(before);
  });

  it('refuses malformed moves', () => {
    const state = board([
      [null, null, null, null],
      [null, null, null, null],
      [null, null, null, null],
      [null, null, null, null],
      [null, null, null, null],
      [null, null, null, null],
    ]);
    const before = cascadeMechanic.snapshot(state);

    for (const move of [
      { kind: 'stir', column: 0 },
      { kind: 'drop', column: -1 },
      { kind: 'drop', column: 4 },
      { kind: 'drop', column: 0.5 },
      { kind: 'drop', column: '0' },
    ] satisfies Move[]) {
      expect(cascadeMechanic.act(state, move).accepted).toBe(false);
    }

    expect(cascadeMechanic.snapshot(state)).toEqual(before);
  });

  it('lists only the columns with an empty cell as legal moves', () => {
    const state = board([
      [1, null, null, null],
      [1, null, null, null],
      [1, null, null, null],
      [1, null, null, null],
      [1, null, null, null],
      [1, null, null, null],
    ]);

    expect(cascadeMechanic.legalMoves(state)).toEqual([
      { kind: 'drop', column: 1 },
      { kind: 'drop', column: 2 },
      { kind: 'drop', column: 3 },
    ]);
  });
});

describe('cascade: fusion', () => {
  it('merges two adjacent same tiers into the next tier', () => {
    const state = board([
      [null, null, null, null],
      [null, null, null, null],
      [null, null, null, null],
      [null, null, null, null],
      [null, null, null, null],
      [1, 1, null, null],
    ]);
    state.current = 2;

    const result = cascadeMechanic.act(state, drop(3));

    expect(result.accepted).toBe(true);
    expect(result.events).toEqual([
      { type: 'dropped', column: 3 },
      { type: 'merged', row: 5, column: 0, tier: 2, cascade: 0 },
    ]);
    expect(cell(state, 5, 0)).toBe(2);
    expect(cell(state, 5, 1)).toBeNull();
  });

  it('resolves a cascade chain fully, with gravity between merges', () => {
    // Column 0 holds a lone 1, column 1 a 2, column 2 a 1. Dropping a 1 into
    // column 0 fuses vertically into a 2, gravity drops it beside the 2 in
    // column 1, and that second fusion lands a 3 on the bottom row.
    const state = board([
      [null, null, null, null],
      [null, null, null, null],
      [null, null, null, null],
      [null, null, null, null],
      [null, null, null, null],
      [1, 2, 1, null],
    ]);
    state.current = 1;

    const result = cascadeMechanic.act(state, drop(0));

    expect(result.accepted).toBe(true);
    expect(result.events).toEqual([
      { type: 'dropped', column: 0 },
      { type: 'merged', row: 4, column: 0, tier: 2, cascade: 0 },
      { type: 'merged', row: 5, column: 0, tier: 3, cascade: 1 },
    ]);
    expect(cell(state, 5, 0)).toBe(3);
    expect(cell(state, 5, 1)).toBeNull();
    expect(cell(state, 5, 2)).toBe(1);
    expect(cascadeMechanic.status(state)).toBe('playing');
  });

  it('never draws the top wavelength; it must be fused into', () => {
    const rng = mulberry32(2024);
    for (let index = 0; index < 200; index += 1) {
      const tier = drawTier(rng, 6);
      expect(tier).toBeGreaterThanOrEqual(1);
      expect(tier).toBeLessThanOrEqual(3);
    }
    // With fewer tiers the span shrinks to the wavelengths below the top.
    expect(drawTier(scriptedRng(0), 2)).toBe(1);
    expect(drawTier(scriptedRng(0.99), 3)).toBe(2);
  });
});

describe('cascade: outcome', () => {
  it('wins when the top wavelength is fused', () => {
    const state = board(
      [
        [null, null, null],
        [null, null, null],
        [null, null, null],
        [null, null, null],
        [null, null, null],
        [2, null, null],
      ],
      3,
      6,
      3,
    );
    state.current = 2;

    const result = cascadeMechanic.act(state, drop(0));

    expect(result.accepted).toBe(true);
    expect(result.events).toEqual([
      { type: 'dropped', column: 0 },
      { type: 'merged', row: 4, column: 0, tier: 3, cascade: 0 },
      { type: 'solved' },
    ]);
    expect(cell(state, 5, 0)).toBe(3);
    expect(cascadeMechanic.status(state)).toBe('won');
    expect(cascadeMechanic.progress(state)).toEqual({ done: 3, total: 3 });
  });

  it('loses when every column is full after resolution', () => {
    // A stable, merge-free board with exactly one empty cell: the drop fills
    // the last cell without fusing, so the board is full and the level ends.
    const state = board(
      [
        [null, 2],
        [1, 3],
        [2, 4],
      ],
      2,
      3,
      5,
    );
    state.current = 3;

    const result = cascadeMechanic.act(state, drop(0));

    expect(result.accepted).toBe(true);
    expect(result.events).toEqual([
      { type: 'dropped', column: 0 },
      { type: 'stuck' },
    ]);
    expect(cascadeMechanic.status(state)).toBe('lost');
  });

  it('reports progress as the highest wavelength on the board', () => {
    const empty = createCascadeState({ width: 4, height: 6, tiers: 4 }, mulberry32(5));
    expect(cascadeMechanic.progress(empty)).toEqual({ done: 0, total: 4 });

    const state = board([
      [null, null, null, null],
      [null, null, null, null],
      [null, null, null, null],
      [null, 2, null, null],
      [null, null, null, null],
      [3, 1, 1, null],
    ]);
    expect(cascadeMechanic.progress(state)).toEqual({ done: 3, total: 4 });
  });
});

describe('cascade: determinism', () => {
  it('produces the same opening for the same seed', () => {
    const a = cascadeMechanic.create({ width: 4, height: 6, tiers: 4 }, mulberry32(42));
    const b = cascadeMechanic.create({ width: 4, height: 6, tiers: 4 }, mulberry32(42));

    expect(cascadeMechanic.snapshot(a)).toEqual(cascadeMechanic.snapshot(b));
    expect(a.current).toBe(b.current);
    expect(a.next).toBe(b.next);
  });

  it('draws the current and next prisms from the injected rng', () => {
    // span = min(3, 4 - 1) = 3, so the draws are 1, 2 and then 1 again.
    const state = createCascadeState({ width: 4, height: 6, tiers: 4 }, scriptedRng(0, 0.5, 0));
    expect([state.current, state.next]).toEqual([1, 2]);

    cascadeMechanic.act(state, drop(0));
    expect([state.current, state.next]).toEqual([2, 1]);
  });

  it('keeps the snapshot structural: no rng inside', () => {
    const state = cascadeMechanic.create({ width: 4, height: 6, tiers: 4 }, mulberry32(3));
    expect(Object.keys(cascadeMechanic.snapshot(state)).sort()).toEqual([
      'current',
      'grid',
      'height',
      'next',
      'tiers',
      'width',
    ]);
  });
});

describe('cascade: wavelengths', () => {
  it('maps tiers to the spectral order and clamps stray tiers', () => {
    expect(wavelengthColor(1)).toBe('coral');
    expect(wavelengthColor(2)).toBe('amber');
    expect(wavelengthColor(3)).toBe('lime');
    expect(wavelengthColor(4)).toBe('teal');
    expect(wavelengthColor(5)).toBe('sky');
    expect(wavelengthColor(6)).toBe('violet');
    expect(wavelengthColor(0)).toBe('coral');
    expect(wavelengthColor(9)).toBe('violet');
  });
});
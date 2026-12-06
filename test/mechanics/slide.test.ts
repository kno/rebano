import { describe, expect, it } from 'vitest';
import type { Move } from '../../src/core/types';
import {
  createSlideState,
  legalSlideMoves,
  slideMechanic,
  slideTarget,
  type SlideState,
} from '../../src/mechanics/slide/sim';

const slide = (row: number, column: number): Move => ({ kind: 'slide', row, column });

const board = (
  width: number,
  height: number,
  pieces: readonly { row: number; column: number; dir: 'left' | 'right' | 'up' | 'down' }[],
): SlideState => createSlideState({ width, height, pieces });

describe('slide: rejection', () => {
  it('rejects a slide on an empty cell and leaves the snapshot unchanged', () => {
    const state = board(5, 5, [{ row: 2, column: 2, dir: 'right' }]);
    const before = slideMechanic.snapshot(state);

    const result = slideMechanic.act(state, slide(3, 3));

    expect(result.accepted).toBe(false);
    expect(result.events).toEqual([]);
    expect(slideMechanic.snapshot(state)).toEqual(before);
  });

  it('rejects a frozen piece and leaves the state untouched', () => {
    // The prism at (2,3) sits directly ahead of the one at (2,2): frozen.
    const state = board(5, 5, [
      { row: 2, column: 2, dir: 'right' },
      { row: 2, column: 3, dir: 'right' },
    ]);
    const before = slideMechanic.snapshot(state);

    const result = slideMechanic.act(state, slide(2, 2));

    expect(result.accepted).toBe(false);
    expect(result.reason).toMatch(/frozen/i);
    expect(slideMechanic.snapshot(state)).toEqual(before);
  });
});

describe('slide: movement', () => {
  it('slides until an obstacle and stops right in front of it', () => {
    const state = board(5, 5, [
      { row: 2, column: 0, dir: 'right' },
      { row: 2, column: 3, dir: 'up' },
    ]);

    const result = slideMechanic.act(state, slide(2, 0));

    expect(result.accepted).toBe(true);
    expect(result.events[0]).toMatchObject({
      type: 'slid',
      fromRow: 2,
      fromColumn: 0,
      toRow: 2,
      toColumn: 2,
    });
    expect(state.pieces).toContainEqual({ row: 2, column: 2, dir: 'right' });
  });

  it('exits a prism that reaches the edge and counts it in progress', () => {
    const state = board(5, 5, [
      { row: 4, column: 2, dir: 'down' },
      { row: 0, column: 0, dir: 'right' },
    ]);

    const result = slideMechanic.act(state, slide(4, 2));

    expect(result.accepted).toBe(true);
    expect(result.events.map((event) => event.type)).toEqual(['slid', 'exited']);
    expect(result.events[1]).toMatchObject({ type: 'exited', row: 4, column: 2, dir: 'down' });
    expect(state.pieces).toHaveLength(1);
    expect(slideMechanic.progress(state)).toEqual({ done: 1, total: 2 });
  });
});

describe('slide: endings', () => {
  it('wins when the board empties', () => {
    const state = board(5, 5, [
      { row: 1, column: 1, dir: 'right' },
      { row: 3, column: 3, dir: 'down' },
    ]);

    slideMechanic.act(state, slide(1, 1));
    const result = slideMechanic.act(state, slide(3, 3));

    expect(result.events[result.events.length - 1]).toMatchObject({ type: 'solved' });
    expect(state.pieces).toHaveLength(0);
    expect(slideMechanic.status(state)).toBe('won');
    expect(slideMechanic.progress(state)).toEqual({ done: 2, total: 2 });
  });

  it('reports a loss when every remaining prism is frozen', () => {
    // One prism slides into the other head-on: both are jammed for good.
    const state = board(5, 5, [
      { row: 0, column: 0, dir: 'right' },
      { row: 0, column: 4, dir: 'left' },
    ]);

    const result = slideMechanic.act(state, slide(0, 0));

    expect(result.accepted).toBe(true);
    expect(result.events.map((event) => event.type)).toEqual(['slid', 'stuck']);
    expect(slideMechanic.status(state)).toBe('lost');
    expect(slideMechanic.progress(state)).toEqual({ done: 0, total: 2 });
  });

  it('unfreezes a blocked prism once the piece ahead has exited', () => {
    const state = board(5, 5, [
      { row: 2, column: 0, dir: 'right' },
      { row: 2, column: 3, dir: 'right' },
    ]);

    // The left prism can move; the right one exits and clears its path.
    slideMechanic.act(state, slide(2, 0));
    expect(state.pieces).toContainEqual({ row: 2, column: 2, dir: 'right' });

    // The left prism is now frozen behind the right one.
    expect(slideMechanic.act(state, slide(2, 2)).accepted).toBe(false);

    const exit = slideMechanic.act(state, slide(2, 3));
    expect(exit.accepted).toBe(true);
    expect(exit.events.map((event) => event.type)).toEqual(['slid', 'exited']);

    // The left prism is free now: it slides to the edge and exits.
    const free = slideMechanic.act(state, slide(2, 2));
    expect(free.accepted).toBe(true);
    expect(free.events.map((event) => event.type)).toEqual(['slid', 'exited', 'solved']);
    expect(slideMechanic.status(state)).toBe('won');
  });
});

describe('slide: helpers', () => {
  it('slideTarget reports a frozen piece as null', () => {
    const state = board(5, 5, [
      { row: 1, column: 1, dir: 'left' },
      { row: 1, column: 0, dir: 'right' },
    ]);
    const [a, b] = state.pieces;
    expect(slideTarget(state, a!)).toBeNull();
    expect(slideTarget(state, b!)).toBeNull();
  });

  it('legalMoves lists exactly the prisms that can move', () => {
    const state = board(5, 5, [
      { row: 1, column: 1, dir: 'left' },
      { row: 1, column: 0, dir: 'right' },
      { row: 4, column: 4, dir: 'right' },
    ]);
    expect(legalSlideMoves(state)).toEqual([{ kind: 'slide', row: 4, column: 4 }]);
  });
});
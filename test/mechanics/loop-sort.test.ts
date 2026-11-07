import { describe, expect, it } from 'vitest';
import type { Move, TileColor } from '../../src/core/types';
import {
  acceptsColor,
  createLoopSortState,
  entryIndex,
  generateLoopSortLevel,
  isTubeComplete,
  loopSortMechanic,
  type LoopSortState,
} from '../../src/mechanics/loop-sort/sim';

const tap = (tube: number): Move => ({ kind: 'tap-tube', tube });

function solvedState(): LoopSortState {
  return createLoopSortState({
    capacity: 2,
    slots: 3,
    stepMs: 1000,
    tubes: [
      ['coral', 'coral'],
      ['teal', 'teal'],
      [],
    ],
  });
}

describe('loop sort: tapping a tube', () => {
  it('loads the top layer onto the conveyor entry while the drop point is free', () => {
    const state = createLoopSortState({
      capacity: 2,
      slots: 3,
      stepMs: 1000,
      tubes: [['coral', 'teal'], []],
      cursor: 0,
    });

    const result = loopSortMechanic.act(state, tap(0));

    expect(result.accepted).toBe(true);
    expect(result.events.map((event) => event.type)).toEqual(['layer-loaded']);
    expect(state.tubes[0]).toEqual(['coral']);
    // Entry sits one slot behind the drop point.
    expect(state.conveyor[entryIndex(state)]).toBe('teal');
    expect(entryIndex(state)).toBe(2);
  });

  it('drops the held layer into a matching tube instead of loading', () => {
    const state = createLoopSortState({
      capacity: 3,
      slots: 3,
      stepMs: 1000,
      tubes: [['coral'], []],
      conveyor: ['coral', null, null],
      cursor: 0,
    });

    const result = loopSortMechanic.act(state, tap(0));

    expect(result.accepted).toBe(true);
    expect(result.events.map((event) => event.type)).toContain('layer-dropped');
    expect(state.tubes[0]).toEqual(['coral', 'coral']);
    expect(state.conveyor[0]).toBeNull();
  });

  it('refuses to drop a layer into a tube of another colour and keeps everything in place', () => {
    const state = createLoopSortState({
      capacity: 3,
      slots: 3,
      stepMs: 1000,
      tubes: [['teal'], []],
      conveyor: ['coral', null, null],
      cursor: 0,
    });
    const before = loopSortMechanic.snapshot(state);

    const result = loopSortMechanic.act(state, tap(0));

    expect(result.accepted).toBe(false);
    expect(typeof result.reason).toBe('string');
    expect(loopSortMechanic.snapshot(state)).toEqual(before);
  });

  it('refuses to drop into a full tube', () => {
    const state = createLoopSortState({
      capacity: 2,
      slots: 3,
      stepMs: 1000,
      tubes: [['coral', 'coral']],
      conveyor: ['coral', null, null],
      cursor: 0,
    });
    const before = loopSortMechanic.snapshot(state);

    expect(loopSortMechanic.act(state, tap(0)).accepted).toBe(false);
    expect(loopSortMechanic.snapshot(state)).toEqual(before);
  });

  it('refuses to load from an empty tube or into a busy entry slot', () => {
    const emptyTube = createLoopSortState({
      capacity: 2,
      slots: 3,
      stepMs: 1000,
      tubes: [['coral'], []],
    });
    expect(loopSortMechanic.act(emptyTube, tap(1)).accepted).toBe(false);

    const busyEntry = createLoopSortState({
      capacity: 2,
      slots: 3,
      stepMs: 1000,
      tubes: [['coral', 'coral']],
      conveyor: [null, null, 'teal'],
      cursor: 0,
    });
    const before = loopSortMechanic.snapshot(busyEntry);
    expect(loopSortMechanic.act(busyEntry, tap(0)).accepted).toBe(false);
    expect(loopSortMechanic.snapshot(busyEntry)).toEqual(before);
  });

  it('rejects malformed and out-of-range moves', () => {
    const state = solvedState();
    const before = loopSortMechanic.snapshot(state);

    for (const move of [
      { kind: 'pour', tube: 0 },
      { kind: 'tap-tube', tube: 9 },
      { kind: 'tap-tube', tube: -1 },
      { kind: 'tap-tube', tube: 0.5 },
      { kind: 'tap-tube', tube: null },
    ] satisfies Move[]) {
      expect(loopSortMechanic.act(state, move).accepted).toBe(false);
    }

    // A move without a tube index at all must be refused, not crash.
    expect(
      loopSortMechanic.act(state, { kind: 'tap-tube' } as unknown as Move).accepted,
    ).toBe(false);

    expect(loopSortMechanic.snapshot(state)).toEqual(before);
  });
});

describe('loop sort: conveyor timing', () => {
  it('advances the cursor once per step and reports each step', () => {
    const state = createLoopSortState({
      capacity: 2,
      slots: 3,
      stepMs: 1000,
      tubes: [['coral'], []],
    });

    expect(loopSortMechanic.tick?.(state, 600)).toEqual([]);
    expect(state.cursor).toBe(0);

    const events = loopSortMechanic.tick?.(state, 600) ?? [];
    expect(events.map((event) => event.type)).toEqual(['conveyor-step']);
    expect(state.cursor).toBe(1);

    const twoSteps = loopSortMechanic.tick?.(state, 2000) ?? [];
    expect(twoSteps).toHaveLength(2);
    expect(state.cursor).toBe(0);
  });

  it('carries a loaded layer around the ring until it reaches the drop point', () => {
    const state = createLoopSortState({
      capacity: 2,
      slots: 3,
      stepMs: 1000,
      tubes: [['coral'], ['coral']],
      cursor: 0,
    });

    loopSortMechanic.act(state, tap(0));
    expect(state.conveyor[2]).toBe('coral');

    loopSortMechanic.tick?.(state, 1000);
    expect(state.cursor).toBe(1);
    loopSortMechanic.tick?.(state, 1000);
    expect(state.cursor).toBe(2);

    const result = loopSortMechanic.act(state, tap(1));
    expect(result.accepted).toBe(true);
    expect(state.tubes[1]).toEqual(['coral', 'coral']);
    expect(state.conveyor[2]).toBeNull();
  });
});

describe('loop sort: outcome', () => {
  it('reports won when every tube is either empty or full of one colour', () => {
    const state = solvedState();
    expect(loopSortMechanic.status(state)).toBe('won');
    expect(loopSortMechanic.progress(state)).toEqual({ done: 2, total: 2 });
  });

  it('counts a completed tube in progress as soon as it fills up', () => {
    const state = createLoopSortState({
      capacity: 2,
      slots: 3,
      stepMs: 1000,
      tubes: [['teal', 'teal'], ['coral'], ['coral']],
      cursor: 0,
    });

    expect(loopSortMechanic.progress(state)).toEqual({ done: 1, total: 2 });
    expect(isTubeComplete(state, 0)).toBe(true);
    expect(isTubeComplete(state, 1)).toBe(false);
  });

  it('reports lost when nothing can be loaded and nothing on the conveyor can be dropped', () => {
    const state = createLoopSortState({
      capacity: 3,
      slots: 2,
      stepMs: 1000,
      tubes: [['teal', 'coral']],
      conveyor: ['violet', 'amber'],
      cursor: 0,
    });

    // Cursor 0 holds violet over a coral top, and the entry slot is busy, so
    // neither a drop nor a load is possible.
    expect(entryIndex(state)).toBe(1);
    expect(loopSortMechanic.legalMoves(state)).toEqual([]);
    expect(loopSortMechanic.status(state)).toBe('lost');
  });

  it('stays playable while a loadable tube or a droppable conveyor layer exists', () => {
    const loadable = createLoopSortState({
      capacity: 3,
      slots: 2,
      stepMs: 1000,
      tubes: [['teal', 'coral']],
      conveyor: [null, null],
      cursor: 0,
    });
    expect(loopSortMechanic.status(loadable)).toBe('playing');

    const droppable = createLoopSortState({
      capacity: 3,
      slots: 2,
      stepMs: 1000,
      tubes: [['teal', 'coral']],
      conveyor: ['coral', 'amber'],
      cursor: 0,
    });
    expect(loopSortMechanic.status(droppable)).toBe('playing');
  });
});

describe('loop sort: acceptance rules', () => {
  it('only accepts a colour into an empty or matching tube with room', () => {
    const state = createLoopSortState({
      capacity: 2,
      slots: 3,
      stepMs: 1000,
      tubes: [[], ['coral'], ['coral', 'coral'], ['teal']],
    });

    expect(acceptsColor(state, 0, 'violet')).toBe(true);
    expect(acceptsColor(state, 1, 'coral')).toBe(true);
    expect(acceptsColor(state, 1, 'teal')).toBe(false);
    expect(acceptsColor(state, 2, 'coral')).toBe(false);
    expect(acceptsColor(state, 3, 'coral')).toBe(false);
  });
});

describe('loop sort: generated levels', () => {
  it('is deterministic for a given seed', () => {
    expect(generateLoopSortLevel(55).state).toEqual(generateLoopSortLevel(55).state);
  });

  it('deals exactly one full tube worth of layers per colour', () => {
    const { state } = generateLoopSortLevel(77, {
      colors: ['coral', 'teal', 'amber'],
      capacity: 3,
      emptyTubes: 2,
      slots: 4,
    });

    expect(state.tubes).toHaveLength(5);
    expect(state.tubes.filter((tube) => tube.length === 0)).toHaveLength(2);

    const counts = new Map<TileColor, number>();
    for (const layer of state.tubes.flat()) {
      counts.set(layer, (counts.get(layer) ?? 0) + 1);
    }
    expect([...counts.entries()].sort()).toEqual([
      ['amber', 3],
      ['coral', 3],
      ['teal', 3],
    ]);
    for (const tube of state.tubes) {
      expect(tube.length).toBeLessThanOrEqual(3);
    }
    expect(loopSortMechanic.status(state)).toBe('playing');
  });

  it('never starts already solved', () => {
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
      const { state } = generateLoopSortLevel(seed, {
        colors: ['coral', 'teal', 'amber'],
        capacity: 3,
        emptyTubes: 2,
      });
      expect(loopSortMechanic.status(state)).toBe('playing');
    }
  });
});

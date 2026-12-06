import { describe, expect, it } from 'vitest';
import type { Move } from '../../src/core/types';
import {
  beamMechanic,
  createBeamState,
  traceBeams,
  type BeamConfig,
  type BeamPiece,
  type BeamState,
} from '../../src/mechanics/beam/sim';

const rotate = (row: number, column: number): Move => ({ kind: 'rotate', row, column });

/** A 5x5 board with one emitter, one mirror and one target. */
function board(pieces: readonly BeamPiece[], overrides: Partial<BeamConfig> = {}): BeamState {
  return createBeamState({
    width: 5,
    height: 5,
    emitters: [{ row: 0, column: 0, dir: 'right' }],
    targets: [{ row: 0, column: 4 }],
    pieces,
    ...overrides,
  });
}

describe('beam: mirror reflections', () => {
  const caseFor = (
    dir: 'up' | 'down' | 'left' | 'right',
    from: { row: number; column: number },
    target: { row: number; column: number },
  ): BeamState =>
    board([{ row: 2, column: 2, kind: 'mirror', orient: 0 }], {
      emitters: [{ ...from, dir }],
      targets: [target],
    });

  it("reflects '/' for every incoming direction", () => {
    // right → up
    expect(
      traceBeams(caseFor('right', { row: 2, column: 0 }, { row: 0, column: 2 })).lit,
    ).toEqual([true]);
    // up → right
    expect(
      traceBeams(caseFor('up', { row: 4, column: 2 }, { row: 2, column: 4 })).lit,
    ).toEqual([true]);
    // left → down
    expect(
      traceBeams(caseFor('left', { row: 2, column: 4 }, { row: 4, column: 2 })).lit,
    ).toEqual([true]);
    // down → left
    expect(
      traceBeams(caseFor('down', { row: 0, column: 2 }, { row: 2, column: 0 })).lit,
    ).toEqual([true]);
  });

  it("reflects '\\\\' for every incoming direction", () => {
    const backslash = (state: BeamState): BeamState => {
      state.pieces[0]!.orient = 1;
      return state;
    };
    // right → down
    expect(
      traceBeams(backslash(caseFor('right', { row: 2, column: 0 }, { row: 4, column: 2 }))).lit,
    ).toEqual([true]);
    // down → right
    expect(
      traceBeams(backslash(caseFor('down', { row: 0, column: 2 }, { row: 2, column: 4 }))).lit,
    ).toEqual([true]);
    // left → up
    expect(
      traceBeams(backslash(caseFor('left', { row: 2, column: 4 }, { row: 0, column: 2 }))).lit,
    ).toEqual([true]);
    // up → left
    expect(
      traceBeams(backslash(caseFor('up', { row: 4, column: 2 }, { row: 2, column: 0 }))).lit,
    ).toEqual([true]);
  });

  it('a mirrored beam misses the target it was not bent toward', () => {
    // Emitter fires right along row 2, mirror at (2,2) as '\\' sends it down;
    // the target sits up at (0,2), so it stays dark.
    const state = caseFor('right', { row: 2, column: 0 }, { row: 0, column: 2 });
    state.pieces[0]!.orient = 1;
    expect(traceBeams(state).lit).toEqual([false]);
  });
});

describe('beam: split prisms', () => {
  it('passes straight through and emits one copy 90 degrees clockwise', () => {
    // Beam fires right along row 2 through a split at (2,2):
    // straight on to (2,4) and a clockwise copy (right → down) to (4,2).
    const state = board([{ row: 2, column: 2, kind: 'split', orient: 0 }], {
      emitters: [{ row: 2, column: 0, dir: 'right' }],
      targets: [
        { row: 2, column: 4 },
        { row: 4, column: 2 },
      ],
    });

    const trace = traceBeams(state);
    expect(trace.lit).toEqual([true, true]);
    expect(trace.segments).toHaveLength(2);
  });

  it('rotating a split changes nothing about its beams', () => {
    const make = (): BeamState =>
      board([{ row: 2, column: 2, kind: 'split', orient: 0 }], {
        emitters: [{ row: 2, column: 0, dir: 'right' }],
        targets: [
          { row: 2, column: 4 },
          { row: 4, column: 2 },
        ],
      });
    const before = traceBeams(make());
    const state = make();
    state.pieces[0]!.orient = 1;
    expect(traceBeams(state)).toEqual(before);
  });
});

describe('beam: targets and edges', () => {
  it('a target absorbs the beam and counts lit', () => {
    // Emitter fires right; target at (0,2) soaks it up before the mirror at
    // (0,3) ever sees anything.
    const state = board([{ row: 0, column: 3, kind: 'mirror', orient: 1 }], {
      emitters: [{ row: 0, column: 0, dir: 'right' }],
      targets: [{ row: 0, column: 2 }],
    });

    const trace = traceBeams(state);
    expect(trace.lit).toEqual([true]);
    // The path stops at the target: no point beyond column 2.
    expect(trace.segments[0]!.map((p) => p.x)).toEqual([0, 1, 2]);
  });

  it('a beam stops at the board edge', () => {
    const state = board([], {
      emitters: [{ row: 0, column: 0, dir: 'right' }],
      targets: [],
    });
    const trace = traceBeams(state);
    expect(trace.segments).toHaveLength(1);
    expect(trace.segments[0]!.at(-1)).toEqual({ x: 4, y: 0 });
  });

  it('looping beams die instead of tracing forever', () => {
    // Four mirrors form a closed square; the emitter feeds it from the side.
    // The cycle repeats once and then the visited set kills it.
    const state = board(
      [
        { row: 1, column: 1, kind: 'mirror', orient: 0 }, // '/'  left → down
        { row: 4, column: 1, kind: 'mirror', orient: 1 }, // '\'  down → right
        { row: 4, column: 4, kind: 'mirror', orient: 0 }, // '/'  right → up
        { row: 1, column: 4, kind: 'mirror', orient: 1 }, // '\'  up → left
      ],
      {
        emitters: [{ row: 1, column: 3, dir: 'left' }],
        targets: [{ row: 3, column: 3 }], // inside the loop, never touched
      },
    );

    const trace = traceBeams(state);
    expect(trace.lit).toEqual([false]);
    // The path visits each square cell once (13 points: emitter, the four
    // corners, the edges between) and dies on the repeat.
    expect(trace.segments[0]!).toHaveLength(13);
  });
});

describe('beam: moves', () => {
  it('rotate on an empty cell is rejected and leaves the snapshot unchanged', () => {
    const state = board([{ row: 2, column: 2, kind: 'mirror', orient: 0 }]);
    const before = beamMechanic.snapshot(state);

    const result = beamMechanic.act(state, rotate(0, 0));

    expect(result.accepted).toBe(false);
    expect(result.events).toEqual([]);
    expect(beamMechanic.snapshot(state)).toEqual(before);
  });

  it('rejected moves leave the state untouched', () => {
    const state = board([{ row: 2, column: 2, kind: 'mirror', orient: 0 }]);
    const before = beamMechanic.snapshot(state);

    expect(beamMechanic.act(state, { kind: 'pull', row: 2, column: 2 }).accepted).toBe(false);
    expect(beamMechanic.act(state, { kind: 'rotate', row: -1, column: 2 }).accepted).toBe(false);
    expect(beamMechanic.act(state, { kind: 'rotate', row: 2, column: 9 }).accepted).toBe(false);
    expect(beamMechanic.act(state, { kind: 'rotate', row: 1.5, column: 2 }).accepted).toBe(false);
    expect(beamMechanic.snapshot(state)).toEqual(before);
  });

  it('a legal rotate toggles orient and reports the event', () => {
    const state = board([{ row: 2, column: 2, kind: 'mirror', orient: 0 }]);

    const result = beamMechanic.act(state, rotate(2, 2));

    expect(result.accepted).toBe(true);
    expect(result.events[0]).toEqual({ type: 'rotated', row: 2, column: 2 });
    expect(state.pieces[0]!.orient).toBe(1);

    beamMechanic.act(state, rotate(2, 2));
    expect(state.pieces[0]!.orient).toBe(0);
  });

  it('legalMoves lists one rotate per piece', () => {
    const state = board([
      { row: 2, column: 2, kind: 'mirror', orient: 0 },
      { row: 0, column: 4, kind: 'split', orient: 0 },
    ]);
    expect(beamMechanic.legalMoves(state)).toEqual([
      { kind: 'rotate', row: 2, column: 2 },
      { kind: 'rotate', row: 0, column: 4 },
    ]);
  });
});

describe('beam: winning', () => {
  /** One mirror, two targets: only one orientation feeds either of them. */
  const twoTargetBoard = (): BeamState =>
    board([{ row: 2, column: 2, kind: 'mirror', orient: 0 }], {
      emitters: [{ row: 2, column: 0, dir: 'right' }],
      targets: [
        { row: 0, column: 2 }, // lit when the mirror is '/' (right → up)
        { row: 4, column: 2 }, // lit when the mirror is '\\' (right → down)
      ],
    });

  it('is won only when every target is lit at the same time', () => {
    const state = twoTargetBoard();

    // '/' lights the first target only.
    expect(traceBeams(state).lit).toEqual([true, false]);
    expect(beamMechanic.status(state)).toBe('playing');
    expect(beamMechanic.progress(state)).toEqual({ done: 1, total: 2 });

    // Flipping lights the second but drops the first: still not won.
    beamMechanic.act(state, rotate(2, 2));
    expect(traceBeams(state).lit).toEqual([false, true]);
    expect(beamMechanic.progress(state)).toEqual({ done: 1, total: 2 });
    expect(beamMechanic.status(state)).toBe('playing');

    // One beam cannot feed both targets through a single mirror: never won.
    expect(beamMechanic.status(state)).toBe('playing');
  });

  it('reports solved exactly when the winning rotate lands', () => {
    // Emitter fires right along row 2; the mirror at (2,1) starts as '\\',
    // which sends the beam down past everything. One rotate flips it to '/'
    // (right → up) and lands the shot on the target at (0,1).
    const state = board([{ row: 2, column: 1, kind: 'mirror', orient: 1 }], {
      emitters: [{ row: 2, column: 0, dir: 'right' }],
      targets: [{ row: 0, column: 1 }],
    });
    expect(beamMechanic.status(state)).toBe('playing');

    const result = beamMechanic.act(state, rotate(2, 1));

    expect(result.accepted).toBe(true);
    expect(result.events.map((event) => event.type)).toEqual(['rotated', 'solved']);
    expect(beamMechanic.status(state)).toBe('won');
    expect(beamMechanic.progress(state)).toEqual({ done: 1, total: 1 });
  });

  it('never reports a lose state', () => {
    const state = twoTargetBoard();
    beamMechanic.act(state, rotate(2, 2));
    expect(beamMechanic.status(state)).toBe('playing');
  });
});

describe('beam: contract', () => {
  it('carries the agreed id, title and copy', () => {
    expect(beamMechanic.id).toBe('beam');
    expect(beamMechanic.title).toBe('Refraction');
    expect(beamMechanic.copy).toEqual({
      unit: 'targets',
      wonTitle: 'LIGHT ROUTED',
      lostTitle: 'NO WAY',
    });
  });

  it('create copies the config: mutating it later cannot move the board', () => {
    const pieces: BeamPiece[] = [{ row: 2, column: 2, kind: 'mirror', orient: 0 }];
    const state = createBeamState({
      width: 5,
      height: 5,
      emitters: [{ row: 0, column: 0, dir: 'right' }],
      targets: [],
      pieces,
    });

    pieces[0]!.row = 4;
    expect(state.pieces[0]!.row).toBe(2);
  });

  it('progress counts lit targets against the total', () => {
    const state = board([{ row: 2, column: 2, kind: 'mirror', orient: 1 }], {
      emitters: [{ row: 2, column: 0, dir: 'right' }],
      targets: [
        { row: 2, column: 4 },
        { row: 0, column: 2 },
        { row: 4, column: 2 },
      ],
    });
    // '\\' sends the beam down along column 2: only the bottom target lights.
    expect(beamMechanic.progress(state)).toEqual({ done: 1, total: 3 });
  });

  it('snapshot is a serialisable structural copy', () => {
    const state = board([{ row: 2, column: 2, kind: 'mirror', orient: 0 }]);
    const snapshot = beamMechanic.snapshot(state);
    expect(snapshot).toEqual({
      width: 5,
      height: 5,
      emitters: [{ row: 0, column: 0, dir: 'right' }],
      targets: [{ row: 0, column: 4 }],
      pieces: [{ row: 2, column: 2, kind: 'mirror', orient: 0 }],
    });
  });
});
import { describe, expect, it } from 'vitest';
import type { Move } from '../../src/core/types';
import {
  createSpectrumState,
  spectrumMechanic,
  traceBeams,
  type SpectrumConfig,
  type SpectrumPiece,
  type SpectrumState,
} from '../../src/mechanics/spectrum/sim';

const rotate = (row: number, column: number): Move => ({ kind: 'rotate', row, column });

/** A 5x5 board with one red emitter, one mirror and one target. */
function board(pieces: readonly SpectrumPiece[], overrides: Partial<SpectrumConfig> = {}): SpectrumState {
  return createSpectrumState({
    width: 5,
    height: 5,
    emitters: [{ row: 0, column: 0, dir: 'right', color: 'red' }],
    targets: [{ row: 0, column: 4, wants: ['red'] }],
    pieces,
    ...overrides,
  });
}

describe('spectrum: mirror reflections carry colour', () => {
  const caseFor = (
    dir: 'up' | 'down' | 'left' | 'right',
    from: { row: number; column: number },
    target: { row: number; column: number },
  ): SpectrumState =>
    board([{ row: 2, column: 2, kind: 'mirror', orient: 0 }], {
      emitters: [{ ...from, dir, color: 'red' }],
      targets: [{ ...target, wants: ['red'] }],
    });

  it("reflects '/' for every incoming direction", () => {
    // right → up
    expect(
      traceBeams(caseFor('right', { row: 2, column: 0 }, { row: 0, column: 2 })).received,
    ).toEqual([['red']]);
    // up → right
    expect(
      traceBeams(caseFor('up', { row: 4, column: 2 }, { row: 2, column: 4 })).received,
    ).toEqual([['red']]);
    // left → down
    expect(
      traceBeams(caseFor('left', { row: 2, column: 4 }, { row: 4, column: 2 })).received,
    ).toEqual([['red']]);
    // down → left
    expect(
      traceBeams(caseFor('down', { row: 0, column: 2 }, { row: 2, column: 0 })).received,
    ).toEqual([['red']]);
  });

  it("reflects '\\\\' for every incoming direction", () => {
    const backslash = (state: SpectrumState): SpectrumState => {
      state.pieces[0]!.orient = 1;
      return state;
    };
    // right → down
    expect(
      traceBeams(backslash(caseFor('right', { row: 2, column: 0 }, { row: 4, column: 2 }))).received,
    ).toEqual([['red']]);
    // down → right
    expect(
      traceBeams(backslash(caseFor('down', { row: 0, column: 2 }, { row: 2, column: 4 }))).received,
    ).toEqual([['red']]);
    // left → up
    expect(
      traceBeams(backslash(caseFor('left', { row: 2, column: 4 }, { row: 0, column: 2 }))).received,
    ).toEqual([['red']]);
    // up → left
    expect(
      traceBeams(backslash(caseFor('up', { row: 4, column: 2 }, { row: 2, column: 0 }))).received,
    ).toEqual([['red']]);
  });

  it('a mirrored beam keeps its colour but misses the target it was not bent toward', () => {
    // Emitter fires right along row 2; the mirror at (2,2) as '\\' sends it
    // down, while the target sits up at (0,2): it receives nothing.
    const state = caseFor('right', { row: 2, column: 0 }, { row: 0, column: 2 });
    state.pieces[0]!.orient = 1;
    expect(traceBeams(state).received).toEqual([[]]);
  });
});

describe('spectrum: split copies carry colour', () => {
  const splitBoard = (color: 'red' | 'green' | 'blue'): SpectrumState =>
    board([{ row: 2, column: 2, kind: 'split', orient: 0 }], {
      emitters: [{ row: 2, column: 0, dir: 'right', color }],
      targets: [
        { row: 2, column: 4, wants: [color] }, // straight through
        { row: 4, column: 2, wants: [color] }, // clockwise copy: right → down
      ],
    });

  it('the straight beam and the clockwise copy both carry the emitter colour', () => {
    const trace = traceBeams(splitBoard('green'));
    expect(trace.received).toEqual([['green'], ['green']]);
    expect(trace.segments).toHaveLength(2);
    expect(trace.segments.every((segment) => segment.color === 'green')).toBe(true);
  });

  it('the copy keeps the same colour for every primary', () => {
    for (const color of ['red', 'green', 'blue'] as const) {
      expect(traceBeams(splitBoard(color)).received).toEqual([[color], [color]]);
    }
  });

  it('rotating a split changes nothing about its beams', () => {
    const before = traceBeams(splitBoard('red'));
    const state = splitBoard('red');
    state.pieces[0]!.orient = 1;
    expect(traceBeams(state)).toEqual(before);
  });
});

describe('spectrum: targets want an exact colour set', () => {
  /**
   * Two emitters converge on the target at (2,4): a red beam fired right
   * along row 2 and a blue beam fired down column 4. No pieces involved.
   */
  const convergingBoard = (second: 'green' | 'blue'): SpectrumState =>
    board([], {
      emitters: [
        { row: 2, column: 0, dir: 'right', color: 'red' },
        { row: 0, column: 4, dir: 'down', color: second },
      ],
      targets: [{ row: 2, column: 4, wants: ['red', 'green'] }],
    });

  it('is NOT satisfied by red alone when it wants red + green', () => {
    // Only the red emitter: nothing else reaches the target.
    const state = board([], {
      emitters: [{ row: 2, column: 0, dir: 'right', color: 'red' }],
      targets: [{ row: 2, column: 4, wants: ['red', 'green'] }],
    });
    expect(traceBeams(state).received).toEqual([['red']]);
    expect(spectrumMechanic.status(state)).toBe('playing');
    expect(spectrumMechanic.progress(state)).toEqual({ done: 0, total: 1 });
  });

  it('is NOT satisfied by red + blue when it wants red + green', () => {
    const state = convergingBoard('blue');
    expect(traceBeams(state).received).toEqual([['red', 'blue']]);
    expect(spectrumMechanic.status(state)).toBe('playing');
  });

  it('IS satisfied by red + green', () => {
    const state = convergingBoard('green');
    expect(traceBeams(state).received).toEqual([['red', 'green']]);
    expect(spectrumMechanic.status(state)).toBe('won');
    expect(spectrumMechanic.progress(state)).toEqual({ done: 1, total: 1 });
  });

  it('a wrong extra colour fails the match even when the wanted ones arrived', () => {
    // Target wants only red, but red AND blue both reach it.
    const state = board([], {
      emitters: [
        { row: 2, column: 0, dir: 'right', color: 'red' },
        { row: 0, column: 4, dir: 'down', color: 'blue' },
      ],
      targets: [{ row: 2, column: 4, wants: ['red'] }],
    });
    expect(traceBeams(state).received).toEqual([['red', 'blue']]);
    expect(spectrumMechanic.status(state)).toBe('playing');
    expect(spectrumMechanic.progress(state)).toEqual({ done: 0, total: 1 });
  });

  it('the received set is order-insensitive', () => {
    // Same converging light, but the wants are listed in the opposite order.
    const state = board([], {
      emitters: [
        { row: 2, column: 0, dir: 'right', color: 'red' },
        { row: 0, column: 4, dir: 'down', color: 'green' },
      ],
      targets: [{ row: 2, column: 4, wants: ['green', 'red'] }],
    });
    expect(traceBeams(state).received).toEqual([['red', 'green']]);
    expect(spectrumMechanic.status(state)).toBe('won');
  });
});

describe('spectrum: moves', () => {
  it('rotate on an empty cell is rejected and leaves the snapshot unchanged', () => {
    const state = board([{ row: 2, column: 2, kind: 'mirror', orient: 0 }]);
    const before = spectrumMechanic.snapshot(state);

    const result = spectrumMechanic.act(state, rotate(0, 0));

    expect(result.accepted).toBe(false);
    expect(result.events).toEqual([]);
    expect(spectrumMechanic.snapshot(state)).toEqual(before);
  });

  it('rejected moves leave the state untouched', () => {
    const state = board([{ row: 2, column: 2, kind: 'mirror', orient: 0 }]);
    const before = spectrumMechanic.snapshot(state);

    expect(spectrumMechanic.act(state, { kind: 'pull', row: 2, column: 2 }).accepted).toBe(false);
    expect(spectrumMechanic.act(state, { kind: 'rotate', row: -1, column: 2 }).accepted).toBe(false);
    expect(spectrumMechanic.act(state, { kind: 'rotate', row: 2, column: 9 }).accepted).toBe(false);
    expect(spectrumMechanic.act(state, { kind: 'rotate', row: 1.5, column: 2 }).accepted).toBe(false);
    expect(spectrumMechanic.snapshot(state)).toEqual(before);
  });

  it('a legal rotate toggles orient and reports the event', () => {
    const state = board([{ row: 2, column: 2, kind: 'mirror', orient: 0 }]);

    const result = spectrumMechanic.act(state, rotate(2, 2));

    expect(result.accepted).toBe(true);
    expect(result.events[0]).toEqual({ type: 'rotated', row: 2, column: 2 });
    expect(state.pieces[0]!.orient).toBe(1);

    spectrumMechanic.act(state, rotate(2, 2));
    expect(state.pieces[0]!.orient).toBe(0);
  });

  it('legalMoves lists one rotate per piece', () => {
    const state = board([
      { row: 2, column: 2, kind: 'mirror', orient: 0 },
      { row: 0, column: 4, kind: 'split', orient: 0 },
    ]);
    expect(spectrumMechanic.legalMoves(state)).toEqual([
      { kind: 'rotate', row: 2, column: 2 },
      { kind: 'rotate', row: 0, column: 4 },
    ]);
  });
});

describe('spectrum: winning', () => {
  /**
   * 6x6 board: a red emitter fires right along row 2. Mirror M1 at (2,2)
   * bends it up when '/', and mirror M2 at (0,2) sends it right when '/'.
   * Only when BOTH are '/' does the beam land on the target at (0,5).
   */
  const twoMirrorBoard = (m1: 0 | 1, m2: 0 | 1): SpectrumState =>
    createSpectrumState({
      width: 6,
      height: 6,
      emitters: [{ row: 2, column: 0, dir: 'right', color: 'red' }],
      targets: [{ row: 0, column: 5, wants: ['red'] }],
      pieces: [
        { row: 2, column: 2, kind: 'mirror', orient: m1 },
        { row: 0, column: 2, kind: 'mirror', orient: m2 },
      ],
    });

  it('is won only when every match lands, not one rotation short', () => {
    // M1 wrong: the beam dives down, the target stays dark.
    let state = twoMirrorBoard(1, 0);
    expect(spectrumMechanic.status(state)).toBe('playing');

    // M1 right but M2 wrong: the beam climbs to (0,2), but M2 '\\' turns it
    // up→left, off the board before the target.
    state = twoMirrorBoard(0, 1);
    expect(traceBeams(state).received).toEqual([[]]);
    expect(spectrumMechanic.status(state)).toBe('playing');

    // Both '/': the beam climbs and turns right into the target. Won.
    state = twoMirrorBoard(0, 0);
    expect(traceBeams(state).received).toEqual([['red']]);
    expect(spectrumMechanic.status(state)).toBe('won');
    expect(spectrumMechanic.progress(state)).toEqual({ done: 1, total: 1 });
  });

  it('reports solved exactly when the winning rotate lands', () => {
    // Start one rotate short: M1 is '\\', M2 is '/'.
    const state = twoMirrorBoard(1, 0);
    expect(spectrumMechanic.status(state)).toBe('playing');

    const result = spectrumMechanic.act(state, rotate(2, 2));

    expect(result.accepted).toBe(true);
    expect(result.events.map((event) => event.type)).toEqual(['rotated', 'solved']);
    expect(spectrumMechanic.status(state)).toBe('won');
  });

  it('never reports a lose state', () => {
    // Flip M1 away from the solution: the light simply misses, play goes on.
    const state = twoMirrorBoard(0, 0);
    spectrumMechanic.act(state, rotate(2, 2));
    expect(spectrumMechanic.status(state)).toBe('playing');
  });
});

describe('spectrum: contract', () => {
  it('carries the agreed id, title and copy', () => {
    expect(spectrumMechanic.id).toBe('spectrum');
    expect(spectrumMechanic.title).toBe('Spectrum Mix');
    expect(spectrumMechanic.copy).toEqual({
      unit: 'targets',
      wonTitle: 'SPECTRUM MIXED',
      lostTitle: 'NO WAY',
    });
  });

  it('create copies the config: mutating it later cannot move the board', () => {
    const pieces: SpectrumPiece[] = [{ row: 2, column: 2, kind: 'mirror', orient: 0 }];
    const state = createSpectrumState({
      width: 5,
      height: 5,
      emitters: [{ row: 0, column: 0, dir: 'right', color: 'red' }],
      targets: [{ row: 0, column: 4, wants: ['red'] }],
      pieces,
    });

    pieces[0]!.row = 4;
    expect(state.pieces[0]!.row).toBe(2);
  });

  it('progress counts satisfied targets against the total', () => {
    // Two targets on the two branches of a split: both satisfied at once.
    const state = board([{ row: 2, column: 2, kind: 'split', orient: 0 }], {
      emitters: [{ row: 2, column: 0, dir: 'right', color: 'red' }],
      targets: [
        { row: 2, column: 4, wants: ['red'] },
        { row: 4, column: 2, wants: ['green'] }, // the copy is red, not green
        { row: 0, column: 0, wants: ['blue'] }, // nothing reaches it
      ],
    });
    expect(spectrumMechanic.progress(state)).toEqual({ done: 1, total: 3 });
  });

  it('snapshot is a serialisable structural copy', () => {
    const state = board([{ row: 2, column: 2, kind: 'mirror', orient: 0 }]);
    const snapshot = spectrumMechanic.snapshot(state);
    expect(snapshot).toEqual({
      width: 5,
      height: 5,
      emitters: [{ row: 0, column: 0, dir: 'right', color: 'red' }],
      targets: [{ row: 0, column: 4, wants: ['red'] }],
      pieces: [{ row: 2, column: 2, kind: 'mirror', orient: 0 }],
    });
  });
});
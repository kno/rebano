import type {
  GameEvent,
  LevelStatus,
  Mechanic,
  Move,
  MoveResult,
  Progress,
  Rng,
  Snapshot,
} from '../../core/types';

/**
 * SPECTRUM — an additive colour-mixing light puzzle.
 *
 * Emitters fire coloured beams across a grid. Mirrors bend them, splits copy
 * them, and targets wait to soak up exactly the colours they ask for. A
 * target receives the SET of colours of every beam that reaches it; it is
 * satisfied only when that set equals its wants exactly — no missing colour,
 * no extra one. Rotate a piece and the whole board of light re-traces. Win
 * when every target is satisfied at the same time; there is no way to lose.
 *
 * Like beam, the simulation only ever re-traces from the board; it stores no
 * cached light, so a snapshot and a fresh board always agree.
 */

export type SpectrumColor = 'red' | 'green' | 'blue';

export type SpectrumDir = 'up' | 'down' | 'left' | 'right';

export interface SpectrumEmitter {
  readonly row: number;
  readonly column: number;
  readonly dir: SpectrumDir;
  readonly color: SpectrumColor;
}

export interface SpectrumTarget {
  readonly row: number;
  readonly column: number;
  /** The exact colour set this target wants, any order. */
  readonly wants: readonly SpectrumColor[];
}

export interface SpectrumPiece {
  row: number;
  column: number;
  kind: 'mirror' | 'split';
  /** Mirror: 0 = '/', 1 = '\\'. Split: unused. */
  orient: 0 | 1;
}

export interface SpectrumConfig {
  readonly width: number;
  readonly height: number;
  readonly emitters: readonly SpectrumEmitter[];
  readonly targets: readonly SpectrumTarget[];
  readonly pieces: readonly SpectrumPiece[];
}

export interface SpectrumState {
  readonly width: number;
  readonly height: number;
  readonly emitters: readonly SpectrumEmitter[];
  readonly targets: readonly SpectrumTarget[];
  /** Mutable: a rotate move flips `orient` in place. */
  readonly pieces: SpectrumPiece[];
}

/** A cell of the grid, in board coordinates (x = column, y = row). */
export interface SpectrumPoint {
  readonly x: number;
  readonly y: number;
}

/** One beam path in flight: its polyline of cell points and its colour. */
export interface SpectrumSegment {
  readonly points: readonly SpectrumPoint[];
  readonly color: SpectrumColor;
}

export interface SpectrumTrace {
  /** One entry per target, in config order: the colour set that reached it. */
  readonly received: readonly (readonly SpectrumColor[])[];
  /** One coloured polyline per beam path, for the view to draw. */
  readonly segments: readonly SpectrumSegment[];
}

const DELTAS: Record<SpectrumDir, { dx: number; dy: number }> = {
  up: { dx: 0, dy: -1 },
  down: { dx: 0, dy: 1 },
  left: { dx: -1, dy: 0 },
  right: { dx: 1, dy: 0 },
};

/** One turn clockwise: the copy a split prism emits beside the straight beam. */
const CLOCKWISE: Record<SpectrumDir, SpectrumDir> = {
  up: 'right',
  right: 'down',
  down: 'left',
  left: 'up',
};

/** Mirror orient 0, '/': right→up, up→right, left→down, down→left. */
const MIRROR_SLASH: Record<SpectrumDir, SpectrumDir> = {
  right: 'up',
  up: 'right',
  left: 'down',
  down: 'left',
};

/** Mirror orient 1, '\\': right→down, down→right, left→up, up→left. */
const MIRROR_BACK: Record<SpectrumDir, SpectrumDir> = {
  right: 'down',
  down: 'right',
  left: 'up',
  up: 'left',
};

export function createSpectrumState(config: SpectrumConfig): SpectrumState {
  return {
    width: Math.max(1, Math.floor(config.width)),
    height: Math.max(1, Math.floor(config.height)),
    emitters: config.emitters.map((emitter) => ({ ...emitter })),
    targets: config.targets.map((target) => ({ ...target, wants: [...target.wants] })),
    pieces: config.pieces.map((piece) => ({ ...piece })),
  };
}

/** Does the received colour set equal the wanted set exactly? Order-free, no extras. */
export function colorSetsMatch(
  received: readonly SpectrumColor[],
  wants: readonly SpectrumColor[],
): boolean {
  if (received.length !== wants.length) {
    return false;
  }
  const seen = new Set(received);
  return seen.size === received.length && wants.every((color) => seen.has(color));
}

/**
 * Trace every beam from every emitter. Pure: the board in, the light out.
 *
 * Beams carry their colour; a split copy carries the same colour. Beams stop
 * at board edges and at target cells, where the beam is absorbed and adds its
 * colour to the target's received set. A visited (cell, dir, colour) pair
 * kills loops: a beam that would revisit itself simply dies on the second pass.
 */
export function traceBeams(state: SpectrumState): SpectrumTrace {
  const receivedSets = state.targets.map(() => new Set<SpectrumColor>());
  const segments: SpectrumSegment[] = [];
  const visited = new Set<string>();

  const pieceAt = new Map<string, SpectrumPiece>();
  for (const piece of state.pieces) {
    pieceAt.set(`${piece.row},${piece.column}`, piece);
  }
  const targetAt = new Map<string, number>();
  state.targets.forEach((target, index) => {
    targetAt.set(`${target.row},${target.column}`, index);
  });

  const inBoard = (x: number, y: number): boolean =>
    x >= 0 && y >= 0 && x < state.width && y < state.height;

  for (const emitter of state.emitters) {
    // Each entry is a beam in flight; a split adds one more.
    const queue: { x: number; y: number; dir: SpectrumDir; color: SpectrumColor }[] = [
      { x: emitter.column, y: emitter.row, dir: emitter.dir, color: emitter.color },
    ];

    while (queue.length > 0) {
      let { x, y, dir, color } = queue.shift()!;
      const points: SpectrumPoint[] = [{ x, y }];

      for (;;) {
        const key = `${x},${y},${dir},${color}`;
        if (visited.has(key)) {
          break; // loop: this exact coloured pass already happened, the beam dies
        }
        visited.add(key);

        const delta = DELTAS[dir];
        const nx = x + delta.dx;
        const ny = y + delta.dy;
        if (!inBoard(nx, ny)) {
          break; // edge of the board
        }
        points.push({ x: nx, y: ny });

        const targetIndex = targetAt.get(`${ny},${nx}`);
        if (targetIndex !== undefined) {
          receivedSets[targetIndex]!.add(color); // the target absorbs the beam
          break;
        }

        const piece = pieceAt.get(`${ny},${nx}`);
        if (piece !== undefined) {
          if (piece.kind === 'split') {
            // Straight through, plus one copy a quarter turn clockwise.
            queue.push({ x: nx, y: ny, dir: CLOCKWISE[dir], color });
          } else {
            dir = piece.orient === 0 ? MIRROR_SLASH[dir]! : MIRROR_BACK[dir]!;
          }
        }

        x = nx;
        y = ny;
      }

      segments.push({ points, color });
    }
  }

  return {
    received: receivedSets.map((set) => [...set]),
    segments,
  };
}

/** How many targets are satisfied by the light arriving right now? */
export function satisfiedCount(state: SpectrumState): number {
  const { received } = traceBeams(state);
  let done = 0;
  state.targets.forEach((target, index) => {
    if (colorSetsMatch(received[index] ?? [], target.wants)) {
      done += 1;
    }
  });
  return done;
}

export function allTargetsSatisfied(state: SpectrumState): boolean {
  if (state.targets.length === 0) {
    return false;
  }
  return satisfiedCount(state) === state.targets.length;
}

export function spectrumPieceAt(
  state: SpectrumState,
  row: number,
  column: number,
): SpectrumPiece | undefined {
  return state.pieces.find((piece) => piece.row === row && piece.column === column);
}

function reject(reason: string): MoveResult {
  return { accepted: false, events: [], reason };
}

function actSpectrum(state: SpectrumState, move: Move): MoveResult {
  if (move.kind !== 'rotate') {
    return reject(`unsupported move: ${String(move.kind)}`);
  }

  const row = move.row;
  const column = move.column;
  if (typeof row !== 'number' || !Number.isInteger(row)) {
    return reject('row must be an integer');
  }
  if (typeof column !== 'number' || !Number.isInteger(column)) {
    return reject('column must be an integer');
  }
  if (row < 0 || row >= state.height || column < 0 || column >= state.width) {
    return reject('cell out of range');
  }

  const piece = spectrumPieceAt(state, row, column);
  if (piece === undefined) {
    return reject('no piece at that cell');
  }

  const wasWon = allTargetsSatisfied(state);
  piece.orient = piece.orient === 0 ? 1 : 0;

  const events: GameEvent[] = [{ type: 'rotated', row, column }];
  if (!wasWon && allTargetsSatisfied(state)) {
    events.push({ type: 'solved' });
  }

  return { accepted: true, events };
}

export const spectrumMechanic: Mechanic<SpectrumState> = {
  id: 'spectrum',
  title: 'Spectrum Mix',
  copy: { unit: 'targets', wonTitle: 'SPECTRUM MIXED', lostTitle: 'NO WAY' },

  create(config, _rng: Rng) {
    return createSpectrumState((config ?? {}) as SpectrumConfig);
  },

  snapshot(state): Snapshot {
    return {
      width: state.width,
      height: state.height,
      emitters: state.emitters.map((emitter) => ({ ...emitter })),
      targets: state.targets.map((target) => ({ ...target, wants: [...target.wants] })),
      pieces: state.pieces.map((piece) => ({ ...piece })),
    };
  },

  legalMoves(state) {
    return state.pieces.map((piece) => ({
      kind: 'rotate',
      row: piece.row,
      column: piece.column,
    }));
  },

  act: actSpectrum,

  status(state): LevelStatus {
    return allTargetsSatisfied(state) ? 'won' : 'playing';
  },

  progress(state): Progress {
    return { done: satisfiedCount(state), total: Math.max(1, state.targets.length) };
  },
};
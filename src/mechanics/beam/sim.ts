import type {
  GameEvent,
  LevelStatus,
  Mechanic,
  Move,
  MoveResult,
  Progress,
  Snapshot,
} from '../../core/types';

/**
 * BEAM — a laser-routing puzzle.
 *
 * Emitters fire beams across a grid. Mirrors bend them, prisms split them,
 * and targets wait to be lit. Rotate a piece and the whole board of light
 * re-traces. Win when every target is lit at the same time; there is no
 * way to lose.
 *
 * The simulation only ever re-traces beams from the board; it stores no
 * cached light, so a snapshot and a fresh board always agree.
 */

export type BeamDir = 'up' | 'down' | 'left' | 'right';

export interface BeamEmitter {
  readonly row: number;
  readonly column: number;
  readonly dir: BeamDir;
}

export interface BeamTarget {
  readonly row: number;
  readonly column: number;
}

export interface BeamPiece {
  row: number;
  column: number;
  kind: 'mirror' | 'split';
  /** Mirror: 0 = '/', 1 = '\\'. Split: unused. */
  orient: 0 | 1;
}

export interface BeamConfig {
  readonly width: number;
  readonly height: number;
  readonly emitters: readonly BeamEmitter[];
  readonly targets: readonly BeamTarget[];
  readonly pieces: readonly BeamPiece[];
}

export interface BeamState {
  readonly width: number;
  readonly height: number;
  readonly emitters: readonly BeamEmitter[];
  readonly targets: readonly BeamTarget[];
  /** Mutable: a rotate move flips `orient` in place. */
  readonly pieces: BeamPiece[];
}

/** A cell of the grid, in board coordinates (x = column, y = row). */
export interface BeamPoint {
  readonly x: number;
  readonly y: number;
}

export interface BeamTrace {
  /** One entry per target, in config order: is it lit right now? */
  readonly lit: readonly boolean[];
  /** One polyline of cell points per beam path, for the view to draw. */
  readonly segments: readonly (readonly BeamPoint[])[];
}

const DELTAS: Record<BeamDir, { dx: number; dy: number }> = {
  up: { dx: 0, dy: -1 },
  down: { dx: 0, dy: 1 },
  left: { dx: -1, dy: 0 },
  right: { dx: 1, dy: 0 },
};

/** One turn clockwise: the copy a split prism emits beside the straight beam. */
const CLOCKWISE: Record<BeamDir, BeamDir> = {
  up: 'right',
  right: 'down',
  down: 'left',
  left: 'up',
};

/** Mirror orient 0, '/': right→up, up→right, left→down, down→left. */
const MIRROR_SLASH: Record<BeamDir, BeamDir> = {
  right: 'up',
  up: 'right',
  left: 'down',
  down: 'left',
};

/** Mirror orient 1, '\\': right→down, down→right, left→up, up→left. */
const MIRROR_BACK: Record<BeamDir, BeamDir> = {
  right: 'down',
  down: 'right',
  left: 'up',
  up: 'left',
};

export function createBeamState(config: BeamConfig): BeamState {
  return {
    width: Math.max(1, Math.floor(config.width)),
    height: Math.max(1, Math.floor(config.height)),
    emitters: config.emitters.map((emitter) => ({ ...emitter })),
    targets: config.targets.map((target) => ({ ...target })),
    pieces: config.pieces.map((piece) => ({ ...piece })),
  };
}

/**
 * Trace every beam from every emitter. Pure: the board in, the light out.
 *
 * Beams stop at board edges and at target cells (a target absorbs the beam
 * and counts lit). A visited (cell, dir) pair kills loops: a beam that would
 * revisit itself simply dies on the second pass.
 */
export function traceBeams(state: BeamState): BeamTrace {
  const lit = state.targets.map(() => false);
  const segments: BeamPoint[][] = [];
  const visited = new Set<string>();

  const pieceAt = new Map<string, BeamPiece>();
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
    const queue: { x: number; y: number; dir: BeamDir }[] = [
      { x: emitter.column, y: emitter.row, dir: emitter.dir },
    ];

    while (queue.length > 0) {
      let { x, y, dir } = queue.shift()!;
      const points: BeamPoint[] = [{ x, y }];

      for (;;) {
        const key = `${x},${y},${dir}`;
        if (visited.has(key)) {
          break; // loop: this exact pass already happened, the beam dies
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
          lit[targetIndex] = true; // the target absorbs the beam
          break;
        }

        const piece = pieceAt.get(`${ny},${nx}`);
        if (piece !== undefined) {
          if (piece.kind === 'split') {
            // Straight through, plus one copy a quarter turn clockwise.
            queue.push({ x: nx, y: ny, dir: CLOCKWISE[dir] });
          } else {
            dir = piece.orient === 0 ? MIRROR_SLASH[dir]! : MIRROR_BACK[dir]!;
          }
        }

        x = nx;
        y = ny;
      }

      segments.push(points);
    }
  }

  return { lit, segments };
}

export function litCount(state: BeamState): number {
  return traceBeams(state).lit.filter(Boolean).length;
}

export function allTargetsLit(state: BeamState): boolean {
  const { lit } = traceBeams(state);
  return lit.length > 0 && lit.every(Boolean);
}

export function beamPieceAt(state: BeamState, row: number, column: number): BeamPiece | undefined {
  return state.pieces.find((piece) => piece.row === row && piece.column === column);
}

function reject(reason: string): MoveResult {
  return { accepted: false, events: [], reason };
}

function actBeam(state: BeamState, move: Move): MoveResult {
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

  const piece = beamPieceAt(state, row, column);
  if (piece === undefined) {
    return reject('no piece at that cell');
  }

  const wasWon = allTargetsLit(state);
  piece.orient = piece.orient === 0 ? 1 : 0;

  const events: GameEvent[] = [{ type: 'rotated', row, column }];
  if (!wasWon && allTargetsLit(state)) {
    events.push({ type: 'solved' });
  }

  return { accepted: true, events };
}

export const beamMechanic: Mechanic<BeamState> = {
  id: 'beam',
  title: 'Refraction',
  copy: { unit: 'targets', wonTitle: 'LIGHT ROUTED', lostTitle: 'NO WAY' },

  create(config) {
    return createBeamState((config ?? {}) as BeamConfig);
  },

  snapshot(state): Snapshot {
    return {
      width: state.width,
      height: state.height,
      emitters: state.emitters.map((emitter) => ({ ...emitter })),
      targets: state.targets.map((target) => ({ ...target })),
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

  act: actBeam,

  status(state): LevelStatus {
    return allTargetsLit(state) ? 'won' : 'playing';
  },

  progress(state): Progress {
    return { done: litCount(state), total: Math.max(1, state.targets.length) };
  },
};
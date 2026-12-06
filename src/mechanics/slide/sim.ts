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
 * PRISM SLIDE — Arrow Puzzle-style slides on a grid.
 *
 * Every prism faces one direction and can only travel along that axis. Tap
 * one and it glides until a wall, another prism or the board edge stops it;
 * a prism that reaches the edge exits the board for good. Clear every prism
 * to win — jam the board so nothing can move anymore and the level is lost.
 */

export type SlideDir = 'left' | 'right' | 'up' | 'down';

export interface SlidePieceSpec {
  readonly row: number;
  readonly column: number;
  readonly dir: SlideDir;
}

export interface SlideConfig {
  readonly width: number;
  readonly height: number;
  readonly pieces: readonly SlidePieceSpec[];
}

export interface SlidePiece {
  row: number;
  column: number;
  dir: SlideDir;
}

export interface SlideState {
  readonly width: number;
  readonly height: number;
  /** Prisms still on the board; a piece that exits is removed. */
  pieces: SlidePiece[];
  /** The starting piece count, so progress has a denominator. */
  readonly total: number;
}

const DELTA: Record<SlideDir, readonly [number, number]> = {
  left: [0, -1],
  right: [0, 1],
  up: [-1, 0],
  down: [1, 0],
};

export function createSlideState(config: SlideConfig): SlideState {
  const pieces = config.pieces.map((piece) => ({
    row: piece.row,
    column: piece.column,
    dir: piece.dir,
  }));
  return {
    width: config.width,
    height: config.height,
    pieces,
    total: pieces.length,
  };
}

function inBounds(state: SlideState, row: number, column: number): boolean {
  return row >= 0 && row < state.height && column >= 0 && column < state.width;
}

export function pieceAt(state: SlideState, row: number, column: number): SlidePiece | null {
  return (
    state.pieces.find((piece) => piece.row === row && piece.column === column) ?? null
  );
}

/**
 * Where a piece ends up: the last free cell before the first obstacle, or
 * `exited` when nothing stands between it and the board edge (off-board
 * counts as free, so a piece already at the edge exits at once).
 * Returns null when the piece is frozen: a piece sits directly ahead.
 */
export function slideTarget(
  state: SlideState,
  piece: SlidePiece,
): { exited: boolean; toRow: number; toColumn: number } | null {
  const [dr, dc] = DELTA[piece.dir];

  // Frozen when a piece sits directly ahead: it cannot move at all.
  if (inBounds(state, piece.row + dr, piece.column + dc) &&
      pieceAt(state, piece.row + dr, piece.column + dc) !== null) {
    return null;
  }

  let row = piece.row + dr;
  let column = piece.column + dc;
  let toRow = piece.row;
  let toColumn = piece.column;

  while (inBounds(state, row, column)) {
    if (pieceAt(state, row, column) !== null) {
      // Obstacle ahead: the prism stops right in front of it.
      return { exited: false, toRow, toColumn };
    }
    toRow = row;
    toColumn = column;
    row += dr;
    column += dc;
  }

  // Ran off the far edge with nothing in the way.
  return { exited: true, toRow, toColumn };
}

export function legalSlideMoves(state: SlideState): readonly Move[] {
  return state.pieces
    .filter((piece) => slideTarget(state, piece) !== null)
    .map((piece) => ({ kind: 'slide', row: piece.row, column: piece.column }));
}

function reject(reason: string): MoveResult {
  return { accepted: false, events: [], reason };
}

function actSlide(state: SlideState, move: Move): MoveResult {
  if (move.kind !== 'slide') {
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
  if (!inBounds(state, row, column)) {
    return reject('cell out of range');
  }

  const piece = pieceAt(state, row, column);
  if (piece === null) {
    return reject('no prism at that cell');
  }

  const target = slideTarget(state, piece);
  if (target === null) {
    return reject('prism is frozen');
  }

  const fromRow = piece.row;
  const fromColumn = piece.column;
  piece.row = target.toRow;
  piece.column = target.toColumn;

  const events: GameEvent[] = [
    { type: 'slid', fromRow, fromColumn, toRow: target.toRow, toColumn: target.toColumn },
  ];

  if (target.exited) {
    state.pieces = state.pieces.filter((p) => p !== piece);
    events.push({ type: 'exited', row: fromRow, column: fromColumn, dir: piece.dir });
  }

  if (state.pieces.length === 0) {
    events.push({ type: 'solved' });
  } else if (legalSlideMoves(state).length === 0) {
    events.push({ type: 'stuck' });
  }

  return { accepted: true, events };
}

export const slideMechanic: Mechanic<SlideState> = {
  id: 'slide',
  title: 'Prism Slide',
  copy: { unit: 'prisms', wonTitle: 'BOARD CLEAR', lostTitle: 'JAMMED' },

  create(config, rng) {
    void rng;
    return createSlideState((config ?? { width: 1, height: 1, pieces: [] }) as SlideConfig);
  },

  snapshot(state): Snapshot {
    return {
      width: state.width,
      height: state.height,
      pieces: state.pieces.map((piece) => ({ ...piece })),
      total: state.total,
    };
  },

  legalMoves(state) {
    return legalSlideMoves(state);
  },

  act: actSlide,

  status(state): LevelStatus {
    if (state.pieces.length === 0) {
      return 'won';
    }
    return legalSlideMoves(state).length === 0 ? 'lost' : 'playing';
  },

  progress(state): Progress {
    return { done: state.total - state.pieces.length, total: state.total };
  },
};
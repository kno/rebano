import type {
  GameEvent,
  LevelStatus,
  Mechanic,
  Move,
  MoveResult,
  Progress,
  Rng,
  Snapshot,
  TileColor,
} from '../../core/types';

/**
 * FUSION CASCADE — the Suika-style merge-drop puzzle.
 *
 * The board is a deterministic grid of light prisms. Tap a column and the
 * current prism drops into it, falling to the lowest empty cell. Whenever two
 * prisms of the same wavelength sit side by side, they fuse into the next
 * wavelength and gravity pulls everything back down — which can set off a
 * chain of further fusions. Fuse your way up to the top wavelength to win;
 * lose when every column is full.
 *
 * The simulation never draws and the renderer never decides: this file is
 * plain state transitions, testable headless with a seeded Rng.
 */

/**
 * The six wavelengths a cascade can express, ordered like a spectrum so the
 * board reads as light. Wavelength `tier` (1-based) shows the entry at
 * `tier - 1`. The contract for this mechanic fixes this order; it is not the
 * generic `TILE_COLORS` order in core/types.
 */
export const WAVELENGTH_COLORS: readonly TileColor[] = [
  'coral',
  'amber',
  'lime',
  'teal',
  'sky',
  'violet',
];

/** The colour of a wavelength, clamped so a stray tier can never crash a view. */
export function wavelengthColor(tier: number): TileColor {
  const index = Math.max(0, Math.min(WAVELENGTH_COLORS.length - 1, tier - 1));
  return WAVELENGTH_COLORS[index]!;
}

export interface CascadeConfig {
  readonly width: number;
  readonly height: number;
  /** How many wavelengths the level uses, 1..6. Reaching `tiers` wins. */
  readonly tiers: number;
}

export interface CascadeState {
  readonly width: number;
  readonly height: number;
  readonly tiers: number;
  /** grid[row][column]; row 0 is the top. A number is a prism tier, null is empty. */
  readonly grid: (number | null)[][];
  /**
   * The prism about to drop, and the one queued behind it. Mutable because a
   * drop rotates the queue in place; the snapshot still copies them out.
   */
  current: number;
  next: number;
  /**
   * The injected source of randomness, kept on the state because every drop
   * draws the following prism. It is deliberately absent from the snapshot:
   * saves and tests compare structure, not the stream.
   */
  readonly rng: Rng;
}

/** Hard ceiling on merges per resolution, so a pathological board cannot hang. */
const MAX_MERGES = 100;
/** The contract allows at most six wavelengths. */
const MAX_TIERS = 6;

/**
 * The tier a drop queues: the three lowest wavelengths are drawn, so the top
 * wavelength always has to be fused into. With `tiers - 1 <= 3` the span
 * shrinks and only the lower wavelengths appear.
 */
export function drawTier(rng: Rng, tiers: number): number {
  const span = Math.min(3, tiers - 1);
  return 1 + Math.floor(rng() * span);
}

export function createCascadeState(config: CascadeConfig, rng: Rng): CascadeState {
  const width = Math.max(1, Math.floor(config.width));
  const height = Math.max(1, Math.floor(config.height));
  const tiers = Math.max(1, Math.min(MAX_TIERS, Math.floor(config.tiers)));

  const grid: (number | null)[][] = [];
  for (let row = 0; row < height; row += 1) {
    grid.push(new Array<number | null>(width).fill(null));
  }

  return {
    width,
    height,
    tiers,
    grid,
    current: drawTier(rng, tiers),
    next: drawTier(rng, tiers),
    rng,
  };
}

/** The lowest empty cell of a column, or -1 when the column is full. */
export function lowestEmptyRow(state: CascadeState, column: number): number {
  for (let row = state.height - 1; row >= 0; row -= 1) {
    if (state.grid[row]![column] === null) {
      return row;
    }
  }
  return -1;
}

/** Whether a drop into the column is legal: there must be an empty cell. */
export function canDrop(state: CascadeState, column: number): boolean {
  return (
    column >= 0 &&
    column < state.width &&
    state.grid.some((row) => row[column] === null)
  );
}

/** Every prism falls to the lowest empty cell of its column. */
function applyGravity(grid: (number | null)[][]): void {
  for (let column = 0; column < grid[0]!.length; column += 1) {
    let write = grid.length - 1;
    for (let row = grid.length - 1; row >= 0; row -= 1) {
      const tier = grid[row]![column]!;
      if (tier === null) {
        continue;
      }
      grid[row]![column] = null;
      grid[write]![column] = tier;
      write -= 1;
    }
  }
}

interface Pair {
  /** The first-scanned cell; the fused prism lands here. */
  readonly row: number;
  readonly column: number;
  /** Its orthogonally-adjacent same-tier partner; this cell becomes empty. */
  readonly partnerRow: number;
  readonly partnerColumn: number;
}

/**
 * The first orthogonally-adjacent same-tier pair, scanning rows top to
 * bottom and columns left to right. Within one cell the right neighbour is
 * checked before the one below, so the scan order is fully deterministic.
 */
function findPair(grid: (number | null)[][]): Pair | null {
  const width = grid[0]!.length;

  for (let row = 0; row < grid.length; row += 1) {
    for (let column = 0; column < width; column += 1) {
      const tier = grid[row]![column]!;
      if (tier === null) {
        continue;
      }
      if (column + 1 < width && grid[row]![column + 1] === tier) {
        return { row, column, partnerRow: row, partnerColumn: column + 1 };
      }
      if (row + 1 < grid.length && grid[row + 1]![column] === tier) {
        return { row, column, partnerRow: row + 1, partnerColumn: column };
      }
    }
  }

  return null;
}

/**
 * Merge and cascade until the board is stable: fuse the first same-tier pair,
 * re-apply gravity, and scan again. The fused prism lands at the first-scanned
 * cell and its partner becomes empty.
 */
function resolve(state: CascadeState, events: GameEvent[]): void {
  for (let merge = 0; merge < MAX_MERGES; merge += 1) {
    const pair = findPair(state.grid);
    if (pair === null) {
      return;
    }

    const tier = state.grid[pair.row]![pair.column]!;
    state.grid[pair.row]![pair.column] = tier + 1;
    state.grid[pair.partnerRow]![pair.partnerColumn] = null;
    events.push({
      type: 'merged',
      row: pair.row,
      column: pair.column,
      // The wavelength the fusion produced.
      tier: tier + 1,
      cascade: merge,
    });

    applyGravity(state.grid);
  }
}

function hasTopTier(state: CascadeState): boolean {
  return state.grid.some((row) => row.some((tier) => tier === state.tiers));
}

function isBoardFull(state: CascadeState): boolean {
  return state.grid.every((row) => row.every((tier) => tier !== null));
}

function reject(reason: string): MoveResult {
  return { accepted: false, events: [], reason };
}

function actCascade(state: CascadeState, move: Move): MoveResult {
  if (move.kind !== 'drop') {
    return reject(`unsupported move: ${String(move.kind)}`);
  }

  const column = move.column;
  if (typeof column !== 'number' || !Number.isInteger(column)) {
    return reject('column must be an integer');
  }
  if (column < 0 || column >= state.width) {
    return reject('column out of range');
  }

  const row = lowestEmptyRow(state, column);
  if (row === -1) {
    return reject('column is full');
  }

  const events: GameEvent[] = [];
  state.grid[row]![column] = state.current;
  events.push({ type: 'dropped', column });

  state.current = state.next;
  state.next = drawTier(state.rng, state.tiers);

  resolve(state, events);

  if (hasTopTier(state)) {
    events.push({ type: 'solved' });
  } else if (isBoardFull(state)) {
    events.push({ type: 'stuck' });
  }

  return { accepted: true, events };
}

function highestTier(state: CascadeState): number {
  let done = 0;
  for (const row of state.grid) {
    for (const tier of row) {
      if (tier !== null && tier > done) {
        done = tier;
      }
    }
  }
  return done;
}

export const cascadeMechanic: Mechanic<CascadeState> = {
  id: 'cascade',
  title: 'Fusion Cascade',
  copy: { unit: 'wavelengths', wonTitle: 'FULL SPECTRUM', lostTitle: 'BOARD FULL' },

  create(config, rng) {
    return createCascadeState((config ?? {}) as CascadeConfig, rng);
  },

  snapshot(state): Snapshot {
    return {
      width: state.width,
      height: state.height,
      tiers: state.tiers,
      grid: state.grid.map((row) => [...row]),
      current: state.current,
      next: state.next,
    };
  },

  legalMoves(state) {
    const moves: Move[] = [];
    for (let column = 0; column < state.width; column += 1) {
      if (state.grid.some((row) => row[column] === null)) {
        moves.push({ kind: 'drop', column });
      }
    }
    return moves;
  },

  act: actCascade,

  status(state): LevelStatus {
    if (hasTopTier(state)) {
      return 'won';
    }
    return isBoardFull(state) ? 'lost' : 'playing';
  },

  progress(state): Progress {
    return { done: highestTier(state), total: Math.max(1, state.tiers) };
  },
};
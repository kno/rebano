import { mulberry32, shuffle } from '../../core/rng';
import { TILE_COLORS } from '../../core/types';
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
 * SAND FLOW — the "Sand Balls" mechanic.
 *
 * A grid of diggable rock and coloured grains. Carving rock away opens a path;
 * gravity does the rest, one cell per step, until a grain falls out of the
 * bottom row into the collector. Every rock is diggable, so a level can never
 * become unsolvable: this mechanic has no lose state on purpose.
 */

export type SandCell = 'rock' | TileColor | null;

export interface SandFlowConfig {
  readonly colors?: readonly TileColor[];
  readonly grainsPerColor?: number;
  readonly columns?: number;
  readonly rows?: number;
  readonly rockRows?: number;
  readonly stepMs?: number;
}

export interface SandFlowState {
  readonly columns: number;
  readonly rows: number;
  readonly stepMs: number;
  /** grid[row][column]; row 0 is the top. */
  readonly grid: SandCell[][];
  /** Grains of each colour that must reach the collector. */
  readonly targets: Record<string, number>;
  readonly collected: Record<string, number>;
  readonly totalGrains: number;
  collectedCount: number;
  elapsedMs: number;
}

export interface SandFlowInit {
  readonly grid: readonly (readonly SandCell[])[];
  readonly stepMs?: number;
  readonly targets?: Record<string, number>;
}

export interface SandFlowLevel {
  readonly state: SandFlowState;
}

const DEFAULT_COLORS = TILE_COLORS.slice(0, 3);

export function isGrain(cell: SandCell): cell is TileColor {
  return cell !== null && cell !== 'rock';
}

export function createSandFlowState(init: SandFlowInit): SandFlowState {
  const rows = init.grid.length;
  const columns = Math.max(1, ...init.grid.map((row) => row.length));

  const grid: SandCell[][] = [];
  const targets: Record<string, number> = { ...(init.targets ?? {}) };
  let totalGrains = 0;

  for (let row = 0; row < rows; row += 1) {
    const source = init.grid[row] ?? [];
    const copy: SandCell[] = [];
    for (let column = 0; column < columns; column += 1) {
      const cell = source[column] ?? null;
      copy.push(cell);
      if (isGrain(cell)) {
        totalGrains += 1;
        if (!init.targets) {
          targets[cell] = (targets[cell] ?? 0) + 1;
        }
      }
    }
    grid.push(copy);
  }

  const collected: Record<string, number> = {};
  for (const color of Object.keys(targets)) {
    collected[color] = 0;
  }

  return {
    columns,
    rows,
    stepMs: Math.max(16, init.stepMs ?? 90),
    grid,
    targets,
    collected,
    totalGrains,
    collectedCount: 0,
    elapsedMs: 0,
  };
}

export function generateSandFlowState(
  rng: Rng,
  config: SandFlowConfig = {},
): SandFlowLevel {
  const colors = config.colors && config.colors.length > 0 ? config.colors : DEFAULT_COLORS;
  const columns = Math.max(3, config.columns ?? 7);
  const rows = Math.max(4, config.rows ?? 9);
  const rockRows = Math.max(1, Math.min(rows - 2, config.rockRows ?? 3));
  const stepMs = Math.max(16, config.stepMs ?? 90);

  const grid: SandCell[][] = [];
  for (let row = 0; row < rows; row += 1) {
    grid.push(new Array<SandCell>(columns).fill(null));
  }

  const rockBandTop = rows - rockRows;
  let rocks = 0;
  for (let row = rockBandTop; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      if (rng() < 0.8) {
        grid[row]![column] = 'rock';
        rocks += 1;
      }
    }
  }
  if (rocks === 0) {
    grid[rows - 1]![Math.floor(columns / 2)] = 'rock';
  }

  // Grains live strictly above the rock band, so every level needs digging.
  const free: { row: number; column: number }[] = [];
  for (let row = 0; row < rockBandTop; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      free.push({ row, column });
    }
  }

  const roomPerColor = Math.max(1, Math.floor(free.length / colors.length));
  const perColor = Math.min(Math.max(1, config.grainsPerColor ?? 6), roomPerColor);

  const grains: TileColor[] = [];
  for (const color of colors) {
    for (let grain = 0; grain < perColor; grain += 1) {
      grains.push(color);
    }
  }

  const placed = shuffle(free, rng).slice(0, grains.length);
  shuffle(grains, rng).forEach((color, index) => {
    const cell = placed[index];
    if (cell) {
      grid[cell.row]![cell.column] = color;
    }
  });

  return { state: createSandFlowState({ grid, stepMs }) };
}

export function generateSandFlowLevel(
  seed: number,
  config: SandFlowConfig = {},
): SandFlowLevel {
  return generateSandFlowState(mulberry32(seed), config);
}

function reject(reason: string): MoveResult {
  return { accepted: false, events: [], reason };
}

function actSandFlow(state: SandFlowState, move: Move): MoveResult {
  if (move.kind !== 'dig') {
    return reject(`unsupported move: ${String(move.kind)}`);
  }

  const column = move.column;
  const row = move.row;
  if (typeof column !== 'number' || !Number.isInteger(column)) {
    return reject('column must be an integer');
  }
  if (typeof row !== 'number' || !Number.isInteger(row)) {
    return reject('row must be an integer');
  }
  if (column < 0 || column >= state.columns || row < 0 || row >= state.rows) {
    return reject('cell out of range');
  }
  if (state.grid[row]![column] !== 'rock') {
    return reject('only rock can be dug');
  }

  state.grid[row]![column] = null;
  return { accepted: true, events: [{ type: 'rock-dug', column, row }] };
}

/** One gravity pass. Rows run bottom-up so a grain moves at most one cell. */
function gravityPass(state: SandFlowState): GameEvent[] {
  const events: GameEvent[] = [];

  for (let row = state.rows - 1; row >= 0; row -= 1) {
    for (let column = 0; column < state.columns; column += 1) {
      const cell: SandCell = state.grid[row]![column] ?? null;
      if (!isGrain(cell)) {
        continue;
      }

      const below = row + 1;
      if (below >= state.rows) {
        state.grid[row]![column] = null;
        state.collected[cell] = (state.collected[cell] ?? 0) + 1;
        state.collectedCount += 1;
        events.push({ type: 'grain-collected', color: cell, column });
        continue;
      }

      if (state.grid[below]![column] === null) {
        state.grid[below]![column] = cell;
        state.grid[row]![column] = null;
      }
    }
  }

  return events;
}

function tickSandFlow(state: SandFlowState, dtMs: number): readonly GameEvent[] {
  if (!Number.isFinite(dtMs) || dtMs <= 0) {
    return [];
  }

  state.elapsedMs += dtMs;
  const events: GameEvent[] = [];

  while (state.elapsedMs >= state.stepMs) {
    state.elapsedMs -= state.stepMs;
    events.push(...gravityPass(state));
  }

  return events;
}

export const sandFlowMechanic: Mechanic<SandFlowState> = {
  id: 'sand-flow',
  title: 'Sand Flow',

  create(config, rng) {
    return generateSandFlowState(rng, (config ?? {}) as SandFlowConfig).state;
  },

  snapshot(state): Snapshot {
    return {
      columns: state.columns,
      rows: state.rows,
      stepMs: state.stepMs,
      grid: state.grid.map((row) => [...row]),
      targets: { ...state.targets },
      collected: { ...state.collected },
      totalGrains: state.totalGrains,
      collectedCount: state.collectedCount,
    };
  },

  legalMoves(state) {
    const moves: Move[] = [];
    for (let row = 0; row < state.rows; row += 1) {
      for (let column = 0; column < state.columns; column += 1) {
        if (state.grid[row]![column] === 'rock') {
          moves.push({ kind: 'dig', column, row });
        }
      }
    }
    return moves;
  },

  act: actSandFlow,
  tick: tickSandFlow,

  status(state): LevelStatus {
    return state.collectedCount >= state.totalGrains ? 'won' : 'playing';
  },

  progress(state): Progress {
    return { done: state.collectedCount, total: state.totalGrains };
  },
};

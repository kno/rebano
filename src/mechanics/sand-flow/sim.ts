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
 * SAND FLOW — the "Sand Balls" mechanic, with an economy.
 *
 * The grid holds three kinds of cell: diggable rock, indestructible bedrock and
 * coloured grains. Grains fall one cell per step until they leave the bottom
 * row and land in the collector.
 *
 * The tension is what makes it a game rather than a toy:
 * - every rock you remove spends one of a limited number of digs;
 * - bedrock can never be removed, so some grains are lost for good;
 * - the level demands a quota, so spending digs on the wrong column loses.
 *
 * A column is freed by removing every rock in it: with straight-down gravity
 * that is the exact cost of every grain in that column, which is what lets the
 * generator guarantee a quota is reachable before shipping a level.
 */

export type SandCell = 'rock' | 'bedrock' | TileColor | null;

export interface SandFlowConfig {
  readonly colors?: readonly TileColor[];
  readonly grainsPerColor?: number;
  readonly columns?: number;
  readonly rows?: number;
  readonly rockRows?: number;
  /** Share of cells in the rock band that become indestructible bedrock. */
  readonly bedrockRate?: number;
  /** Digs granted beyond the cheapest plan that reaches the quota. */
  readonly spareDigs?: number;
  /** Share of the placed grains the player must collect, 0..1. */
  readonly quotaShare?: number;
  readonly stepMs?: number;
}

export interface SandFlowState {
  readonly columns: number;
  readonly rows: number;
  readonly stepMs: number;
  /** grid[row][column]; row 0 is the top. */
  readonly grid: SandCell[][];
  /** Grains of each colour that are on the board, for the collector strip. */
  readonly targets: Record<string, number>;
  readonly collected: Record<string, number>;
  readonly totalGrains: number;
  /** Grains that must reach the collector to win. */
  readonly quota: number;
  /** Digs allowed for the whole level. */
  readonly digBudget: number;
  digsUsed: number;
  collectedCount: number;
  elapsedMs: number;
}

export interface SandFlowInit {
  readonly grid: readonly (readonly SandCell[])[];
  readonly stepMs?: number;
  readonly quota?: number;
  readonly digBudget?: number;
  readonly targets?: Record<string, number>;
}

export interface SandFlowLevel {
  readonly state: SandFlowState;
}

const DEFAULT_COLORS = TILE_COLORS.slice(0, 3);

export function isGrain(cell: SandCell): cell is TileColor {
  return cell !== null && cell !== 'rock' && cell !== 'bedrock';
}

export function isRock(cell: SandCell): boolean {
  return cell === 'rock';
}

function isReachableFrom(grid: readonly (readonly SandCell[])[], row: number, column: number): boolean {
  for (let below = row + 1; below < grid.length; below += 1) {
    if (grid[below]?.[column] === 'bedrock') {
      return false;
    }
  }
  return true;
}

/** Every grain in a column is reachable exactly when nothing solid blocks below it. */
export function isColumnReachable(state: SandFlowState, column: number): boolean {
  for (let row = 0; row < state.rows; row += 1) {
    if (isGrain(state.grid[row]![column] ?? null)) {
      return isReachableFrom(state.grid, row, column);
    }
  }
  return false;
}

/** Rocks left to remove before this column's grains can fall all the way out. */
export function columnCost(state: SandFlowState, column: number): number {
  let rocks = 0;
  for (let row = 0; row < state.rows; row += 1) {
    if (state.grid[row]![column] === 'rock') {
      rocks += 1;
    }
  }
  return rocks;
}

/** Grains still on the board in a column. */
export function columnGrains(state: SandFlowState, column: number): number {
  let grains = 0;
  for (let row = 0; row < state.rows; row += 1) {
    if (isGrain(state.grid[row]![column] ?? null)) {
      grains += 1;
    }
  }
  return grains;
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
    quota: Math.min(totalGrains, Math.max(1, init.quota ?? totalGrains)),
    digBudget: Math.max(0, init.digBudget ?? 0),
    digsUsed: 0,
    collectedCount: 0,
    elapsedMs: 0,
  };
}

interface ColumnPlan {
  readonly column: number;
  readonly cost: number;
  readonly gains: number;
}

/** Reachable columns ranked by grains per dig. */
export function planColumns(state: SandFlowState): ColumnPlan[] {
  const plans: ColumnPlan[] = [];

  for (let column = 0; column < state.columns; column += 1) {
    const gains = columnGrains(state, column);
    if (gains === 0 || !isColumnReachable(state, column)) {
      continue;
    }
    plans.push({ column, cost: columnCost(state, column), gains });
  }

  plans.sort((left, right) => {
    const leftRatio = left.cost === 0 ? Number.POSITIVE_INFINITY : left.gains / left.cost;
    const rightRatio = right.cost === 0 ? Number.POSITIVE_INFINITY : right.gains / right.cost;
    if (leftRatio !== rightRatio) {
      return rightRatio - leftRatio;
    }
    return left.cost - right.cost;
  });

  return plans;
}

/** Digs needed by the greedy plan to reach `quota` grains. Infinity if impossible. */
export function planCostForQuota(state: SandFlowState, quota: number): number {
  let cost = 0;
  let gains = 0;

  for (const plan of planColumns(state)) {
    if (gains >= quota) {
      break;
    }
    cost += plan.cost;
    gains += plan.gains;
  }

  return gains >= quota ? cost : Number.POSITIVE_INFINITY;
}

export function generateSandFlowState(
  rng: Rng,
  config: SandFlowConfig = {},
): SandFlowLevel {
  const colors = config.colors && config.colors.length > 0 ? config.colors : DEFAULT_COLORS;
  const columns = Math.max(3, config.columns ?? 7);
  const rows = Math.max(5, config.rows ?? 10);
  const rockRows = Math.max(1, Math.min(rows - 2, config.rockRows ?? 3));
  const bedrockRate = Math.min(1, Math.max(0, config.bedrockRate ?? 0.25));
  const stepMs = Math.max(16, config.stepMs ?? 90);

  const grid: SandCell[][] = [];
  for (let row = 0; row < rows; row += 1) {
    grid.push(new Array<SandCell>(columns).fill(null));
  }

  // A band of rock at the bottom, part of it permanently solid.
  const rockTop = rows - rockRows;
  for (let row = rockTop; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      grid[row]![column] = rng() < bedrockRate ? 'bedrock' : 'rock';
    }
  }

  // Grains above the band, so every level needs digging.
  const free: { row: number; column: number }[] = [];
  for (let row = 0; row < rockTop; row += 1) {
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

  const places = shuffle(free, rng).slice(0, grains.length);
  shuffle(grains, rng).forEach((color, index) => {
    const cell = places[index];
    if (cell) {
      grid[cell.row]![cell.column] = color;
    }
  });

  const draft = createSandFlowState({ grid, stepMs });
  const quotaShare = Math.min(1, Math.max(0.2, config.quotaShare ?? 0.75));

  // The quota must be payable: take the greedy plan's reach and keep a margin.
  let quota = Math.max(1, Math.ceil(draft.totalGrains * quotaShare));
  let cost = planCostForQuota(draft, quota);

  while (!Number.isFinite(cost) && quota > 1) {
    quota -= 1;
    cost = planCostForQuota(draft, quota);
  }

  const payable = Number.isFinite(cost) ? cost : 0;
  const spare = Math.max(0, config.spareDigs ?? 3);

  return {
    state: createSandFlowState({
      grid,
      stepMs,
      quota,
      digBudget: payable + spare,
    }),
  };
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
  if (state.digsUsed >= state.digBudget) {
    return reject('no digs left');
  }

  state.grid[row]![column] = null;
  state.digsUsed += 1;
  return {
    accepted: true,
    events: [{ type: 'rock-dug', column, row, digsLeft: state.digBudget - state.digsUsed }],
  };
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

function anythingCanStillFall(state: SandFlowState): boolean {
  for (let row = 0; row < state.rows - 1; row += 1) {
    for (let column = 0; column < state.columns; column += 1) {
      if (isGrain(state.grid[row]![column] ?? null) && state.grid[row + 1]![column] === null) {
        return true;
      }
    }
  }

  // A grain in the last row still falls out into the collector.
  for (let column = 0; column < state.columns; column += 1) {
    if (isGrain(state.grid[state.rows - 1]![column] ?? null)) {
      return true;
    }
  }

  return false;
}

function canStillDig(state: SandFlowState): boolean {
  if (state.digsUsed >= state.digBudget) {
    return false;
  }
  for (let row = 0; row < state.rows; row += 1) {
    for (let column = 0; column < state.columns; column += 1) {
      if (state.grid[row]![column] === 'rock') {
        return true;
      }
    }
  }
  return false;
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
      quota: state.quota,
      digBudget: state.digBudget,
      digsUsed: state.digsUsed,
      collectedCount: state.collectedCount,
    };
  },

  legalMoves(state) {
    const moves: Move[] = [];
    if (state.digsUsed >= state.digBudget) {
      return moves;
    }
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
    if (state.collectedCount >= state.quota) {
      return 'won';
    }
    return !canStillDig(state) && !anythingCanStillFall(state) ? 'lost' : 'playing';
  },

  progress(state): Progress {
    return { done: state.collectedCount, total: state.quota };
  },
};

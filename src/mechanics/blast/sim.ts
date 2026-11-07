import { mulberry32, randInt, shuffle } from '../../core/rng';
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
 * BLAST SHOOTER — the "This is Blast" mechanic.
 *
 * The board is a set of columns of colour tiles. Below it sits a rack of
 * shooters, each carrying a colour and a number of charges. The player picks a
 * shooter and a column: the shooter fires from the base of that column and
 * clears up to `charges` consecutive tiles of its own colour, bottom up. The
 * first tile of another colour stops the shot, and a shot fired into a column
 * whose bottom tile does not match is simply wasted.
 *
 * A level is solvable by construction: the board is built out of shooting
 * segments, and the rack is a shuffled cover of those segments.
 */

export interface BlastShooter {
  readonly color: TileColor;
  readonly charges: number;
}

export interface BlastState {
  readonly columns: number;
  /** columnTiles[column] is ordered bottom -> top. */
  readonly columnTiles: TileColor[][];
  /** null means that shooter has already been fired. */
  readonly shooters: (BlastShooter | null)[];
  cleared: number;
  readonly totalTiles: number;
}

export interface BlastInit {
  readonly columns?: number;
  readonly columnTiles: readonly (readonly TileColor[])[];
  readonly shooters: readonly (BlastShooter | null)[];
}

export interface BlastLevelOptions {
  readonly columns?: number;
  readonly maxHeight?: number;
  /** Maximum number of shooters a single colour segment may be split into. */
  readonly split?: number;
  readonly palette?: readonly TileColor[];
}

export interface BlastSolutionStep {
  readonly shooterIndex: number;
  readonly column: number;
}

export interface BlastLevel {
  readonly state: BlastState;
  readonly solution: readonly BlastSolutionStep[];
}

export function createBlastState(init: BlastInit): BlastState {
  const columns = Math.max(1, init.columns ?? init.columnTiles.length);
  const columnTiles: TileColor[][] = [];
  for (let column = 0; column < columns; column += 1) {
    columnTiles.push([...(init.columnTiles[column] ?? [])]);
  }

  return {
    columns,
    columnTiles,
    shooters: [...init.shooters],
    cleared: 0,
    totalTiles: columnTiles.reduce((sum, tiles) => sum + tiles.length, 0),
  };
}

function pickDifferentColor(
  palette: readonly TileColor[],
  previous: TileColor | null,
  rng: Rng,
): TileColor {
  const candidates = palette.length > 1 ? palette.filter((color) => color !== previous) : palette;
  const pool = candidates.length > 0 ? candidates : palette;
  return pool[Math.min(pool.length - 1, Math.floor(rng() * pool.length))]!;
}

function splitSegment(length: number, maxPieces: number, rng: Rng): number[] {
  const ceiling = Math.min(Math.max(1, maxPieces), length);
  const count = randInt(rng, 1, ceiling);
  const sizes = new Array<number>(count).fill(1);
  let extra = length - count;

  while (extra > 0) {
    const index = randInt(rng, 0, count - 1);
    sizes[index] = sizes[index]! + 1;
    extra -= 1;
  }

  return sizes;
}

export function generateBlastState(rng: Rng, options: BlastLevelOptions = {}): BlastLevel {
  const columns = Math.max(1, options.columns ?? 5);
  const maxHeight = Math.max(1, options.maxHeight ?? 4);
  const split = Math.max(1, options.split ?? 2);
  const palette =
    options.palette && options.palette.length > 0 ? options.palette : TILE_COLORS.slice(0, 4);

  const columnTiles: TileColor[][] = [];
  const plan: { shooter: BlastShooter; column: number }[] = [];

  for (let column = 0; column < columns; column += 1) {
    const height = randInt(rng, 1, maxHeight);
    const tiles: TileColor[] = [];
    let remaining = height;
    let previous: TileColor | null = null;

    while (remaining > 0) {
      const color = pickDifferentColor(palette, previous, rng);
      const length = randInt(rng, 1, Math.min(3, remaining));

      for (let tile = 0; tile < length; tile += 1) {
        tiles.push(color);
      }

      for (const charges of splitSegment(length, split, rng)) {
        plan.push({ shooter: { color, charges }, column });
      }

      remaining -= length;
      previous = color;
    }

    columnTiles.push(tiles);
  }

  const rackOrder = shuffle(
    Array.from(plan, (_, index) => index),
    rng,
  );
  const shooters = new Array<BlastShooter | null>(plan.length).fill(null);
  const slotOfPlanStep = new Map<number, number>();

  rackOrder.forEach((planIndex, slot) => {
    shooters[slot] = plan[planIndex]!.shooter;
    slotOfPlanStep.set(planIndex, slot);
  });

  const solution = plan.map((step, planIndex) => ({
    shooterIndex: slotOfPlanStep.get(planIndex)!,
    column: step.column,
  }));

  return { state: createBlastState({ columns, columnTiles, shooters }), solution };
}

export function generateBlastLevel(seed: number, options: BlastLevelOptions = {}): BlastLevel {
  return generateBlastState(mulberry32(seed), options);
}

function readInteger(move: Move, key: string): number | null {
  const value = move[key];
  return typeof value === 'number' && Number.isInteger(value) ? value : null;
}

function reject(reason: string): MoveResult {
  return { accepted: false, events: [], reason };
}

function actBlast(state: BlastState, move: Move): MoveResult {
  if (move.kind !== 'fire') {
    return reject(`unsupported move: ${String(move.kind)}`);
  }

  const shooterIndex = readInteger(move, 'shooterIndex');
  const column = readInteger(move, 'column');

  if (shooterIndex === null || shooterIndex < 0 || shooterIndex >= state.shooters.length) {
    return reject('shooter index out of range');
  }
  if (column === null || column < 0 || column >= state.columns) {
    return reject('column out of range');
  }

  const shooter = state.shooters[shooterIndex];
  if (!shooter) {
    return reject('shooter already fired');
  }

  const tiles = state.columnTiles[column]!;
  let hits = 0;
  while (hits < shooter.charges && hits < tiles.length && tiles[hits] === shooter.color) {
    hits += 1;
  }

  tiles.splice(0, hits);
  state.shooters[shooterIndex] = null;
  state.cleared += hits;

  if (hits === 0) {
    return { accepted: true, events: [{ type: 'shot-wasted', column, color: shooter.color }] };
  }

  const event: GameEvent = {
    type: 'tiles-cleared',
    column,
    color: shooter.color,
    count: hits,
  };
  return { accepted: true, events: [event] };
}

function statusOf(state: BlastState): LevelStatus {
  if (state.cleared >= state.totalTiles) {
    return 'won';
  }
  return state.shooters.every((shooter) => shooter === null) ? 'lost' : 'playing';
}

export const blastMechanic: Mechanic<BlastState> = {
  id: 'blast',
  title: 'Blast Shooter',

  create(config, rng) {
    return generateBlastState(rng, (config ?? {}) as BlastLevelOptions).state;
  },

  snapshot(state): Snapshot {
    return {
      columns: state.columns,
      columnTiles: state.columnTiles.map((tiles) => [...tiles]),
      shooters: state.shooters.map((shooter) =>
        shooter ? { color: shooter.color, charges: shooter.charges } : null,
      ),
      cleared: state.cleared,
      totalTiles: state.totalTiles,
    };
  },

  legalMoves(state) {
    const moves: Move[] = [];
    state.shooters.forEach((shooter, shooterIndex) => {
      if (!shooter) {
        return;
      }
      for (let column = 0; column < state.columns; column += 1) {
        moves.push({ kind: 'fire', shooterIndex, column });
      }
    });
    return moves;
  },

  act: actBlast,

  status: statusOf,

  progress(state): Progress {
    return { done: state.cleared, total: state.totalTiles };
  },
};

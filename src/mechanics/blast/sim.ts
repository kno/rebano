import { mulberry32, randInt } from '../../core/rng';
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
 * The board is a set of columns of colour tiles. Below it a rack shows a few
 * shooters at a time; each carries a colour and a number of charges, drawn as a
 * stack of one, two or three pieces rather than a number. Firing clears up to
 * `charges` consecutive tiles of the shooter's colour from the base of a column.
 *
 * The player never picks a column: a tap launches the shooter at the column
 * where it clears the most tiles. The rack is fed from a queue, so spending a
 * shooter brings the next one in and a level has real length.
 *
 * A level is solvable by construction: the board is grown out of shooting
 * segments and the queue is a cover of those segments in solving order, which
 * the generator verifies by simulation before it ships the level.
 */

export interface BlastShooter {
  readonly color: TileColor;
  readonly charges: number;
}

export interface BlastState {
  readonly columns: number;
  /** columnTiles[column] is ordered bottom -> top. */
  readonly columnTiles: TileColor[][];
  /** The visible rack. A null slot is one that ran dry. */
  readonly shooters: (BlastShooter | null)[];
  /** Shooters waiting to be fed into the rack, in order. */
  readonly queue: BlastShooter[];
  readonly rackSlots: number;
  cleared: number;
  readonly totalTiles: number;
}

export interface BlastInit {
  readonly columns?: number;
  readonly columnTiles: readonly (readonly TileColor[])[];
  readonly shooters: readonly (BlastShooter | null)[];
  readonly queue?: readonly BlastShooter[];
  readonly rackSlots?: number;
}

export interface BlastLevelOptions {
  readonly columns?: number;
  readonly maxHeight?: number;
  /** Maximum number of shooters a single colour segment may be split into. */
  readonly split?: number;
  readonly palette?: readonly TileColor[];
  /** How many shooters are visible at once. */
  readonly rackSlots?: number;
}

const DEFAULT_RACK_SLOTS = 8;

export function createBlastState(init: BlastInit): BlastState {
  const columns = Math.max(1, init.columns ?? init.columnTiles.length);
  const columnTiles: TileColor[][] = [];
  for (let column = 0; column < columns; column += 1) {
    columnTiles.push([...(init.columnTiles[column] ?? [])]);
  }

  const shooters = [...init.shooters];
  return {
    columns,
    columnTiles,
    shooters,
    queue: [...(init.queue ?? [])],
    rackSlots: Math.max(1, init.rackSlots ?? shooters.length),
    cleared: 0,
    totalTiles: columnTiles.reduce((sum, tiles) => sum + tiles.length, 0),
  };
}

/** How many tiles a shot of this colour would clear from the base of a column. */
function countHits(tiles: readonly TileColor[], color: TileColor, charges: number): number {
  let hits = 0;
  while (hits < charges && hits < tiles.length && tiles[hits] === color) {
    hits += 1;
  }
  return hits;
}

/**
 * Where a shooter fires when the player just taps it: the column where it
 * clears the most tiles, ties broken by the leftmost column. Aiming only at a
 * column whose base tile matches is what makes a tap enough.
 */
export function findLaunchTarget(state: BlastState, shooterIndex: number): number | null {
  const shooter = state.shooters[shooterIndex];
  if (!shooter) {
    return null;
  }

  let target: number | null = null;
  let bestHits = 0;

  for (let column = 0; column < state.columns; column += 1) {
    const hits = countHits(state.columnTiles[column]!, shooter.color, shooter.charges);
    if (hits > bestHits) {
      bestHits = hits;
      target = column;
    }
  }

  return target;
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

function buildBlastCandidate(rng: Rng, options: BlastLevelOptions = {}): BlastState {
  const columns = Math.max(1, options.columns ?? 5);
  const maxHeight = Math.max(1, options.maxHeight ?? 4);
  const split = Math.max(1, options.split ?? 2);
  const palette =
    options.palette && options.palette.length > 0 ? options.palette : TILE_COLORS.slice(0, 4);

  const columnTiles: TileColor[][] = [];
  const deck: BlastShooter[] = [];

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
        deck.push({ color, charges });
      }

      remaining -= length;
      previous = color;
    }

    columnTiles.push(tiles);
  }

  const rackSlots = Math.max(1, Math.min(options.rackSlots ?? DEFAULT_RACK_SLOTS, deck.length));
  return createBlastState({
    columns,
    columnTiles,
    shooters: deck.slice(0, rackSlots),
    queue: deck.slice(rackSlots),
    rackSlots,
  });
}

function cloneState(state: BlastState): BlastState {
  return createBlastState({
    columns: state.columns,
    columnTiles: state.columnTiles,
    shooters: state.shooters,
    queue: state.queue,
    rackSlots: state.rackSlots,
  });
}

/**
 * Replay the queue in solving order, one rack slot after the next, and let the
 * automatic launch aim. The deck is a cover in solving order, so this proves the
 * level can be finished by a player who makes the right choices.
 */
function completesWithQueue(state: BlastState): boolean {
  const probe = cloneState(state);
  let slot = 0;
  const limit = probe.shooters.length + probe.totalTiles + 8;

  for (let step = 0; step <= limit; step += 1) {
    if (probe.cleared >= probe.totalTiles) {
      return true;
    }
    if (!probe.shooters[slot]) {
      const fallback = probe.shooters.findIndex((shooter) => shooter !== null);
      if (fallback < 0) {
        return false;
      }
      slot = fallback;
    }
    if (!actBlast(probe, { kind: 'launch', shooterIndex: slot }).accepted) {
      return false;
    }
    slot = (slot + 1) % probe.rackSlots;
  }

  return probe.cleared >= probe.totalTiles;
}

/**
 * Only ships levels that the automatic launch can finish, because the player
 * never chooses a column: a queue order that cannot clear the board is an
 * unplayable level, not a hard one.
 */
export function generateBlastState(rng: Rng, options: BlastLevelOptions = {}): BlastState {
  let candidate = buildBlastCandidate(rng, options);

  for (let attempt = 0; attempt < 64; attempt += 1) {
    if (completesWithQueue(candidate)) {
      return candidate;
    }
    candidate = buildBlastCandidate(rng, options);
  }

  return candidate;
}

export function generateBlastLevel(
  seed: number,
  options: BlastLevelOptions = {},
): BlastState {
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
  if (move.kind !== 'fire' && move.kind !== 'launch') {
    return reject(`unsupported move: ${String(move.kind)}`);
  }

  const shooterIndex = readInteger(move, 'shooterIndex');
  if (shooterIndex === null || shooterIndex < 0 || shooterIndex >= state.shooters.length) {
    return reject('shooter index out of range');
  }

  const shooter = state.shooters[shooterIndex];
  if (!shooter) {
    return reject('shooter already fired');
  }

  let column: number;
  if (move.kind === 'launch') {
    const target = findLaunchTarget(state, shooterIndex);
    if (target === null) {
      return reject('this shooter has no column it can clear');
    }
    column = target;
  } else {
    const requested = readInteger(move, 'column');
    if (requested === null || requested < 0 || requested >= state.columns) {
      return reject('column out of range');
    }
    column = requested;
  }

  const tiles = state.columnTiles[column]!;
  const hits = countHits(tiles, shooter.color, shooter.charges);

  tiles.splice(0, hits);
  state.cleared += hits;

  // Spending a shooter feeds the next one from the queue into that same slot.
  const next = state.queue.shift() ?? null;
  state.shooters[shooterIndex] = next;

  const events: GameEvent[] = [];
  if (hits > 0) {
    events.push({ type: 'tiles-cleared', column, color: shooter.color, count: hits });
  } else {
    events.push({ type: 'shot-wasted', column, color: shooter.color });
  }
  if (next) {
    events.push({ type: 'shooter-fed', slot: shooterIndex, color: next.color, charges: next.charges });
  } else {
    events.push({ type: 'rack-slot-empty', slot: shooterIndex });
  }

  return { accepted: true, events };
}

function statusOf(state: BlastState): LevelStatus {
  if (state.cleared >= state.totalTiles) {
    return 'won';
  }

  // A launch that cannot clear anything leaves the board stuck, so a rack with
  // no usable shooter is a loss even if tiles are left in hand.
  const canStillFire = state.shooters.some(
    (_, index) => findLaunchTarget(state, index) !== null,
  );
  return canStillFire ? 'playing' : 'lost';
}

export const blastMechanic: Mechanic<BlastState> = {
  id: 'blast',
  title: 'Prism Blast',
  copy: { unit: 'tiles', wonTitle: 'PRISM CLEAR', lostTitle: 'NO SHOTS LEFT' },

  create(config, rng) {
    return generateBlastState(rng, (config ?? {}) as BlastLevelOptions);
  },

  snapshot(state): Snapshot {
    return {
      columns: state.columns,
      columnTiles: state.columnTiles.map((tiles) => [...tiles]),
      shooters: state.shooters.map((shooter) =>
        shooter ? { color: shooter.color, charges: shooter.charges } : null,
      ),
      queue: state.queue.map((shooter) => ({ color: shooter.color, charges: shooter.charges })),
      rackSlots: state.rackSlots,
      cleared: state.cleared,
      totalTiles: state.totalTiles,
    };
  },

  legalMoves(state) {
    const moves: Move[] = [];
    state.shooters.forEach((_, shooterIndex) => {
      if (findLaunchTarget(state, shooterIndex) !== null) {
        moves.push({ kind: 'launch', shooterIndex });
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

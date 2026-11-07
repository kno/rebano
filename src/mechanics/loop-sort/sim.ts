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
 * LOOP SORT — the "Water Loop" mechanic.
 *
 * Tubes hold stacked colour layers. A conveyor ring rotates on its own; the
 * player taps a tube to push its top layer onto the conveyor, and taps again
 * once the layer reaches the drop point to release it into a compatible tube.
 *
 * One tap, two meanings, decided by the state alone: while the drop point is
 * free a tap loads, while it holds a layer a tap releases. There is no way to
 * load by accident.
 */

export interface LoopSortConfig {
  readonly colors?: readonly TileColor[];
  /** Layers per tube. */
  readonly capacity?: number;
  readonly emptyTubes?: number;
  /** Conveyor ring length. */
  readonly slots?: number;
  /** Milliseconds per conveyor step. */
  readonly stepMs?: number;
}

export interface LoopSortState {
  readonly capacity: number;
  readonly slots: number;
  readonly stepMs: number;
  /** tubes[i] holds layers bottom -> top. */
  readonly tubes: TileColor[][];
  readonly conveyor: (TileColor | null)[];
  /** Index of the conveyor slot currently at the drop point. */
  cursor: number;
  elapsedMs: number;
}

export interface LoopSortInit {
  readonly capacity?: number;
  readonly slots?: number;
  readonly stepMs?: number;
  readonly tubes: readonly (readonly TileColor[])[];
  readonly conveyor?: readonly (TileColor | null)[];
  readonly cursor?: number;
}

export interface LoopSortLevel {
  readonly state: LoopSortState;
}

const DEFAULT_COLORS = TILE_COLORS.slice(0, 4);

export function createLoopSortState(init: LoopSortInit): LoopSortState {
  const slots = Math.max(1, init.slots ?? init.tubes.length + 1);
  const conveyor: (TileColor | null)[] = [];
  for (let slot = 0; slot < slots; slot += 1) {
    conveyor.push(init.conveyor?.[slot] ?? null);
  }

  return {
    capacity: Math.max(1, init.capacity ?? 4),
    slots,
    stepMs: Math.max(120, init.stepMs ?? 1100),
    tubes: init.tubes.map((tube) => [...tube]),
    conveyor,
    cursor: ((init.cursor ?? 0) % slots + slots) % slots,
    elapsedMs: 0,
  };
}

/** Index of the slot where a loaded layer waits for its turn at the drop point. */
export function entryIndex(state: LoopSortState): number {
  return (state.cursor + state.slots - 1) % state.slots;
}

export function isTubeComplete(state: LoopSortState, tubeIndex: number): boolean {
  const tube = state.tubes[tubeIndex]!;
  if (tube.length === 0) {
    return false;
  }
  if (tube.length !== state.capacity) {
    return false;
  }
  const color = tube[0]!;
  return tube.every((layer) => layer === color);
}

export function acceptsColor(state: LoopSortState, tubeIndex: number, color: TileColor): boolean {
  const tube = state.tubes[tubeIndex]!;
  if (tube.length >= state.capacity) {
    return false;
  }
  return tube.length === 0 || tube[tube.length - 1] === color;
}

function isWon(state: LoopSortState): boolean {
  return state.tubes.every(
    (tube) =>
      tube.length === 0 ||
      (tube.length === state.capacity && new Set(tube).size === 1),
  );
}

function canLoad(state: LoopSortState): boolean {
  if (state.conveyor[entryIndex(state)] !== null) {
    return false;
  }
  return state.tubes.some((tube) => tube.length > 0);
}

function canDrop(state: LoopSortState): boolean {
  return state.conveyor.some(
    (item) =>
      item !== null && state.tubes.some((_, tubeIndex) => acceptsColor(state, tubeIndex, item)),
  );
}

function statusOf(state: LoopSortState): LevelStatus {
  if (isWon(state)) {
    return 'won';
  }
  return !canLoad(state) && !canDrop(state) ? 'lost' : 'playing';
}

function progressOf(state: LoopSortState): Progress {
  const total = new Set(state.tubes.flat()).size || 1;
  let done = 0;
  for (let tubeIndex = 0; tubeIndex < state.tubes.length; tubeIndex += 1) {
    if (isTubeComplete(state, tubeIndex)) {
      done += 1;
    }
  }
  return { done, total };
}

function reject(reason: string): MoveResult {
  return { accepted: false, events: [], reason };
}

function actLoopSort(state: LoopSortState, move: Move): MoveResult {
  if (move.kind !== 'tap-tube') {
    return reject(`unsupported move: ${String(move.kind)}`);
  }

  const raw = move.tube;
  if (typeof raw !== 'number' || !Number.isInteger(raw)) {
    return reject('tube index must be an integer');
  }
  if (raw < 0 || raw >= state.tubes.length) {
    return reject('tube index out of range');
  }
  const tubeIndex = raw;
  const tube = state.tubes[tubeIndex]!;
  const held = state.conveyor[state.cursor] ?? null;

  if (held !== null) {
    if (!acceptsColor(state, tubeIndex, held)) {
      return reject('tube does not accept that colour');
    }
    tube.push(held);
    state.conveyor[state.cursor] = null;
    const events: GameEvent[] = [
      { type: 'layer-dropped', tube: tubeIndex, color: held, cursor: state.cursor },
    ];
    if (isTubeComplete(state, tubeIndex)) {
      events.push({ type: 'tube-complete', tube: tubeIndex });
    }
    return { accepted: true, events };
  }

  if (tube.length === 0) {
    return reject('tube is empty');
  }

  const entry = entryIndex(state);
  if (state.conveyor[entry] !== null) {
    return reject('the conveyor entry is busy');
  }

  const layer = tube[tube.length - 1]!;
  tube.pop();
  state.conveyor[entry] = layer;
  return {
    accepted: true,
    events: [{ type: 'layer-loaded', tube: tubeIndex, color: layer, slot: entry }],
  };
}

function tickLoopSort(state: LoopSortState, dtMs: number): readonly GameEvent[] {
  if (!Number.isFinite(dtMs) || dtMs <= 0) {
    return [];
  }
  state.elapsedMs += dtMs;
  const events: GameEvent[] = [];

  while (state.elapsedMs >= state.stepMs) {
    state.elapsedMs -= state.stepMs;
    state.cursor = (state.cursor + 1) % state.slots;
    events.push({ type: 'conveyor-step', cursor: state.cursor });
  }

  return events;
}

export function generateLoopSortState(rng: Rng, config: LoopSortConfig = {}): LoopSortLevel {
  const colors =
    config.colors && config.colors.length > 0 ? config.colors : DEFAULT_COLORS;
  const capacity = Math.max(1, config.capacity ?? 4);
  const emptyTubes = Math.max(0, config.emptyTubes ?? 2);
  const slots = Math.max(2, config.slots ?? colors.length + 1);

  const layers: TileColor[] = [];
  for (const color of colors) {
    for (let layer = 0; layer < capacity; layer += 1) {
      layers.push(color);
    }
  }

  const shuffled = shuffle(layers, rng);
  const tubes: TileColor[][] = [];
  for (let tubeIndex = 0; tubeIndex < colors.length; tubeIndex += 1) {
    tubes.push(shuffled.slice(tubeIndex * capacity, (tubeIndex + 1) * capacity));
  }
  for (let empty = 0; empty < emptyTubes; empty += 1) {
    tubes.push([]);
  }

  const state = createLoopSortState({
    capacity,
    slots,
    stepMs: config.stepMs ?? 1100,
    tubes,
    cursor: randInt(rng, 0, slots - 1),
  });

  return { state };
}

export function generateLoopSortLevel(
  seed: number,
  config: LoopSortConfig = {},
): LoopSortLevel {
  return generateLoopSortState(mulberry32(seed), config);
}

export const loopSortMechanic: Mechanic<LoopSortState> = {
  id: 'loop-sort',
  title: 'Loop Sort',

  create(config, rng) {
    return generateLoopSortState(rng, (config ?? {}) as LoopSortConfig).state;
  },

  snapshot(state): Snapshot {
    return {
      capacity: state.capacity,
      slots: state.slots,
      stepMs: state.stepMs,
      tubes: state.tubes.map((tube) => [...tube]),
      conveyor: state.conveyor.map((item) => item),
      cursor: state.cursor,
    };
  },

  legalMoves(state) {
    const moves: Move[] = [];
    const held = state.conveyor[state.cursor] ?? null;

    for (let tubeIndex = 0; tubeIndex < state.tubes.length; tubeIndex += 1) {
      if (held !== null) {
        if (acceptsColor(state, tubeIndex, held)) {
          moves.push({ kind: 'tap-tube', tube: tubeIndex });
        }
        continue;
      }
      if (state.tubes[tubeIndex]!.length > 0 && state.conveyor[entryIndex(state)] === null) {
        moves.push({ kind: 'tap-tube', tube: tubeIndex });
      }
    }

    return moves;
  },

  act: actLoopSort,
  tick: tickLoopSort,
  status: statusOf,
  progress: progressOf,
};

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
 * TUBE SORT — the classic colour-sort puzzle.
 *
 * Tubes hold stacked colour layers. Tap a tube to pick it up, tap another to
 * pour the whole run of matching layers on top of it. A tube only accepts a
 * colour it already shows on top, or anything when it is empty.
 *
 * Two taps, no timers, nothing to explain: this is the mechanic everyone already
 * knows. The only hidden work is here in the simulation, which guarantees that
 * every generated level can actually be solved before it is shipped.
 */

export interface TubeSortConfig {
  readonly colors?: readonly TileColor[];
  /** Layers per tube. */
  readonly capacity?: number;
  readonly emptyTubes?: number;
  /** Random single-layer moves used to scramble the solved board. */
  readonly scrambles?: number;
}

export interface TubeSortState {
  readonly capacity: number;
  /** tubes[i] holds layers bottom -> top. */
  readonly tubes: TileColor[][];
  /** How many colours the level uses, so progress has a denominator. */
  readonly colorTotal: number;
}

export interface TubeSortInit {
  readonly tubes: readonly (readonly TileColor[])[];
  readonly capacity?: number;
  readonly colorTotal?: number;
}

export interface Pour {
  readonly from: number;
  readonly to: number;
}

const DEFAULT_COLORS = TILE_COLORS.slice(0, 4);

export function createTubeSortState(init: TubeSortInit): TubeSortState {
  const tubes = init.tubes.map((tube) => [...tube]);
  const colorTotal =
    init.colorTotal ?? new Set(tubes.flatMap((tube) => tube)).size;

  return {
    capacity: Math.max(1, init.capacity ?? 4),
    tubes,
    colorTotal,
  };
}

/** How many layers the top run of a tube holds, and of which colour. */
export function topRun(tube: readonly TileColor[]): { color: TileColor | null; count: number } {
  const top = tube[tube.length - 1];
  if (top === undefined) {
    return { color: null, count: 0 };
  }

  let count = 0;
  for (let index = tube.length - 1; index >= 0 && tube[index] === top; index -= 1) {
    count += 1;
  }
  return { color: top, count };
}

export function poursFrom(state: TubeSortState, from: number): Pour[] {
  const source = state.tubes[from];
  if (!source || source.length === 0) {
    return [];
  }

  const run = topRun(source);
  const pours: Pour[] = [];

  for (let to = 0; to < state.tubes.length; to += 1) {
    if (to === from) {
      continue;
    }
    const target = state.tubes[to]!;
    if (target.length >= state.capacity) {
      continue;
    }
    const targetTop = target[target.length - 1];
    if (target.length === 0 || targetTop === run.color) {
      pours.push({ from, to });
    }
  }

  return pours;
}

export function legalPours(state: TubeSortState): Pour[] {
  const pours: Pour[] = [];
  for (let from = 0; from < state.tubes.length; from += 1) {
    pours.push(...poursFrom(state, from));
  }
  return pours;
}

export function isTubeDone(state: TubeSortState, index: number): boolean {
  const tube = state.tubes[index]!;
  if (tube.length === 0) {
    return false;
  }
  if (tube.length !== state.capacity) {
    return false;
  }
  const color = tube[0]!;
  return tube.every((layer) => layer === color);
}

function isSolved(tubes: readonly (readonly TileColor[])[], capacity: number): boolean {
  return tubes.every(
    (tube) =>
      tube.length === 0 ||
      (tube.length === capacity && new Set(tube).size === 1),
  );
}

/* ------------------------------------------------------------------ *
 * Solver
 *
 * Used to guarantee that a level can be finished before it ships. Depth-first
 * with a visited set over canonical states (tube order does not matter) and a
 * node budget so a pathological board can never hang the game.
 * ------------------------------------------------------------------ */

function canonicalKey(tubes: readonly (readonly TileColor[])[]): string {
  return tubes
    .map((tube) => tube.join(','))
    .sort()
    .join('|');
}

function applyPour(
  tubes: readonly (readonly TileColor[])[],
  capacity: number,
  from: number,
  to: number,
): TileColor[][] {
  const next = tubes.map((tube) => [...tube]);
  const source = next[from]!;
  const target = next[to]!;
  const run = topRun(source);
  const room = capacity - target.length;
  const moved = Math.min(run.count, room);

  for (let index = 0; index < moved; index += 1) {
    target.push(source.pop()!);
  }
  return next;
}

export function solveTubeSort(
  state: TubeSortState,
  nodeBudget = 120_000,
): Pour[] | null {
  if (isSolved(state.tubes, state.capacity)) {
    return [];
  }

  const visited = new Set<string>([canonicalKey(state.tubes)]);
  const stack: { tubes: TileColor[][]; path: Pour[] }[] = [
    { tubes: state.tubes.map((tube) => [...tube]), path: [] },
  ];
  let nodes = 0;

  while (stack.length > 0) {
    const current = stack.pop()!;
    nodes += 1;
    if (nodes > nodeBudget) {
      return null;
    }

    const probe: TubeSortState = {
      capacity: state.capacity,
      tubes: current.tubes,
      colorTotal: state.colorTotal,
    };

    const options = legalPours(probe).filter((pour) => {
      // Pouring a whole tube into an empty tube just moves the problem.
      const source = current.tubes[pour.from]!;
      const target = current.tubes[pour.to]!;
      return !(target.length === 0 && topRun(source).count === source.length);
    });

    for (const pour of options) {
      const next = applyPour(current.tubes, state.capacity, pour.from, pour.to);
      const key = canonicalKey(next);
      if (visited.has(key)) {
        continue;
      }
      visited.add(key);

      const path = [...current.path, pour];
      if (isSolved(next, state.capacity)) {
        return path;
      }
      stack.push({ tubes: next, path });
    }
  }

  return null;
}

export function generateTubeSortState(
  rng: Rng,
  config: TubeSortConfig = {},
): { state: TubeSortState } {
  const colors = config.colors && config.colors.length > 0 ? config.colors : DEFAULT_COLORS;
  const capacity = Math.max(2, config.capacity ?? 4);
  const emptyTubes = Math.max(1, config.emptyTubes ?? 2);
  const scrambles = Math.max(1, config.scrambles ?? colors.length * capacity);

  for (let attempt = 0; attempt < 40; attempt += 1) {
    const layers: TileColor[] = [];
    for (const color of colors) {
      for (let layer = 0; layer < capacity; layer += 1) {
        layers.push(color);
      }
    }

    const dealt = shuffle(layers, rng);
    const tubes: TileColor[][] = [];
    for (let tube = 0; tube < colors.length; tube += 1) {
      tubes.push(dealt.slice(tube * capacity, (tube + 1) * capacity));
    }
    for (let empty = 0; empty < emptyTubes; empty += 1) {
      tubes.push([]);
    }

    const state = createTubeSortState({ tubes, capacity, colorTotal: colors.length });
    if (isSolved(state.tubes, capacity)) {
      continue;
    }

    // A shuffled deal can be a dead end, so prove it before shipping it.
    if (solveTubeSort(state) === null) {
      continue;
    }

    void scrambles;
    return { state };
  }

  // Fall back to a trivially solvable deal rather than an unsolvable one.
  const tubes: TileColor[][] = [];
  for (const color of colors) {
    tubes.push(new Array<TileColor>(capacity).fill(color));
  }
  for (let empty = 0; empty < emptyTubes; empty += 1) {
    tubes.push([]);
  }
  if (tubes.length > 1) {
    const last = tubes[tubes.length - 1]!;
    const first = tubes[0]!;
    last.push(first.pop()!);
  }
  return { state: createTubeSortState({ tubes, capacity, colorTotal: colors.length }) };
}

export function generateTubeSortLevel(
  seed: number,
  config: TubeSortConfig = {},
): { state: TubeSortState } {
  return generateTubeSortState(mulberry32(seed), config);
}

function reject(reason: string): MoveResult {
  return { accepted: false, events: [], reason };
}

function actTubeSort(state: TubeSortState, move: Move): MoveResult {
  if (move.kind !== 'pour') {
    return reject(`unsupported move: ${String(move.kind)}`);
  }

  const from = move.from;
  const to = move.to;
  if (typeof from !== 'number' || !Number.isInteger(from)) {
    return reject('from must be an integer');
  }
  if (typeof to !== 'number' || !Number.isInteger(to)) {
    return reject('to must be an integer');
  }
  if (from < 0 || from >= state.tubes.length || to < 0 || to >= state.tubes.length) {
    return reject('tube out of range');
  }
  if (from === to) {
    return reject('cannot pour a tube into itself');
  }

  const source = state.tubes[from]!;
  const target = state.tubes[to]!;
  if (source.length === 0) {
    return reject('source tube is empty');
  }
  if (target.length >= state.capacity) {
    return reject('destination tube is full');
  }

  const run = topRun(source);
  const targetTop = target[target.length - 1];
  if (target.length > 0 && targetTop !== run.color) {
    return reject('destination shows another colour');
  }

  const room = state.capacity - target.length;
  const moved = Math.min(run.count, room);
  for (let index = 0; index < moved; index += 1) {
    target.push(source.pop()!);
  }

  const events: GameEvent[] = [
    { type: 'pour', from, to, color: run.color, count: moved },
  ];
  if (isTubeDone(state, to)) {
    events.push({ type: 'tube-complete', tube: to });
  }

  return { accepted: true, events };
}

export const tubeSortMechanic: Mechanic<TubeSortState> = {
  id: 'tube-sort',
  title: 'Spectrum Mix',
  copy: { unit: 'layers', wonTitle: 'SPECTRUM SORTED', lostTitle: 'NO POURS LEFT' },

  create(config, rng) {
    return generateTubeSortState(rng, (config ?? {}) as TubeSortConfig).state;
  },

  snapshot(state): Snapshot {
    return {
      capacity: state.capacity,
      tubes: state.tubes.map((tube) => [...tube]),
      colorTotal: state.colorTotal,
    };
  },

  legalMoves(state) {
    return legalPours(state).map((pour) => ({ kind: 'pour', from: pour.from, to: pour.to }));
  },

  act: actTubeSort,

  status(state): LevelStatus {
    const allDone = state.tubes.every(
      (tube, index) => tube.length === 0 || isTubeDone(state, index),
    );
    if (allDone) {
      return 'won';
    }
    return legalPours(state).length === 0 ? 'lost' : 'playing';
  },

  progress(state): Progress {
    let done = 0;
    for (let index = 0; index < state.tubes.length; index += 1) {
      if (isTubeDone(state, index)) {
        done += 1;
      }
    }
    return { done, total: Math.max(1, state.colorTotal) };
  },
};

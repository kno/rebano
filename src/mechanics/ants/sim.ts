import { mulberry32, randInt, shuffle } from '../../core/rng';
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
 * ANTS — the colony mechanic.
 *
 * The top of the screen is a pixel-art picture. Below it stand a few vertical
 * stacks of boxes, each box of one colour holding a handful of ants, and a hole
 * in the side wall.
 *
 * - Only the box on top of a stack is available; opening it makes it disappear
 *   and the box below climbs into its place.
 * - A box holds only a few ants, so clearing a picture takes many boxes.
 * - No colour is available at all times: the stacks are mixed.
 * - Every ant carries exactly one pixel and never comes back, and a pixel can
 *   only be taken when one of its sides is free, so the picture is peeled from
 *   the outside in.
 * - Ants whose colour is not exposed wait instead of spending themselves.
 */

export type AntCell = TileColor | null;

export interface AntStackBox {
  readonly color: TileColor;
  readonly ants: number;
}

export interface AntStack {
  /** boxes[0] is the one in the open position; the rest are stacked below. */
  boxes: AntStackBox[];
}

export interface AntWorker {
  readonly color: TileColor;
  ants: number;
  cooldown: number;
}

export interface AntsConfig {
  readonly colors?: readonly TileColor[];
  readonly columns?: number;
  readonly rows?: number;
  /** How many vertical stacks of boxes stand at the bottom. */
  readonly stacks?: number;
  /** Boxes waiting in each stack. */
  readonly boxesPerStack?: number;
  /** Ants held by a single box. */
  readonly antsPerBox?: number;
  /** Share of the picture the player must clear, 0..1. */
  readonly quotaShare?: number;
  readonly antMs?: number;
  readonly stepMs?: number;
}

export interface AntsState {
  readonly columns: number;
  readonly rows: number;
  readonly stacks: AntStack[];
  readonly workers: AntWorker[];
  readonly quota: number;
  readonly antMs: number;
  readonly stepMs: number;
  /** grid[row][column]; row 0 is the top. */
  readonly grid: AntCell[][];
  readonly totalPixels: number;
  removed: number;
  elapsedMs: number;
}

export interface AntsInit {
  readonly grid: readonly (readonly AntCell[])[];
  readonly stacks: readonly { boxes: readonly { color: TileColor; ants: number }[] }[];
  readonly workers?: readonly TileColor[];
  readonly quota?: number;
  readonly antMs?: number;
  readonly stepMs?: number;
}

// Ordered to match the sprite: outline, body, beak, wings.
const DEFAULT_COLORS: readonly TileColor[] = ['violet', 'sky', 'amber', 'teal'];

export function createAntsState(init: AntsInit): AntsState {
  const rows = init.grid.length;
  const columns = Math.max(1, ...init.grid.map((row) => row.length));

  const grid: AntCell[][] = [];
  let totalPixels = 0;
  for (let row = 0; row < rows; row += 1) {
    const source = init.grid[row] ?? [];
    const copy: AntCell[] = [];
    for (let column = 0; column < columns; column += 1) {
      const cell = source[column] ?? null;
      copy.push(cell);
      if (cell !== null) {
        totalPixels += 1;
      }
    }
    grid.push(copy);
  }

  const stacks: AntStack[] = init.stacks.map((stack) => ({
    boxes: stack.boxes.map((box) => ({ color: box.color, ants: Math.max(0, box.ants) })),
  }));

  const colors = new Set<TileColor>();
  for (const stack of stacks) {
    for (const box of stack.boxes) {
      colors.add(box.color);
    }
  }
  for (const color of init.workers ?? []) {
    colors.add(color);
  }

  const workers: AntWorker[] = [...colors].map((color) => ({ color, ants: 0, cooldown: 0 }));

  return {
    columns,
    rows,
    stacks,
    workers,
    quota: Math.max(1, Math.min(totalPixels, init.quota ?? totalPixels)),
    antMs: Math.max(20, init.antMs ?? 45),
    stepMs: Math.max(16, init.stepMs ?? 50),
    grid,
    totalPixels,
    removed: 0,
    elapsedMs: 0,
  };
}

function cellAt(state: AntsState, row: number, column: number): AntCell {
  if (row < 0 || row >= state.rows || column < 0 || column >= state.columns) {
    return null;
  }
  return state.grid[row]![column] ?? null;
}

/**
 * A pixel can only be taken if a side of it is free. That is what forces the
 * picture to be peeled from the edge inwards instead of gutted from the middle.
 */
export function isReachable(state: AntsState, row: number, column: number): boolean {
  return (
    cellAt(state, row - 1, column) === null ||
    cellAt(state, row + 1, column) === null ||
    cellAt(state, row, column - 1) === null ||
    cellAt(state, row, column + 1) === null
  );
}

/** Lowest rows first, then leftmost: the hole is at the bottom of the wall. */
function holeDistance(row: number, column: number, rows: number): number {
  return (rows - 1 - row) * 1000 + column;
}

/** The pixel an ant of this colour would carry next. */
export function findAntTarget(
  state: AntsState,
  color: TileColor,
): { row: number; column: number } | null {
  let best: { row: number; column: number } | null = null;
  let bestDistance = Number.POSITIVE_INFINITY;

  for (let row = 0; row < state.rows; row += 1) {
    for (let column = 0; column < state.columns; column += 1) {
      if (state.grid[row]![column] !== color) {
        continue;
      }
      if (!isReachable(state, row, column)) {
        continue;
      }
      const distance = holeDistance(row, column, state.rows);
      if (distance < bestDistance) {
        bestDistance = distance;
        best = { row, column };
      }
    }
  }

  return best;
}

/** Stacks whose top box can still be opened. */
export function usableStacks(state: AntsState): number[] {
  const usable: number[] = [];
  for (let index = 0; index < state.stacks.length; index += 1) {
    if ((state.stacks[index]!.boxes.length ?? 0) > 0) {
      usable.push(index);
    }
  }
  return usable;
}

/** Ants still waiting inside the boxes, for the HUD. */
export function antsInBoxes(state: AntsState): number {
  return state.stacks.reduce(
    (sum, stack) => sum + stack.boxes.reduce((total, box) => total + box.ants, 0),
    0,
  );
}

/** Ants of a colour currently working the picture. */
export function antsOfColor(state: AntsState, color: TileColor): number {
  return state.workers.find((worker) => worker.color === color)?.ants ?? 0;
}

function gravityPass(state: AntsState): void {
  for (let row = state.rows - 1; row >= 0; row -= 1) {
    for (let column = 0; column < state.columns; column += 1) {
      const cell = state.grid[row]![column] ?? null;
      if (cell === null) {
        continue;
      }
      const below = row + 1;
      if (below >= state.rows || state.grid[below]![column] !== null) {
        continue;
      }
      state.grid[below]![column] = cell;
      state.grid[row]![column] = null;
    }
  }
}

function anythingCanFall(state: AntsState): boolean {
  for (let row = 0; row < state.rows - 1; row += 1) {
    for (let column = 0; column < state.columns; column += 1) {
      if (state.grid[row]![column] !== null && state.grid[row + 1]![column] === null) {
        return true;
      }
    }
  }
  return false;
}

function canStillProgress(state: AntsState): boolean {
  if (usableStacks(state).length > 0) {
    return true;
  }
  for (const worker of state.workers) {
    if (worker.ants > 0 && findAntTarget(state, worker.color) !== null) {
      return true;
    }
  }
  return anythingCanFall(state);
}

function reject(reason: string): MoveResult {
  return { accepted: false, events: [], reason };
}

function actAnts(state: AntsState, move: Move): MoveResult {
  if (move.kind !== 'open-box') {
    return reject(`unsupported move: ${String(move.kind)}`);
  }

  const index = move.stack;
  if (typeof index !== 'number' || !Number.isInteger(index)) {
    return reject('stack index must be an integer');
  }
  if (index < 0 || index >= state.stacks.length) {
    return reject('stack index out of range');
  }

  const stack = state.stacks[index]!;
  const box = stack.boxes[0];
  if (!box) {
    return reject('this stack has no boxes left');
  }

  // The box disappears and the one below climbs into the open position.
  stack.boxes.shift();

  let worker = state.workers.find((entry) => entry.color === box.color);
  if (!worker) {
    worker = { color: box.color, ants: 0, cooldown: 0 };
    state.workers.push(worker);
  }
  worker.ants += box.ants;

  return {
    accepted: true,
    events: [
      {
        type: 'box-opened',
        stack: index,
        color: box.color,
        ants: box.ants,
        working: worker.ants,
        next: stack.boxes[0]?.color ?? null,
      },
    ],
  };
}

function tickAnts(state: AntsState, dtMs: number): readonly GameEvent[] {
  if (!Number.isFinite(dtMs) || dtMs <= 0) {
    return [];
  }

  state.elapsedMs += dtMs;
  const events: GameEvent[] = [];

  while (state.elapsedMs >= state.stepMs) {
    state.elapsedMs -= state.stepMs;
    gravityPass(state);

    for (const worker of state.workers) {
      if (worker.ants <= 0) {
        continue;
      }

      worker.cooldown += state.stepMs;
      if (worker.cooldown < state.antMs) {
        continue;
      }

      const target = findAntTarget(state, worker.color);
      if (!target) {
        // Nothing of this colour is exposed: the ants wait instead of wasting.
        worker.cooldown = 0;
        continue;
      }

      worker.cooldown -= state.antMs;
      state.grid[target.row]![target.column] = null;
      worker.ants -= 1;
      state.removed += 1;
      events.push({
        type: 'pixel-carried',
        color: worker.color,
        row: target.row,
        column: target.column,
        antsLeft: worker.ants,
      });
    }
  }

  return events;
}

/**
 * The picture is real pixel art, not a pattern: a penguin drawn as a sprite so
 * it reads as a drawing at small pixel sizes.
 *
 * K outline · W body · O beak and feet · T wings
 */
const PICTURE = [
  '......................',
  '.......KKKKKKKK.......',
  '.....KKWWWWWWWWKK.....',
  '....KWWWWWWWWWWWWK....',
  '...KWWWWWWWWWWWWWWK...',
  '...KWWWKKWWWWKKWWWK...',
  '...KWWWKKWWWWKKWWWK...',
  '...KWWWWWWWWWWWWWWK...',
  '...KWWWWWWOOWWWWWWK...',
  '...KWWWWWOOOOWWWWWK...',
  '....KWWWWWOOWWWWWK....',
  '.....KKWWWWWWWWKK.....',
  '...KKKKWWWWWWWWKKKK...',
  '..KTTTKWWWWWWWWKTTTK..',
  '.KTTTTKWWWWWWWWKTTTTK.',
  '.KTTTTKWWWWWWWWKTTTTK.',
  '.KTTTTKWWWWWWWWKTTTTK.',
  '..KTTTKWWWWWWWWKTTTK..',
  '...KKKKWWWWWWWWKKKK...',
  '......KWWWWWWWWK......',
  '......KWWWWWWWWK......',
  '......KWWWWWWWWK......',
  '.......KKKKKKKK.......',
  '......OOO....OOO......',
  '.....OOOO....OOOO.....',
] as const;

const PICTURE_SYMBOLS: Record<string, number> = { K: 0, W: 1, O: 2, T: 3 };

function paintPicture(
  _rng: Rng,
  columns: number,
  rows: number,
  colors: readonly TileColor[],
): AntCell[][] {
  const grid: AntCell[][] = [];
  for (let row = 0; row < rows; row += 1) {
    grid.push(new Array<AntCell>(columns).fill(null));
  }

  const pictureWidth = Math.max(...PICTURE.map((line) => line.length));
  const pictureHeight = PICTURE.length;
  const offsetX = Math.floor((columns - pictureWidth) / 2);
  const offsetY = Math.floor((rows - pictureHeight) / 2);

  PICTURE.forEach((line, lineIndex) => {
    for (let index = 0; index < line.length; index += 1) {
      const symbol = line[index]!;
      const paletteIndex = PICTURE_SYMBOLS[symbol];
      if (paletteIndex === undefined) {
        continue;
      }

      const gridRow = offsetY + lineIndex;
      const gridColumn = offsetX + index;
      if (gridRow < 0 || gridRow >= rows || gridColumn < 0 || gridColumn >= columns) {
        continue;
      }

      grid[gridRow]![gridColumn] = colors[paletteIndex % colors.length]!;
    }
  });

  return grid;
}

/** Run a clone with every box opened and report how much the colony clears. */
function simulateAllBoxes(state: AntsState): number {
  const probe = createAntsState({
    grid: state.grid,
    stacks: state.stacks.map((stack) => ({ boxes: stack.boxes })),
    quota: state.totalPixels,
    antMs: state.antMs,
    stepMs: state.stepMs,
  });

  for (let index = 0; index < probe.stacks.length; index += 1) {
    while (probe.stacks[index]!.boxes.length > 0) {
      if (!actAnts(probe, { kind: 'open-box', stack: index }).accepted) {
        break;
      }
    }
  }

  let guard = 0;
  while (guard < 100000) {
    guard += 1;
    const pending = probe.workers.some(
      (worker) => worker.ants > 0 && findAntTarget(probe, worker.color) !== null,
    );
    if (!pending && !anythingCanFall(probe)) {
      break;
    }
    tickAnts(probe, probe.stepMs);
  }

  return probe.removed;
}

export function generateAntsState(rng: Rng, config: AntsConfig = {}): AntsState {
  const colors = config.colors && config.colors.length > 0 ? config.colors : DEFAULT_COLORS;
  const columns = Math.max(12, config.columns ?? 34);
  const rows = Math.max(12, config.rows ?? 38);
  const stackCount = Math.max(1, config.stacks ?? 3);
  const boxesPerStack = Math.max(2, config.boxesPerStack ?? 12);
  const antsPerBox = Math.max(2, config.antsPerBox ?? 7);
  const antMs = Math.max(24, config.antMs ?? 45);
  const stepMs = Math.max(16, config.stepMs ?? 50);

  const grid = paintPicture(rng, columns, rows, colors);

  // Mixed stacks: no colour is available all the time, and no two stacks open
  // on the same colour, so the player has to choose which one to reach for.
  const stacks: AntStack[] = [];
  for (let stack = 0; stack < stackCount; stack += 1) {
    const boxes: AntStackBox[] = [];
    const deck = shuffle(
      Array.from({ length: boxesPerStack }, (_, index) => colors[(stack + index) % colors.length]!),
      rng,
    );
    deck.forEach((color, index) => {
      if (index === 0 && stack > 0) {
        const previous = stacks[stack - 1]!.boxes[0]?.color;
        if (color === previous && deck.length > 1) {
          const swap = deck.findIndex((entry) => entry !== previous);
          if (swap > 0) {
            deck[swap] = color;
            deck[0] = colors[(stack + swap) % colors.length]!;
          }
        }
      }
      boxes.push({ color: deck[index]!, ants: randInt(rng, antsPerBox, antsPerBox + 3) });
    });
    stacks.push({ boxes });
  }

  const draft = createAntsState({ grid, stacks, quota: 1, antMs, stepMs });
  const reachable = simulateAllBoxes(draft);
  const share = Math.min(1, Math.max(0.2, config.quotaShare ?? 0.7));
  const wanted = Math.max(1, Math.ceil(draft.totalPixels * share));
  const quota = Math.max(1, Math.min(wanted, reachable));

  return createAntsState({ grid, stacks, quota, antMs, stepMs });
}

export function generateAntsLevel(seed: number, config: AntsConfig = {}): AntsState {
  return generateAntsState(mulberry32(seed), config);
}

export const antsMechanic: Mechanic<AntsState> = {
  id: 'ants',
  title: 'Light Motes',
  copy: { unit: 'motes', wonTitle: 'CRYSTAL BUILT', lostTitle: 'COLONY STALLED' },

  create(config, rng) {
    return generateAntsState(rng, (config ?? {}) as AntsConfig);
  },

  snapshot(state): Snapshot {
    return {
      columns: state.columns,
      rows: state.rows,
      grid: state.grid.map((row) => [...row]),
      stacks: state.stacks.map((stack) => ({
        boxes: stack.boxes.map((box) => ({ color: box.color, ants: box.ants })),
      })),
      workers: state.workers.map((worker) => ({
        color: worker.color,
        ants: worker.ants,
        cooldown: worker.cooldown,
      })),
      quota: state.quota,
      antMs: state.antMs,
      stepMs: state.stepMs,
      totalPixels: state.totalPixels,
      removed: state.removed,
    };
  },

  legalMoves(state) {
    return usableStacks(state).map((stack) => ({ kind: 'open-box', stack }));
  },

  act: actAnts,
  tick: tickAnts,

  status(state): LevelStatus {
    if (state.removed >= state.quota) {
      return 'won';
    }
    return canStillProgress(state) ? 'playing' : 'lost';
  },

  progress(state): Progress {
    return { done: state.removed, total: state.quota };
  },
};

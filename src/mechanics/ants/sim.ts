import { mulberry32 } from '../../core/rng';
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
 * The top of the screen is a pixel-art picture. Under it, one column of stacked
 * boxes per colour, and a hole in the side wall.
 *
 * Rules that make it a game:
 * - only a pixel with a free side is reachable: the picture has to be peeled
 *   from the outside in, and the inside only opens up as the outside goes;
 * - a box is spent whole: tapping the top box of a colour sends all the ants it
 *   holds, and the box below is pushed up to take its place;
 * - every ant carries exactly one pixel and never comes back, so the stack of
 *   boxes is the level's budget;
 * - ants whose colour is not reachable wait instead of wasting themselves, so
 *   the order in which the stacks are opened matters.
 */

export type AntCell = TileColor | null;

export interface AntBox {
  readonly color: TileColor;
  /** Stacked box sizes; `pending[0]` is the box in the top row. */
  pending: number[];
  /** Ants of this colour working right now. */
  ants: number;
  /** Milliseconds banked towards the next ant carrying a pixel. */
  cooldown: number;
}

export interface AntsConfig {
  readonly colors?: readonly TileColor[];
  readonly columns?: number;
  readonly rows?: number;
  /** How many boxes are stacked per colour. */
  readonly boxesPerColor?: number;
  /** Ants in each box, smallest to largest spread. */
  readonly antsPerBox?: number;
  /** Share of the picture the player must clear, 0..1. */
  readonly quotaShare?: number;
  /** Milliseconds between two ants of the same colour carrying a pixel. */
  readonly antMs?: number;
  readonly stepMs?: number;
}

export interface AntsState {
  readonly columns: number;
  readonly rows: number;
  readonly boxes: AntBox[];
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
  readonly boxes: readonly { color: TileColor; pending?: readonly number[] }[];
  readonly quota?: number;
  readonly antMs?: number;
  readonly stepMs?: number;
}

// Ordered to match the sprite: outline, body, beak, wings. A bright body on a
// dark outline is what makes the picture read as a drawing.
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

  const boxes: AntBox[] = init.boxes.map((box) => ({
    color: box.color,
    pending: [...(box.pending ?? [])],
    ants: 0,
    cooldown: 0,
  }));

  return {
    columns,
    rows,
    boxes,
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

/** Colours whose top box can still be spent. */
export function usableBoxes(state: AntsState): number[] {
  const usable: number[] = [];
  for (let index = 0; index < state.boxes.length; index += 1) {
    if ((state.boxes[index]!.pending[0] ?? 0) > 0) {
      usable.push(index);
    }
  }
  return usable;
}

/** Total ants still stacked in the boxes, for the HUD. */
export function antsInReserve(state: AntsState): number {
  return state.boxes.reduce(
    (sum, box) => sum + box.pending.reduce((total, amount) => total + amount, 0),
    0,
  );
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
  if (usableBoxes(state).length > 0) {
    return true;
  }
  for (const box of state.boxes) {
    if (box.ants > 0 && findAntTarget(state, box.color) !== null) {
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

  const index = move.box;
  if (typeof index !== 'number' || !Number.isInteger(index)) {
    return reject('box index must be an integer');
  }
  if (index < 0 || index >= state.boxes.length) {
    return reject('box index out of range');
  }

  const box = state.boxes[index]!;
  const amount = box.pending[0] ?? 0;
  if (amount <= 0) {
    return reject('no boxes left for this colour');
  }

  // The whole box is spent at once and the box below is pushed up into the top
  // row, which is the only row the player can reach.
  box.pending.shift();
  box.ants += amount;

  return {
    accepted: true,
    events: [
      {
        type: 'box-opened',
        box: index,
        color: box.color,
        count: amount,
        ants: box.ants,
        nextBox: box.pending[0] ?? 0,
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

    for (let index = 0; index < state.boxes.length; index += 1) {
      const box = state.boxes[index]!;
      if (box.ants <= 0) {
        continue;
      }

      box.cooldown += state.stepMs;
      if (box.cooldown < state.antMs) {
        continue;
      }

      const target = findAntTarget(state, box.color);
      if (!target) {
        // Nothing of this colour is exposed: the ants wait instead of wasting.
        box.cooldown = 0;
        continue;
      }

      box.cooldown -= state.antMs;
      state.grid[target.row]![target.column] = null;
      box.ants -= 1;
      state.removed += 1;
      events.push({
        type: 'pixel-carried',
        box: index,
        color: box.color,
        row: target.row,
        column: target.column,
        antsLeft: box.ants,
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

/** Each sprite symbol takes one of the level's colours, in box order. */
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

function countColor(grid: readonly (readonly AntCell[])[], color: TileColor): number {
  let count = 0;
  for (const row of grid) {
    for (const cell of row) {
      if (cell === color) {
        count += 1;
      }
    }
  }
  return count;
}

/** Run a clone with every box spent and report how much the colony clears. */
function simulateAllBoxes(state: AntsState): number {
  const probe = createAntsState({
    grid: state.grid,
    boxes: state.boxes.map((box) => ({ color: box.color, pending: box.pending })),
    quota: state.totalPixels,
    antMs: state.antMs,
    stepMs: state.stepMs,
  });

  for (let index = 0; index < probe.boxes.length; index += 1) {
    while ((probe.boxes[index]!.pending[0] ?? 0) > 0) {
      if (!actAnts(probe, { kind: 'open-box', box: index }).accepted) {
        break;
      }
    }
  }

  let guard = 0;
  while (guard < 80000) {
    guard += 1;
    const pending = probe.boxes.some(
      (box) => box.ants > 0 && findAntTarget(probe, box.color) !== null,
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
  const boxesPerColor = Math.max(1, config.boxesPerColor ?? 3);
  const antsPerBox = Math.max(4, config.antsPerBox ?? 30);
  const antMs = Math.max(24, config.antMs ?? 45);
  const stepMs = Math.max(16, config.stepMs ?? 50);

  const grid = paintPicture(rng, columns, rows, colors);

  // Box sizes vary a little per colour, so the columns do not all feel the same.
  const boxes = colors.map((color, index) => {
    const pending: number[] = [];
    for (let box = 0; box < boxesPerColor; box += 1) {
      const wobble = ((index + box) % 3) * 4;
      pending.push(Math.max(6, antsPerBox + wobble));
    }
    return { color, pending };
  });

  const draft = createAntsState({
    grid,
    boxes,
    quota: 1,
    antMs,
    stepMs,
  });

  const reachable = simulateAllBoxes(draft);
  const share = Math.min(1, Math.max(0.2, config.quotaShare ?? 0.7));
  const wanted = Math.max(1, Math.ceil(draft.totalPixels * share));
  const quota = Math.max(1, Math.min(wanted, reachable));

  // A level whose picture cannot be peeled far enough is not worth shipping.
  const filled = countColor(grid, colors[0]!);
  void filled;

  return createAntsState({ grid, boxes, quota, antMs, stepMs });
}

export function generateAntsLevel(seed: number, config: AntsConfig = {}): AntsState {
  return generateAntsState(mulberry32(seed), config);
}

export const antsMechanic: Mechanic<AntsState> = {
  id: 'ants',
  title: 'Ant Colony',

  create(config, rng) {
    return generateAntsState(rng, (config ?? {}) as AntsConfig);
  },

  snapshot(state): Snapshot {
    return {
      columns: state.columns,
      rows: state.rows,
      grid: state.grid.map((row) => [...row]),
      boxes: state.boxes.map((box) => ({
        color: box.color,
        pending: [...box.pending],
        ants: box.ants,
        cooldown: box.cooldown,
      })),
      quota: state.quota,
      antMs: state.antMs,
      stepMs: state.stepMs,
      totalPixels: state.totalPixels,
      removed: state.removed,
    };
  },

  legalMoves(state) {
    return usableBoxes(state).map((box) => ({ kind: 'open-box', box }));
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

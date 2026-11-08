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
 * ANTS — the colony mechanic.
 *
 * The top of the screen is a picture made of coloured sand pixels. Remove the
 * ones at the bottom and the ones above fall. Under it sit four boxes of ants,
 * one colour each, and a hole in the side wall.
 *
 * The player opens boxes; ants from an open box walk out, pick up the nearest
 * pixel of their own colour and carry it to the hole. Three rules turn that
 * from a toy into a game:
 *
 * - an ant carries exactly ONE pixel and does not come back, so the boxes are a
 *   finite budget, not a pump;
 * - ants only see the bottom `reach` rows, so gravity is what brings the picture
 *   down into range;
 * - only a few boxes may be opened, so the player must read the picture and
 *   choose which colours are worth spending ants on.
 */

export type AntCell = TileColor | null;

export interface AntBox {
  readonly color: TileColor;
  ants: number;
  open: boolean;
  /** Milliseconds banked towards the next ant leaving the box. */
  cooldown: number;
}

export interface AntsConfig {
  readonly colors?: readonly TileColor[];
  readonly columns?: number;
  readonly rows?: number;
  /** Ants per box: the number of pixels that box can carry away. */
  readonly antsPerBox?: number;
  /** How many boxes the player is allowed to open. */
  readonly maxOpenBoxes?: number;
  /** Rows above the floor the ants can reach. */
  readonly reach?: number;
  /** Share of the picture the player must clear, 0..1. */
  readonly quotaShare?: number;
  /** Milliseconds between two ants leaving the same box. */
  readonly antMs?: number;
  readonly stepMs?: number;
}

export interface AntsState {
  readonly columns: number;
  readonly rows: number;
  readonly boxes: AntBox[];
  readonly maxOpenBoxes: number;
  readonly reach: number;
  readonly quota: number;
  readonly antMs: number;
  readonly stepMs: number;
  /** grid[row][column]; row 0 is the top. */
  readonly grid: AntCell[][];
  readonly totalPixels: number;
  removed: number;
  openedBoxes: number;
  elapsedMs: number;
}

export interface AntsInit {
  readonly grid: readonly (readonly AntCell[])[];
  readonly boxes: readonly { color: TileColor; ants: number; open?: boolean }[];
  readonly maxOpenBoxes?: number;
  readonly reach?: number;
  readonly quota?: number;
  readonly antMs?: number;
  readonly stepMs?: number;
}

const DEFAULT_COLORS = TILE_COLORS.slice(0, 4);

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
    ants: Math.max(0, box.ants),
    open: box.open ?? false,
    cooldown: 0,
  }));

  return {
    columns,
    rows,
    boxes,
    maxOpenBoxes: Math.max(1, init.maxOpenBoxes ?? 2),
    reach: Math.max(1, Math.min(rows, init.reach ?? 5)),
    quota: Math.max(1, Math.min(totalPixels, init.quota ?? totalPixels)),
    antMs: Math.max(20, init.antMs ?? 110),
    stepMs: Math.max(16, init.stepMs ?? 60),
    grid,
    totalPixels,
    removed: 0,
    openedBoxes: boxes.filter((box) => box.open).length,
    elapsedMs: 0,
  };
}

/** Where a pixel sits relative to the hole: lowest row first, then leftmost. */
function holeDistance(row: number, column: number, rows: number): number {
  return (rows - 1 - row) * 1000 + column;
}

/**
 * The pixel an ant of this colour would carry next: closest to the hole among
 * the rows it can actually reach.
 */
export function findAntTarget(
  state: AntsState,
  color: TileColor,
): { row: number; column: number } | null {
  let best: { row: number; column: number } | null = null;
  let bestDistance = Number.POSITIVE_INFINITY;
  const from = Math.max(0, state.rows - state.reach);

  for (let row = from; row < state.rows; row += 1) {
    for (let column = 0; column < state.columns; column += 1) {
      if (state.grid[row]![column] !== color) {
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

export function openableBoxes(state: AntsState): number[] {
  const open: number[] = [];
  for (let index = 0; index < state.boxes.length; index += 1) {
    const box = state.boxes[index]!;
    if (!box.open && box.ants > 0 && state.openedBoxes < state.maxOpenBoxes) {
      open.push(index);
    }
  }
  return open;
}

function gravityPass(state: AntsState): GameEvent[] {
  const events: GameEvent[] = [];

  for (let row = state.rows - 1; row >= 0; row -= 1) {
    for (let column = 0; column < state.columns; column += 1) {
      const cell = state.grid[row]![column] ?? null;
      if (cell === null) {
        continue;
      }
      const below = row + 1;
      if (below >= state.rows) {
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
  if (openableBoxes(state).length > 0) {
    return true;
  }
  for (const box of state.boxes) {
    if (box.open && box.ants > 0 && findAntTarget(state, box.color) !== null) {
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
  if (box.open) {
    return reject('box already open');
  }
  if (box.ants <= 0) {
    return reject('this box has no ants left');
  }
  if (state.openedBoxes >= state.maxOpenBoxes) {
    return reject('no boxes left to open');
  }

  box.open = true;
  box.cooldown = 0;
  state.openedBoxes += 1;

  return { accepted: true, events: [{ type: 'box-opened', box: index, color: box.color }] };
}

function tickAnts(state: AntsState, dtMs: number): readonly GameEvent[] {
  if (!Number.isFinite(dtMs) || dtMs <= 0) {
    return [];
  }

  state.elapsedMs += dtMs;
  const events: GameEvent[] = [];

  while (state.elapsedMs >= state.stepMs) {
    state.elapsedMs -= state.stepMs;
    events.push(...gravityPass(state));

    for (let index = 0; index < state.boxes.length; index += 1) {
      const box = state.boxes[index]!;
      if (!box.open || box.ants <= 0) {
        continue;
      }

      box.cooldown += state.stepMs;
      while (box.cooldown >= state.antMs && box.ants > 0) {
        box.cooldown -= state.antMs;
        const target = findAntTarget(state, box.color);
        if (!target) {
          box.cooldown = 0;
          break;
        }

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
  }

  return events;
}

/** A ring of pixels, so the picture reads as an image rather than a block. */
function paintPicture(
  rng: Rng,
  columns: number,
  rows: number,
  colors: readonly TileColor[],
): AntCell[][] {
  const grid: AntCell[][] = [];
  for (let row = 0; row < rows; row += 1) {
    grid.push(new Array<AntCell>(columns).fill(null));
  }

  const centreX = (columns - 1) / 2;
  const centreY = (rows - 1) / 2;
  const radiusX = columns / 2 - 0.5;
  const radiusY = rows / 2 - 0.5;

  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      const dx = (column - centreX) / radiusX;
      const dy = (row - centreY) / radiusY;
      const distance = Math.sqrt(dx * dx + dy * dy);
      if (distance > 1) {
        continue;
      }

      // Bands of colour, so the picture has structure the player can read.
      const band = Math.min(colors.length - 1, Math.floor(((dy + 1) / 2) * colors.length));
      const jitter = rng() < 0.08 ? randInt(rng, 0, colors.length - 1) : band;
      grid[row]![column] = colors[jitter]!;
    }
  }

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

/** Run a clone with the given boxes opened and see how much it can clear. */
function simulateOpened(state: AntsState, boxes: readonly number[]): number {
  const probe = createAntsState({
    grid: state.grid,
    boxes: state.boxes.map((box) => ({ color: box.color, ants: box.ants })),
    maxOpenBoxes: state.maxOpenBoxes,
    reach: state.reach,
    quota: state.totalPixels,
    antMs: state.antMs,
    stepMs: state.stepMs,
  });

  for (const index of boxes) {
    actAnts(probe, { kind: 'open-box', box: index });
  }

  // Stop only when no ant still has work: ants bank their cooldown, so a step
  // with nothing removed is normal and must not end the run early.
  let guard = 0;
  while (guard < 20000) {
    guard += 1;
    const pending = probe.boxes.some(
      (box) => box.open && box.ants > 0 && findAntTarget(probe, box.color) !== null,
    );
    if (!pending && !anythingCanFall(probe)) {
      break;
    }
    tickAnts(probe, probe.stepMs);
  }

  return probe.removed;
}

function bestReachable(state: AntsState): { quota: number; plan: number[] } {
  let best = { quota: 0, plan: [] as number[] };
  const boxes = state.boxes.map((_, index) => index);

  const consider = (plan: number[]): void => {
    const cleared = simulateOpened(state, plan);
    if (cleared > best.quota) {
      best = { quota: cleared, plan };
    }
  };

  // Every single box and every pair: four boxes make this ten runs at most.
  for (const first of boxes) {
    consider([first]);
    for (const second of boxes) {
      if (second > first) {
        consider([first, second]);
      }
    }
  }

  return best;
}

export function generateAntsState(rng: Rng, config: AntsConfig = {}): AntsState {
  const colors = config.colors && config.colors.length > 0 ? config.colors : DEFAULT_COLORS;
  const columns = Math.max(8, config.columns ?? 15);
  const rows = Math.max(8, config.rows ?? 18);
  const reach = Math.max(2, config.reach ?? 5);
  const maxOpenBoxes = Math.max(1, Math.min(colors.length, config.maxOpenBoxes ?? 2));
  const antMs = Math.max(40, config.antMs ?? 110);
  const stepMs = Math.max(16, config.stepMs ?? 60);

  const grid = paintPicture(rng, columns, rows, colors);
  const antsPerBox = Math.max(4, config.antsPerBox ?? 72);

  // Ants are worth spending where the colour is plentiful, so the budget per
  // box never exceeds what its colour could ever need.
  const boxes = colors.map((color) => ({
    color,
    ants: Math.min(antsPerBox, Math.max(4, countColor(grid, color))),
  }));

  const draft = createAntsState({
    grid,
    boxes,
    maxOpenBoxes,
    reach,
    quota: 1,
    antMs,
    stepMs,
  });

  const reachable = bestReachable(draft);
  const share = Math.min(1, Math.max(0.2, config.quotaShare ?? 0.72));
  const wanted = Math.max(1, Math.ceil(draft.totalPixels * share));

  // Never ask for more than the best readable plan can actually deliver.
  const quota = Math.max(1, Math.min(wanted, reachable.quota));

  return createAntsState({ grid, boxes, maxOpenBoxes, reach, quota, antMs, stepMs });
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
        ants: box.ants,
        open: box.open,
        cooldown: box.cooldown,
      })),
      maxOpenBoxes: state.maxOpenBoxes,
      reach: state.reach,
      quota: state.quota,
      antMs: state.antMs,
      stepMs: state.stepMs,
      totalPixels: state.totalPixels,
      removed: state.removed,
      openedBoxes: state.openedBoxes,
    };
  },

  legalMoves(state) {
    return openableBoxes(state).map((box) => ({ kind: 'open-box', box }));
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

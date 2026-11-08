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
 * The top of the screen is a picture made of small coloured sand pixels. Remove
 * the ones at the bottom and the ones above fall. Under it there is one nest
 * holding the whole colony, four colour queues and a hole in the side wall.
 *
 * The player never controls individual ants: they decide how to spend the nest.
 * Each tap sends a squad to one colour, and those ants only ever carry that
 * colour, one pixel each, and never come back. So the game is a split of a
 * finite colony across four colours, read off a picture that keeps falling:
 *
 * - ants only reach the bottom rows, so what is reachable changes as the picture
 *   drops;
 * - every ant carries exactly one pixel, so the colony is a budget;
 * - spending ants on a colour that is already out of reach wastes them.
 */

export type AntCell = TileColor | null;

export interface AntBox {
  readonly color: TileColor;
  /** Ants currently working this colour. */
  ants: number;
  /** Milliseconds banked towards the next ant carrying a pixel. */
  cooldown: number;
}

export interface AntsConfig {
  readonly colors?: readonly TileColor[];
  readonly columns?: number;
  readonly rows?: number;
  /** Ants the nest holds in total. */
  readonly colony?: number;
  /** Ants sent to a colour by one tap. */
  readonly squadSize?: number;
  /** Rows above the floor the ants can reach. */
  readonly reach?: number;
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
  readonly squadSize: number;
  readonly reach: number;
  readonly quota: number;
  readonly antMs: number;
  readonly stepMs: number;
  /** grid[row][column]; row 0 is the top. */
  readonly grid: AntCell[][];
  readonly totalPixels: number;
  /** Ants still waiting in the nest. */
  reserve: number;
  removed: number;
  elapsedMs: number;
}

export interface AntsInit {
  readonly grid: readonly (readonly AntCell[])[];
  readonly boxes: readonly { color: TileColor; ants?: number }[];
  readonly reserve?: number;
  readonly squadSize?: number;
  readonly reach?: number;
  readonly quota?: number;
  readonly antMs?: number;
  readonly stepMs?: number;
}

// Ordered to match the sprite: outline, body, beak, wings. A brighter body on a
  // dark outline is what makes the penguin read as one.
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
    ants: Math.max(0, box.ants ?? 0),
    cooldown: 0,
  }));

  return {
    columns,
    rows,
    boxes,
    squadSize: Math.max(1, init.squadSize ?? 12),
    reach: Math.max(2, Math.min(rows, init.reach ?? 6)),
    quota: Math.max(1, Math.min(totalPixels, init.quota ?? totalPixels)),
    antMs: Math.max(20, init.antMs ?? 90),
    stepMs: Math.max(16, init.stepMs ?? 50),
    grid,
    totalPixels,
    reserve: Math.max(0, init.reserve ?? 0),
    removed: 0,
    elapsedMs: 0,
  };
}

/** Lowest rows first, then leftmost: the hole is at the bottom left wall. */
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

/** Colours the player can still send ants to. */
export function sendableBoxes(state: AntsState): number[] {
  if (state.reserve <= 0) {
    return [];
  }
  const sendable: number[] = [];
  for (let index = 0; index < state.boxes.length; index += 1) {
    sendable.push(index);
  }
  return sendable;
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
  if (state.reserve > 0) {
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
  if (move.kind !== 'send-squad') {
    return reject(`unsupported move: ${String(move.kind)}`);
  }

  const index = move.box;
  if (typeof index !== 'number' || !Number.isInteger(index)) {
    return reject('box index must be an integer');
  }
  if (index < 0 || index >= state.boxes.length) {
    return reject('box index out of range');
  }
  if (state.reserve <= 0) {
    return reject('the nest is empty');
  }

  const box = state.boxes[index]!;
  const sending = Math.min(state.squadSize, state.reserve);
  box.ants += sending;
  state.reserve -= sending;

  return {
    accepted: true,
    events: [{ type: 'squad-sent', box: index, color: box.color, count: sending }],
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
        // Nothing of this colour in reach: the ants wait rather than waste.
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
 * A heart, drawn from its implicit equation. Reads as a picture even at small
 * pixel sizes, and gives the four colours four horizontal bands to play with.
 */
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

function cloneForProbe(state: AntsState, colony: number): AntsState {
  return createAntsState({
    grid: state.grid,
    boxes: state.boxes.map((box) => ({ color: box.color })),
    reserve: colony,
    squadSize: state.squadSize,
    reach: state.reach,
    quota: state.totalPixels,
    antMs: state.antMs,
    stepMs: state.stepMs,
  });
}

/** Run a clone with the colony split as given and report how much it clears. */
function simulateSplit(
  state: AntsState,
  colony: number,
  split: readonly number[],
): number {
  const probe = cloneForProbe(state, colony);

  for (let index = 0; index < split.length; index += 1) {
    const wanted = split[index] ?? 0;
    let guard = 0;
    while (wanted > 0 && probe.reserve > 0 && guard < 400) {
      guard += 1;
      const before = probe.boxes[index]!.ants;
      actAnts(probe, { kind: 'send-squad', box: index });
      if (probe.boxes[index]!.ants === before) {
        break;
      }
      if (probe.boxes[index]!.ants >= wanted) {
        break;
      }
    }
  }

  let guard = 0;
  while (guard < 60000) {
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

/** The best result a sensible split of the colony can reach. */
function bestReachable(state: AntsState, colony: number): number {
  const counts = state.boxes.map((box) => countColor(state.grid, box.color));
  const total = counts.reduce((sum, count) => sum + count, 0) || 1;

  const proportional = counts.map((count) => Math.round((count / total) * colony));
  const byAbundance = counts.map(() => 0);
  const richest = counts.indexOf(Math.max(...counts));
  byAbundance[richest] = colony;

  const spread = counts.map((count) => Math.round((count / total) * colony));

  return Math.max(
    simulateSplit(state, colony, proportional),
    simulateSplit(state, colony, byAbundance),
    simulateSplit(state, colony, spread),
  );
}

export function generateAntsState(rng: Rng, config: AntsConfig = {}): AntsState {
  const colors = config.colors && config.colors.length > 0 ? config.colors : DEFAULT_COLORS;
  const columns = Math.max(12, config.columns ?? 34);
  const rows = Math.max(12, config.rows ?? 38);
  const reach = Math.max(2, config.reach ?? 6);
  // Fast enough that the colony reads as a stream of ants, not a drip.
  const antMs = Math.max(24, config.antMs ?? 45);
  const stepMs = Math.max(16, config.stepMs ?? 50);
  const squadSize = Math.max(1, config.squadSize ?? 10);

  const grid = paintPicture(rng, columns, rows, colors);
  const boxes = colors.map((color) => ({ color }));

  const draft = createAntsState({
    grid,
    boxes,
    reserve: 0,
    squadSize,
    reach,
    quota: 1,
    antMs,
    stepMs,
  });

  // The colony has to be able to pay for the picture: the more pixels, the more
  // ants it needs.
  const colony = Math.max(24, config.colony ?? Math.round(draft.totalPixels * 0.55));
  const reachable = bestReachable(draft, colony);
  const share = Math.min(1, Math.max(0.2, config.quotaShare ?? 0.7));
  const wanted = Math.max(1, Math.ceil(draft.totalPixels * share));

  const quota = Math.max(1, Math.min(wanted, reachable));

  return createAntsState({
    grid,
    boxes,
    reserve: colony,
    squadSize,
    reach,
    quota,
    antMs,
    stepMs,
  });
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
        cooldown: box.cooldown,
      })),
      squadSize: state.squadSize,
      reach: state.reach,
      quota: state.quota,
      antMs: state.antMs,
      stepMs: state.stepMs,
      totalPixels: state.totalPixels,
      reserve: state.reserve,
      removed: state.removed,
    };
  },

  legalMoves(state) {
    return sendableBoxes(state).map((box) => ({ kind: 'send-squad', box }));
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

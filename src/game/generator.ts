import { mulberry32, pick, randInt, shuffle } from '../core/rng';
import type { Rng } from '../core/types';
import { allTargetsLit, createBeamState } from '../mechanics/beam/sim';
import type { BeamConfig, BeamDir } from '../mechanics/beam/sim';
import { allTargetsSatisfied, createSpectrumState } from '../mechanics/spectrum/sim';
import type { SpectrumColor, SpectrumConfig } from '../mechanics/spectrum/sim';
import { cascadeMechanic } from '../mechanics/cascade/sim';
import type { CascadeConfig } from '../mechanics/cascade/sim';
import { slideMechanic } from '../mechanics/slide/sim';
import type { SlideConfig, SlideDir, SlideState } from '../mechanics/slide/sim';
import type { LevelSpec } from './levels';

/**
 * The seeded level generator (T1 of odd/tasks/content-and-visuals-v2.md, S1).
 *
 * `generateLevels(count, seed)` produces a deterministic pack with a
 * difficulty ramp: identical (count, seed) always rebuilds the identical
 * pack, the same mechanic never appears twice in a row, and every level is
 * proven solvable with its own mechanic's verification code path before it
 * is accepted. Unsolved or unverifiable candidates are redrawn from the same
 * seeded stream, up to a hard attempt cap per level.
 *
 * The difficulty metric is per mechanic (beam/spectrum: pieces + targets,
 * slide: pieces, cascade: width * height * tiers) and is non-decreasing
 * within each mechanic's own sequence across the pack — the mechanics count
 * different things, so a single interleaved scale would be meaningless.
 */

/** Hard cap on generation attempts per level; exceeding it is a bug, not luck. */
const MAX_ATTEMPTS_PER_LEVEL = 200;
/** Safety valve for the slide BFS so a pathological board can never hang. */
const MAX_BFS_STATES = 200_000;
/** Cap on the scripted cascade playthrough; a decision must arrive well before. */
const MAX_CASCADE_DROPS = 400;

const SPECTRUM_COLORS: readonly SpectrumColor[] = ['red', 'green', 'blue'];
const SLIDE_DIRS: readonly SlideDir[] = ['left', 'right', 'up', 'down'];

/** Beam and spectrum share the same direction vocabulary. */
type Dir = BeamDir;

const DELTA: Record<Dir, readonly [number, number]> = {
  up: [-1, 0],
  down: [1, 0],
  left: [0, -1],
  right: [0, 1],
};

/** Mirror orient 0, '/': the direction it sends each incoming beam. */
const MIRROR_SLASH: Record<Dir, Dir> = {
  right: 'up',
  up: 'right',
  left: 'down',
  down: 'left',
};

interface Cell {
  readonly row: number;
  readonly column: number;
}

function cellKey(row: number, column: number): string {
  return `${row},${column}`;
}

function allCells(width: number, height: number): Cell[] {
  const cells: Cell[] = [];
  for (let row = 0; row < height; row += 1) {
    for (let column = 0; column < width; column += 1) {
      cells.push({ row, column });
    }
  }
  return cells;
}

/** A candidate options object, discriminated by mechanic so it folds into a LevelSpec. */
type Candidate =
  | { readonly mechanic: 'beam'; readonly options: BeamConfig }
  | { readonly mechanic: 'spectrum'; readonly options: SpectrumConfig }
  | { readonly mechanic: 'cascade'; readonly options: CascadeConfig }
  | { readonly mechanic: 'slide'; readonly options: SlideConfig };

/**
 * Generate `count` verified levels from `seed`. Deterministic: the same
 * (count, seed) always yields the same pack. Throws if any level exceeds the
 * attempt cap, which would mean the generator's geometry is broken for that
 * seed rather than merely unlucky.
 */
export function generateLevels(count: number, seed: number): readonly LevelSpec[] {
  const rng = mulberry32(seed);
  // A permutation of all four mechanics, cycled: neighbours are always
  // distinct, including the wrap from the last entry to the first.
  const order = shuffle<LevelSpec['mechanic']>(['beam', 'spectrum', 'cascade', 'slide'], rng);

  const levels: LevelSpec[] = [];
  const lastMetric = new Map<LevelSpec['mechanic'], number>();

  for (let index = 0; index < count; index += 1) {
    const mechanic = order[index % order.length]!;
    const levelSeed = randInt(rng, 1, 0x7fffffff);
    const spec = generateVerified(mechanic, rng, index, levelSeed, lastMetric.get(mechanic) ?? 0);
    levels.push(spec);
    lastMetric.set(mechanic, difficultyOf(spec));
  }

  return levels;
}

/**
 * The difficulty metric, per mechanic. Beam and spectrum count pieces plus
 * targets, slide counts prisms, cascade counts board volume times wavelengths.
 * Comparable only within one mechanic's own sequence.
 */
export function difficultyOf(spec: LevelSpec): number {
  switch (spec.mechanic) {
    case 'beam':
    case 'spectrum':
      return spec.options.pieces.length + spec.options.targets.length;
    case 'slide':
      return spec.options.pieces.length;
    case 'cascade':
      return spec.options.width * spec.options.height * spec.options.tiers;
  }
}

/**
 * The solvability check each mechanic's generated levels must pass, exported
 * so the test suite verifies the very same code path the generator used.
 */
export function isLevelSolvable(spec: LevelSpec): boolean {
  switch (spec.mechanic) {
    case 'beam':
      return beamSolvable(spec.options);
    case 'spectrum':
      return spectrumSolvable(spec.options);
    case 'slide':
      return slideSolvable(spec.options);
    case 'cascade':
      return cascadePlayable(spec.options, spec.seed);
  }
}

function generateVerified(
  mechanic: LevelSpec['mechanic'],
  rng: Rng,
  index: number,
  levelSeed: number,
  minMetric: number,
): LevelSpec {
  for (let attempt = 0; attempt < MAX_ATTEMPTS_PER_LEVEL; attempt += 1) {
    const candidate = buildCandidate(mechanic, rng, index, minMetric);
    if (candidate === null) {
      continue;
    }
    const spec: LevelSpec = { ...candidate, seed: levelSeed };
    if (difficultyOf(spec) < minMetric) {
      continue; // the ramp is non-decreasing; redraw until it holds
    }
    if (!isLevelSolvable(spec)) {
      continue;
    }
    return spec;
  }
  throw new Error(
    `level generator: no valid ${mechanic} level in ${MAX_ATTEMPTS_PER_LEVEL} attempts`,
  );
}

function buildCandidate(
  mechanic: LevelSpec['mechanic'],
  rng: Rng,
  index: number,
  minMetric: number,
): Candidate | null {
  switch (mechanic) {
    case 'beam': {
      const options = buildBeamLike(rng, index, false);
      return options === null ? null : { mechanic: 'beam', options };
    }
    case 'spectrum': {
      const options = buildBeamLike(rng, index, true);
      return options === null ? null : { mechanic: 'spectrum', options };
    }
    case 'cascade':
      return { mechanic: 'cascade', options: buildCascade(rng, index) };
    case 'slide': {
      const options = buildSlide(rng, index, minMetric);
      return options === null ? null : { mechanic: 'slide', options };
    }
  }
}

/* ------------------------------------------------------------------ */
/* Beam / spectrum construction                                        */
/* ------------------------------------------------------------------ */

/**
 * A route is built forward from the board edge: an emitter fires inward, and
 * each leg ends at a mirror (which bends it) or, on the last leg, at the
 * target. Every cell the solution beam travels is reserved, so routes,
 * decoys and other routes never share a beam path. The mirrors are recorded
 * with their SOLUTION orientation; the level starts with them flipped.
 */
interface BuiltRoute {
  readonly emitter: { readonly row: number; readonly column: number; readonly dir: Dir; readonly color: SpectrumColor };
  readonly target: { readonly row: number; readonly column: number; readonly wants: readonly SpectrumColor[] };
  readonly mirrors: readonly { readonly row: number; readonly column: number; readonly orient: 0 | 1 }[];
}

function freeRun(
  width: number,
  height: number,
  fromRow: number,
  fromColumn: number,
  dir: Dir,
  occupied: Set<string>,
): Cell[] {
  const [dr, dc] = DELTA[dir];
  const cells: Cell[] = [];
  let row = fromRow + dr;
  let column = fromColumn + dc;
  while (row >= 0 && row < height && column >= 0 && column < width && !occupied.has(cellKey(row, column))) {
    cells.push({ row, column });
    row += dr;
    column += dc;
  }
  return cells;
}

function buildRoute(
  rng: Rng,
  width: number,
  height: number,
  occupied: Set<string>,
  mirrorCount: number,
): BuiltRoute | null {
  const side = randInt(rng, 0, 3);
  let row: number;
  let column: number;
  let dir: Dir;
  if (side === 0) {
    row = 0;
    column = randInt(rng, 0, width - 1);
    dir = 'down';
  } else if (side === 1) {
    row = height - 1;
    column = randInt(rng, 0, width - 1);
    dir = 'up';
  } else if (side === 2) {
    row = randInt(rng, 0, height - 1);
    column = 0;
    dir = 'right';
  } else {
    row = randInt(rng, 0, height - 1);
    column = width - 1;
    dir = 'left';
  }
  if (occupied.has(cellKey(row, column))) {
    return null;
  }
  const color = pick(SPECTRUM_COLORS, rng);

  const mirrors: BuiltRoute['mirrors'][number][] = [];
  let posRow = row;
  let posColumn = column;
  let curDir = dir;
  let targetRow = -1;
  let targetColumn = -1;

  for (let leg = 0; leg <= mirrorCount; leg += 1) {
    const run = freeRun(width, height, posRow, posColumn, curDir, occupied);
    if (run.length === 0) {
      return null;
    }
    const stopIndex = randInt(rng, 0, run.length - 1);
    const stop = run[stopIndex]!;
    // Reserve every cell the solution beam will travel on this leg.
    for (let i = 0; i <= stopIndex; i += 1) {
      occupied.add(cellKey(run[i]!.row, run[i]!.column));
    }
    if (leg === mirrorCount) {
      targetRow = stop.row;
      targetColumn = stop.column;
      break;
    }
    const perpendicular: readonly Dir[] =
      curDir === 'up' || curDir === 'down' ? ['left', 'right'] : ['up', 'down'];
    const out = pick(perpendicular, rng);
    // Exactly one of the two mirror orientations maps `curDir` to `out`.
    mirrors.push({ row: stop.row, column: stop.column, orient: MIRROR_SLASH[curDir] === out ? 0 : 1 });
    posRow = stop.row;
    posColumn = stop.column;
    curDir = out;
  }

  if (targetRow === -1 || targetColumn === -1) {
    return null;
  }
  occupied.add(cellKey(row, column));
  return {
    emitter: { row, column, dir, color },
    target: { row: targetRow, column: targetColumn, wants: [color] },
    mirrors,
  };
}

function buildBeamLike(
  rng: Rng,
  index: number,
  spectrum: false,
): BeamConfig | null;
function buildBeamLike(
  rng: Rng,
  index: number,
  spectrum: true,
): SpectrumConfig | null;
function buildBeamLike(
  rng: Rng,
  index: number,
  spectrum: boolean,
): BeamConfig | SpectrumConfig | null {
  // Grid grows with the pack position, starting at the curated pack's 5x5.
  const size = Math.min(8, 5 + Math.floor(index / 6));
  const routeCount = index < 6 ? 1 : 2;
  const mirrorsPerRoute = index < 12 ? 1 : 2;
  const maxPieces = Math.min(6, 2 + Math.floor(index / 3));

  const occupied = new Set<string>();
  const emitters: { row: number; column: number; dir: Dir; color: SpectrumColor }[] = [];
  const targets: { row: number; column: number; wants: readonly SpectrumColor[] }[] = [];
  const routePieces: { row: number; column: number; kind: 'mirror'; orient: 0 | 1 }[] = [];

  for (let route = 0; route < routeCount; route += 1) {
    const built = buildRoute(rng, size, size, occupied, mirrorsPerRoute);
    if (built === null) {
      return null;
    }
    emitters.push(built.emitter);
    targets.push(built.target);
    for (const mirror of built.mirrors) {
      // Start every route mirror AWAY from its solution orientation, so the
      // board never begins solved; the brute-force check confirms it.
      routePieces.push({
        row: mirror.row,
        column: mirror.column,
        kind: 'mirror',
        orient: mirror.orient === 0 ? 1 : 0,
      });
    }
  }

  // Decoy pieces fill the remaining budget on cells no beam ever travels.
  const decoyBudget = Math.max(0, maxPieces - routePieces.length);
  const freeCells = allCells(size, size).filter((cell) => !occupied.has(cellKey(cell.row, cell.column)));
  const decoys = shuffle(freeCells, rng).slice(0, decoyBudget).map((cell) => ({
    row: cell.row,
    column: cell.column,
    kind: rng() < 0.75 ? ('mirror' as const) : ('split' as const),
    orient: randInt(rng, 0, 1) as 0 | 1,
  }));

  const pieces = [...routePieces, ...decoys];

  if (spectrum) {
    return {
      width: size,
      height: size,
      emitters: emitters.map((emitter) => ({
        row: emitter.row,
        column: emitter.column,
        dir: emitter.dir,
        color: emitter.color,
      })),
      targets: targets.map((target) => ({
        row: target.row,
        column: target.column,
        wants: target.wants,
      })),
      pieces,
    };
  }
  return {
    width: size,
    height: size,
    emitters: emitters.map((emitter) => ({
      row: emitter.row,
      column: emitter.column,
      dir: emitter.dir,
    })),
    targets: targets.map((target) => ({ row: target.row, column: target.column })),
    pieces,
  };
}

/** Every orientation combination for `count` mirrors, as 0|1 tuples. */
function orientationCombinations(count: number): (0 | 1)[][] {
  const combos: (0 | 1)[][] = [];
  for (let mask = 0; mask < 1 << count; mask += 1) {
    combos.push(
      Array.from({ length: count }, (_, index) => ((mask >> index) & 1) as 0 | 1),
    );
  }
  return combos;
}

function beamSolvable(config: BeamConfig): boolean {
  const state = createBeamState(config);
  if (allTargetsLit(state)) {
    return false; // a win on tap 0 is not a level
  }
  return orientationCombinations(state.pieces.length).some((orientations) => {
    state.pieces.forEach((piece, index) => {
      piece.orient = orientations[index]!;
    });
    return allTargetsLit(state);
  });
}

function spectrumSolvable(config: SpectrumConfig): boolean {
  const state = createSpectrumState(config);
  if (allTargetsSatisfied(state)) {
    return false; // a win on tap 0 is not a level
  }
  return orientationCombinations(state.pieces.length).some((orientations) => {
    state.pieces.forEach((piece, index) => {
      piece.orient = orientations[index]!;
    });
    return allTargetsSatisfied(state);
  });
}

/* ------------------------------------------------------------------ */
/* Slide construction and BFS verification                             */
/* ------------------------------------------------------------------ */

function buildSlide(rng: Rng, index: number, minMetric: number): SlideConfig | null {
  const size = Math.min(6, 5 + Math.floor(index / 8));
  const maxPieces = Math.min(6, 3 + Math.floor(index / 6));
  const lower = Math.min(Math.max(3, minMetric), maxPieces);
  const count = randInt(rng, lower, maxPieces);
  const cells = shuffle(allCells(size, size), rng);
  if (cells.length < count) {
    return null;
  }
  const pieces = cells.slice(0, count).map((cell) => ({
    row: cell.row,
    column: cell.column,
    dir: pick(SLIDE_DIRS, rng),
  }));
  return { width: size, height: size, pieces };
}

function slideKey(state: SlideState): string {
  return `${state.width}x${state.height}|${state.pieces
    .map((piece) => `${piece.row},${piece.column},${piece.dir}`)
    .join(';')}`;
}

/**
 * Breadth-first search over reachable board states: solvable when some move
 * sequence empties the board. The start must be neither won nor lost.
 */
function slideSolvable(config: SlideConfig): boolean {
  const start = slideMechanic.create(config, () => 0) as SlideState;
  if (slideMechanic.status(start) !== 'playing') {
    return false;
  }
  const seen = new Set<string>([slideKey(start)]);
  const queue: SlideState[] = [start];

  while (queue.length > 0) {
    const state = queue.shift()!;
    if (slideMechanic.status(state) === 'won') {
      return true;
    }
    if (slideMechanic.status(state) === 'lost') {
      continue;
    }
    for (const move of slideMechanic.legalMoves(state)) {
      const next = structuredClone(state);
      slideMechanic.act(next, move);
      const key = slideKey(next);
      if (!seen.has(key)) {
        if (seen.size >= MAX_BFS_STATES) {
          return false; // safety valve; boards this large are not shipped
        }
        seen.add(key);
        queue.push(next);
      }
    }
  }
  return false;
}

/* ------------------------------------------------------------------ */
/* Cascade construction and scripted playthrough                       */
/* ------------------------------------------------------------------ */

/** The cascade config is a pure ramp; the sim clamps tiers to 1..6 itself. */
function buildCascade(rng: Rng, index: number): CascadeConfig {
  const width = randInt(rng, 4, Math.min(8, 4 + Math.floor(index / 4)));
  const height = randInt(rng, 5, Math.min(9, 5 + Math.floor(index / 4)));
  const tiers = randInt(rng, 3, 6);
  return { width, height, tiers };
}

/**
 * A scripted playthrough: drop into cycling columns until the board reaches
 * a decision. Every drop must be accepted, and the board must resolve to
 * won or lost — a cascade level that hangs in 'playing' forever is not a
 * level.
 */
function cascadePlayable(config: CascadeConfig, seed: number): boolean {
  const state = cascadeMechanic.create(config, mulberry32(seed));
  if (cascadeMechanic.status(state) !== 'playing') {
    return false;
  }
  let column = 0;
  for (let drop = 0; drop < MAX_CASCADE_DROPS; drop += 1) {
    if (cascadeMechanic.status(state) !== 'playing') {
      return true; // a decision was reached
    }
    const legal = cascadeMechanic.legalMoves(state);
    if (legal.length === 0) {
      return false;
    }
    const result = cascadeMechanic.act(state, legal[column % legal.length]!);
    if (!result.accepted) {
      return false;
    }
    column += 1;
  }
  return cascadeMechanic.status(state) !== 'playing';
}
import { mulberry32, pick, randInt, shuffle } from '../core/rng';
import type { Rng } from '../core/types';
import { allTargetsLit, createBeamState, traceBeams as traceBeamBeams } from '../mechanics/beam/sim';
import type { BeamConfig, BeamDir } from '../mechanics/beam/sim';
import {
  allTargetsSatisfied,
  createSpectrumState,
  traceBeams as traceSpectrumBeams,
} from '../mechanics/spectrum/sim';
import type { SpectrumColor, SpectrumConfig } from '../mechanics/spectrum/sim';
import { cascadeMechanic } from '../mechanics/cascade/sim';
import type { CascadeConfig } from '../mechanics/cascade/sim';
import { slideMechanic } from '../mechanics/slide/sim';
import type { SlideConfig, SlideDir, SlideState } from '../mechanics/slide/sim';
import type { LevelSpec } from './levels';

/**
 * The seeded level generator (T4 of odd/tasks/content-and-visuals-v2.md, S1;
 * originally T1).
 *
 * `generateLevels(count, seed)` produces a deterministic pack with a
 * difficulty ramp and verifiable interest: identical (count, seed) always
 * rebuilds the identical pack, the same mechanic never appears twice in a
 * row, and every level is proven solvable with its own mechanic's
 * verification code path before it is accepted. Unsolved or unverifiable
 * candidates are redrawn from the same seeded stream, up to a hard attempt
 * cap per level.
 *
 * Interest criteria the generator enforces (each asserted in
 * test/game/generator.test.ts):
 *
 * 1. Necessity — every beam/spectrum solution is tight: flipping any one
 *    piece of the solution route breaks the level. Decoys are exempt.
 * 2. Piece ramp — solution pieces grow 2-3 (indices 1-8), 3-5 (9-16),
 *    5-6 (17-24), so brute-force verification stays cheap.
 * 3. Decoys — from index 9 on, every beam/spectrum level carries at least
 *    floor(index/8) decoy pieces, placed off the solution route to misdirect.
 * 4. Spectrum mixing — at least half of the spectrum levels in indices 9-24
 *    have a target whose wants span ≥2 distinct colours, fed by converging
 *    emitters, and carry a split prism.
 * 5. Slide interlock and decision space (T5/T6) — prisms ramp 4→7 across
 *    the pack. Every board is built from two perpendicular lanes whose
 *    travel paths cross at a shared intersection cell: at least 60% of
 *    prisms start with their exit path blocked (`slideStartBlockedFraction`),
 *    the longest forced-exit-order chain (`slideDependencyDepth` — A's exit
 *    path blocked by B means B must exit before A) reaches ≥3 in pack
 *    positions 9-16 and ≥4 in positions 17-24, and the board solves in
 *    multiple distinct move sequences (`slideSolutionCount` — DFS over
 *    legalMoves): ≥2 from position 9, ≥3 from position 17, because the two
 *    lane chains interleave once the intersection clears. The board is
 *    sized to contain the constructed lanes by construction: every prism is
 *    placed on a lane cell inside the declared width/height, so no prism is
 *    ever drawn beyond the plate the view sizes from state.width/state.height.
 *    BFS solvability (with the safety valve) still gates every board.
 * 6. Cascade — late indices (17-24) demand tiers ≥5 on height ≥8 boards.
 * 7. Ramp start — index 1 already satisfies necessity with ≥2 solution
 *    pieces; the pack no longer opens at curated difficulty.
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
/**
 * Slide interlock (T5): at least this fraction of prisms must start with
 * their exit path blocked by another prism — a board where everything can
 * leave freely has no decisions and is rejected.
 */
const MIN_SLIDE_BLOCKED_FRACTION = 0.6;
/**
 * Cap on the solutions `slideSolutionCount` distinguishes: boards whose
 * move sequences exceed the cap saturate there ("at least 200"), which is
 * all the band assertions need and keeps the DFS bounded.
 */
const MAX_SLIDE_SOLUTIONS = 200;

/**
 * The minimum forced-exit-order chain length a slide level must carry, by
 * pack position (1-based): ≥3 from position 9, ≥4 from position 17. Early
 * positions carry no explicit band — the lane construction chains them
 * anyway, and the start-blocking gate still applies everywhere.
 */
function minSlideDependencyDepth(position: number): number {
  if (position >= 17) {
    return 4;
  }
  if (position >= 9) {
    return 3;
  }
  return 0;
}

/**
 * The minimum number of distinct winning move sequences a slide level must
 * offer (T6 decision space): a single-lane board has a forced edge-first
 * exit order and zero decisions, so every board must branch. ≥2 from the
 * first slide onward (the crossing-lane construction guarantees it
 * structurally), ≥3 from position 17.
 */
function minSlideSolutionCount(position: number): number {
  return position >= 17 ? 3 : 2;
}

const SPECTRUM_COLORS: readonly SpectrumColor[] = ['red', 'green', 'blue'];
const DIRS4: readonly Dir[] = ['up', 'down', 'left', 'right'];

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

  // Spectrum mixing quota: at least half of the spectrum levels in pack
  // positions 9-24 must carry a multi-colour target. Spread them by taking
  // every other late spectrum slot, so the quota holds for any count.
  const lateSpectrumSlots: number[] = [];
  for (let index = 0; index < count; index += 1) {
    if (
      order[index % order.length] === 'spectrum' &&
      index + 1 >= 9 &&
      index + 1 <= 24
    ) {
      lateSpectrumSlots.push(index);
    }
  }
  const mixedSlots = new Set(
    lateSpectrumSlots.filter((_, position) => position % 2 === 0),
  );

  const levels: LevelSpec[] = [];
  const lastMetric = new Map<LevelSpec['mechanic'], number>();

  for (let index = 0; index < count; index += 1) {
    const mechanic = order[index % order.length]!;
    const levelSeed = randInt(rng, 1, 0x7fffffff);
    const spec = generateVerified(
      mechanic,
      rng,
      index,
      levelSeed,
      lastMetric.get(mechanic) ?? 0,
      mixedSlots.has(index),
    );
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

/** One verified solution of a beam/spectrum level. */
export interface LevelSolution {
  /** The piece orientations (index-aligned with config.pieces) that solve. */
  readonly orientations: readonly (0 | 1)[];
  /**
   * The `"row,column"` cells the solution beams travel through — emitters,
   * route mirrors, pass-throughs and targets. Pieces on these cells are the
   * constructive solution route; pieces elsewhere are decoys.
   */
  readonly routeCells: readonly string[];
}

/**
 * The first orientation combination that solves the level, plus the cells
 * its beams travel, or null when the level is unsolvable. This is the same
 * deterministic enumeration (mask order) the solvability check runs, so
 * tests reuse the generator's own verification path instead of a copy.
 */
export function levelSolution(spec: LevelSpec): LevelSolution | null {
  if (spec.mechanic !== 'beam' && spec.mechanic !== 'spectrum') {
    return null;
  }
  const spectrum = spec.mechanic === 'spectrum';
  const orientations = firstSolution(spec.options, spectrum);
  if (orientations === null) {
    return null;
  }

  const routeCells = new Set<string>();
  if (spectrum) {
    const state = createSpectrumState(spec.options);
    state.pieces.forEach((piece, index) => {
      piece.orient = orientations[index]!;
    });
    for (const segment of traceSpectrumBeams(state).segments) {
      for (const point of segment.points) {
        routeCells.add(cellKey(point.y, point.x));
      }
    }
  } else {
    const state = createBeamState(spec.options);
    state.pieces.forEach((piece, index) => {
      piece.orient = orientations[index]!;
    });
    for (const segment of traceBeamBeams(state).segments) {
      for (const point of segment) {
        routeCells.add(cellKey(point.y, point.x));
      }
    }
  }
  return { orientations, routeCells: [...routeCells] };
}

/**
 * Necessity (tightness): for every piece on the solution route, the state
 * with that one piece flipped and all others at their solution orientations
 * must NOT solve the level — every solution piece matters, no slack. Decoy
 * pieces (off the route) are excluded. Non-beam/spectrum levels vacuously
 * satisfy this.
 */
export function solutionsAreTight(spec: LevelSpec): boolean {
  if (spec.mechanic === 'cascade' || spec.mechanic === 'slide') {
    return true;
  }
  const spectrum = spec.mechanic === 'spectrum';
  const solution = levelSolution(spec);
  if (solution === null) {
    return false;
  }
  const route = new Set(solution.routeCells);
  const pieces = spec.options.pieces;
  for (let index = 0; index < pieces.length; index += 1) {
    const piece = pieces[index]!;
    // Split prisms are orientation-free by design; the generator only places
    // them as decoys, so only route mirrors carry necessity here.
    if (!route.has(cellKey(piece.row, piece.column)) || piece.kind !== 'mirror') {
      continue;
    }
    const flipped = solution.orientations.map((orient, at) =>
      at === index ? ((1 - orient) as 0 | 1) : orient,
    );
    if (beamLikeSolved(spec.options, spectrum, flipped)) {
      return false;
    }
  }
  return true;
}

function generateVerified(
  mechanic: LevelSpec['mechanic'],
  rng: Rng,
  index: number,
  levelSeed: number,
  minMetric: number,
  mixed: boolean,
): LevelSpec {
  for (let attempt = 0; attempt < MAX_ATTEMPTS_PER_LEVEL; attempt += 1) {
    const candidate = buildCandidate(mechanic, rng, index, mixed);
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
    if (mechanic === 'slide' && !slideInterlocked(spec, index)) {
      continue; // unblocked or shallow-chain boards are not levels (T5)
    }
    if (mechanic === 'slide' && !slideBranchesEnough(spec, index)) {
      continue; // forced-order boards are not levels (T6 decision space)
    }
    if (!solutionsAreTight(spec)) {
      continue; // every solution piece must matter; redraw slack solutions
    }
    return spec;
  }
  throw new Error(
    `level generator: no valid ${mechanic} level at index ${index} (mixed ${mixed}) in ${MAX_ATTEMPTS_PER_LEVEL} attempts`,
  );
}

function buildCandidate(
  mechanic: LevelSpec['mechanic'],
  rng: Rng,
  index: number,
  mixed: boolean,
): Candidate | null {
  switch (mechanic) {
    case 'beam': {
      const options = buildBeamLike(rng, index, false, false);
      return options === null ? null : { mechanic: 'beam', options };
    }
    case 'spectrum': {
      const options = buildBeamLike(rng, index, true, mixed);
      return options === null ? null : { mechanic: 'spectrum', options };
    }
    case 'cascade':
      return { mechanic: 'cascade', options: buildCascade(rng, index) };
    case 'slide': {
      const options = buildSlide(rng, index);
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

/**
 * Solution pieces for a pack position (0-based index): 2-3 for the first
 * eight levels, 3-5 for the middle eight, 5-6 for the last eight. Capped at
 * 6 so the brute-force orientation check stays cheap even with decoys.
 */
function solutionPieceTarget(rng: Rng, index: number): number {
  if (index < 8) {
    return randInt(rng, 2, 3);
  }
  if (index < 16) {
    return randInt(rng, 3, 5);
  }
  return randInt(rng, 5, 6);
}

/** Decoy budget for a pack position: floor(index/8), at least 1 from index 9. */
function decoyBudget(index: number): number {
  const position = index + 1;
  return position < 9 ? 0 : Math.max(1, Math.floor(position / 8));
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
  // Reserve the emitter cell BEFORE the legs are walked: a later leg of this
  // same route must never run back through (or stop at) its own emitter.
  occupied.add(cellKey(row, column));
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
  return {
    emitter: { row, column, dir, color },
    target: { row: targetRow, column: targetColumn, wants: [color] },
    mirrors,
  };
}

/**
 * The second route of a mixed spectrum level, built BACKWARD from the
 * shared target so its final leg is guaranteed to aim at it: the beam
 * arrives at `target` travelling in some direction, and we walk backward
 * cell by cell, optionally bending at a mirror (which becomes part of the
 * path), until the walk reaches the board edge — that edge cell becomes the
 * emitter. Every cell the walk visits is reserved, so decoys and the other
 * route never share a beam path. A mirrorless route (mirrorCount 0) tries
 * every approach direction before giving up.
 */
function buildConvergingRoute(
  rng: Rng,
  width: number,
  height: number,
  occupied: Set<string>,
  target: Cell,
  mirrorCount: number,
  color: SpectrumColor,
): BuiltRoute | null {
  const approachDirs = mirrorCount === 0 ? DIRS4 : [pick(DIRS4, rng)];
  for (const approach of approachDirs) {
    const route = walkBackward(rng, width, height, occupied, target, mirrorCount, color, approach);
    if (route !== null) {
      return route;
    }
  }
  return null;
}

function walkBackward(
  rng: Rng,
  width: number,
  height: number,
  occupied: Set<string>,
  target: Cell,
  mirrorCount: number,
  color: SpectrumColor,
  approach: Dir,
): BuiltRoute | null {
  const visited = new Set<string>([cellKey(target.row, target.column)]);
  let dir = approach;
  let posRow = target.row;
  let posColumn = target.column;
  const mirrorsBack: { row: number; column: number; orient: 0 | 1 }[] = [];
  let placed = 0;

  for (;;) {
    const [dr, dc] = DELTA[dir];
    const nextRow = posRow - dr;
    const nextColumn = posColumn - dc;
    if (nextRow < 0 || nextRow >= height || nextColumn < 0 || nextColumn >= width) {
      if (placed < mirrorCount) {
        return null; // ran out of board before placing every mirror
      }
      // `pos` sits on the edge: the emitter fires from here along `dir`.
      return {
        emitter: { row: posRow, column: posColumn, dir, color },
        target: { row: target.row, column: target.column, wants: [color] },
        mirrors: mirrorsBack.reverse(),
      };
    }
    const key = cellKey(nextRow, nextColumn);
    if (occupied.has(key) || visited.has(key)) {
      return null; // blocked backward; the corridor is not clear
    }
    visited.add(key);
    occupied.add(key);
    posRow = nextRow;
    posColumn = nextColumn;

    if (placed < mirrorCount && rng() < 0.5) {
      const perpendicular: readonly Dir[] =
        dir === 'up' || dir === 'down' ? ['left', 'right'] : ['up', 'down'];
      const incoming = pick(perpendicular, rng);
      // The arriving leg needs at least one cell on the board behind this
      // mirror: stepping back along `incoming` must stay in bounds, or no
      // emitter or previous mirror can feed the bend — and a mirror sharing
      // the emitter cell would be inert in the sim.
      const fromRow = posRow - DELTA[incoming][0];
      const fromColumn = posColumn - DELTA[incoming][1];
      if (fromRow < 0 || fromRow >= height || fromColumn < 0 || fromColumn >= width) {
        return null;
      }
      // The beam arrives at this cell travelling `incoming` and bends to `dir`.
      mirrorsBack.push({
        row: posRow,
        column: posColumn,
        orient: MIRROR_SLASH[incoming] === dir ? 0 : 1,
      });
      placed += 1;
      dir = incoming;
    }
  }
}

/** Split `n` solution mirrors across 1-2 routes, at most 3 mirrors per route. */
function splitRoute(rng: Rng, n: number): number[] {
  if (n === 2) {
    return rng() < 0.5 ? [2] : [1, 1];
  }
  if (n === 3) {
    return rng() < 0.5 ? [3] : [1, 2];
  }
  const first = randInt(rng, Math.max(1, n - 3), Math.min(3, n - 1));
  return [first, n - first];
}

/** Start a route mirror AWAY from its solution orientation so the board never begins solved. */
function flippedMirrors(
  mirrors: readonly { readonly row: number; readonly column: number; readonly orient: 0 | 1 }[],
): { row: number; column: number; kind: 'mirror'; orient: 0 | 1 }[] {
  return mirrors.map((mirror) => ({
    row: mirror.row,
    column: mirror.column,
    kind: 'mirror' as const,
    orient: (mirror.orient === 0 ? 1 : 0) as 0 | 1,
  }));
}

function buildBeamLike(
  rng: Rng,
  index: number,
  spectrum: false,
  mixed: false,
): BeamConfig | null;
function buildBeamLike(
  rng: Rng,
  index: number,
  spectrum: true,
  mixed: boolean,
): SpectrumConfig | null;
function buildBeamLike(
  rng: Rng,
  index: number,
  spectrum: boolean,
  mixed: boolean,
): BeamConfig | SpectrumConfig | null {
  // Grid grows with the pack position, starting at the curated pack's 5x5.
  const size = Math.min(8, 5 + Math.floor(index / 6));
  const solPieces = solutionPieceTarget(rng, index);

  const occupied = new Set<string>();
  const emitters: { row: number; column: number; dir: Dir; color: SpectrumColor }[] = [];
  const targets: { row: number; column: number; wants: readonly SpectrumColor[] }[] = [];
  let routePieces: { row: number; column: number; kind: 'mirror'; orient: 0 | 1 }[] = [];

  if (mixed) {
    // Two emitters of distinct colours converge on ONE target whose wants
    // span both colours: neither beam alone satisfies it. Route A defines
    // the shared target; route B is built backward onto it.
    const first = randInt(rng, Math.max(0, solPieces - 3), Math.min(3, solPieces));
    const routeA = buildRoute(rng, size, size, occupied, first);
    if (routeA === null) {
      return null;
    }
    const colorB = pick(
      SPECTRUM_COLORS.filter((color) => color !== routeA.emitter.color),
      rng,
    );
    const routeB = buildConvergingRoute(
      rng,
      size,
      size,
      occupied,
      routeA.target,
      solPieces - first,
      colorB,
    );
    if (routeB === null) {
      return null;
    }
    emitters.push(routeA.emitter, routeB.emitter);
    targets.push({
      ...routeA.target,
      wants: [routeA.emitter.color, colorB],
    });
    routePieces = [...flippedMirrors(routeA.mirrors), ...flippedMirrors(routeB.mirrors)];
  } else {
    for (const mirrorCount of splitRoute(rng, solPieces)) {
      const route = buildRoute(rng, size, size, occupied, mirrorCount);
      if (route === null) {
        return null;
      }
      emitters.push(route.emitter);
      targets.push(route.target);
      routePieces = [...routePieces, ...flippedMirrors(route.mirrors)];
    }
  }

  // Decoy pieces fill the budget on cells no solution beam ever travels;
  // they may reflect stray beams from flipped mirrors — the misdirection is
  // the point. Mixed spectrum levels always carry at least one split prism.
  const budget = decoyBudget(index);
  const freeCells = allCells(size, size).filter((cell) => !occupied.has(cellKey(cell.row, cell.column)));
  if (freeCells.length < budget) {
    return null;
  }
  const decoys = shuffle(freeCells, rng).slice(0, budget).map((cell, position) => ({
    row: cell.row,
    column: cell.column,
    kind:
      mixed && position === budget - 1
        ? ('split' as const)
        : ((rng() < 0.75 ? 'mirror' : 'split') as 'mirror' | 'split'),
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

/** Does this orientation combination solve the beam or spectrum board? */
function beamLikeSolved(
  config: BeamConfig | SpectrumConfig,
  spectrum: boolean,
  orientations: readonly (0 | 1)[],
): boolean {
  if (spectrum) {
    const state = createSpectrumState(config as SpectrumConfig);
    state.pieces.forEach((piece, index) => {
      piece.orient = orientations[index]!;
    });
    return allTargetsSatisfied(state);
  }
  const state = createBeamState(config as BeamConfig);
  state.pieces.forEach((piece, index) => {
    piece.orient = orientations[index]!;
  });
  return allTargetsLit(state);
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

/** The first solving orientation combination, or null when unsolvable. */
function firstSolution(
  config: BeamConfig | SpectrumConfig,
  spectrum: boolean,
): (0 | 1)[] | null {
  return (
    orientationCombinations(config.pieces.length).find((orientations) =>
      beamLikeSolved(config, spectrum, orientations),
    ) ?? null
  );
}

function beamSolvable(config: BeamConfig): boolean {
  const state = createBeamState(config);
  if (allTargetsLit(state)) {
    return false; // a win on tap 0 is not a level
  }
  return firstSolution(config, false) !== null;
}

function spectrumSolvable(config: SpectrumConfig): boolean {
  const state = createSpectrumState(config);
  if (allTargetsSatisfied(state)) {
    return false; // a win on tap 0 is not a level
  }
  return firstSolution(config, true) !== null;
}

/* ------------------------------------------------------------------ */
/* Slide construction and BFS verification                             */
/* ------------------------------------------------------------------ */

const SLIDE_DELTAS: Record<SlideDir, readonly [number, number]> = {
  left: [0, -1],
  right: [0, 1],
  up: [-1, 0],
  down: [1, 0],
};

/** A lane's prism split, canonical orientation: [horizontal, above, below]. */
type SlideLaneSplit = readonly [number, number, number];

/** C(k+w, k): interleavings of a k-chain and a w-chain — the board's branching. */
function interleavings(k: number, w: number): number {
  let result = 1;
  for (let step = 1; step <= k; step += 1) {
    result = (result * (w + step)) / step;
  }
  return result;
}

/**
 * Every prism split (k horizontal, t above the intersection, w below) that
 * satisfies the pack position's depth and branching bands. The longest
 * forced chain runs k → 1 → t (horizontal stack, intersection piece, above
 * stack); once the intersection clears, the k-chain and the w-chain unlock
 * together and interleave in C(k+w, k) orders.
 */
function slideLaneSplits(total: number, minDepth: number, minCount: number): SlideLaneSplit[] {
  const splits: SlideLaneSplit[] = [];
  for (let k = 1; k + 2 <= total; k += 1) {
    for (let t = 1; k + t + 1 <= total; t += 1) {
      const w = total - k - t;
      if (w < 1) {
        continue;
      }
      if (k + 1 + t < minDepth || interleavings(k, w) < minCount) {
        continue;
      }
      splits.push([k, t, w]);
    }
  }
  return splits;
}

function range(limit: number): number[] {
  return Array.from({ length: limit }, (_, value) => value);
}

/** Direction transforms of the canonical board under the orientation symmetries. */
const TRANSPOSE_DIR: Record<SlideDir, SlideDir> = {
  right: 'down',
  down: 'right',
  left: 'up',
  up: 'left',
};
const FLIP_ROWS_DIR: Record<SlideDir, SlideDir> = {
  up: 'down',
  down: 'up',
  left: 'left',
  right: 'right',
};
const FLIP_COLUMNS_DIR: Record<SlideDir, SlideDir> = {
  left: 'right',
  right: 'left',
  up: 'up',
  down: 'down',
};

/**
 * Re-orient a square board through a random symmetry (transpose, row flip,
 * column flip — any subset), so the canonical construction does not always
 * exit the same edges. Symmetries preserve every mechanic: blockers stay
 * blockers, chains stay chains, counts stay counts.
 */
function orientSlideBoard(config: SlideConfig, rng: Rng): SlideConfig {
  const transpose = rng() < 0.5;
  const flipRows = rng() < 0.5;
  const flipColumns = rng() < 0.5;
  const size = config.width;
  const pieces = config.pieces.map((piece) => {
    let row = piece.row;
    let column = piece.column;
    let dir = piece.dir;
    if (transpose) {
      const swapped = row;
      row = column;
      column = swapped;
      dir = TRANSPOSE_DIR[dir];
    }
    if (flipRows) {
      row = size - 1 - row;
      dir = FLIP_ROWS_DIR[dir];
    }
    if (flipColumns) {
      column = size - 1 - column;
      dir = FLIP_COLUMNS_DIR[dir];
    }
    return { row, column, dir };
  });
  return { ...config, pieces };
}

/**
 * Interlocked, branching slide construction (T6, refining T5). Every board
 * is built from exactly two lanes — one horizontal (row `rowLine`), one
 * vertical (column `columnLine`) — so their travel paths cross at the shared
 * intersection cell `(rowLine, columnLine)`.
 *
 * The intersection is a chokepoint: a prism standing there (canonical build:
 * from the vertical lane) blocks every prism of the other lane whose exit
 * path runs through it, and is itself shielded by its own lane's chain —
 * clearing one lane is a prerequisite for the other. Geometry note: two
 * perpendicular lines share exactly one cell, and a prism only ever travels
 * along its own lane, so cross-lane blocking can only ever happen through
 * that intersection cell; the construction puts the decision there.
 *
 * Branching (T6): once the intersection clears, the horizontal chain (k
 * prisms) and the below-intersection chain (w prisms) unlock together and
 * their exits interleave freely — C(k+w, k) distinct winning sequences, which
 * `slideSolutionCount` verifies. Within each lane the order is forced
 * (edge-first), which is what the dependency-chain band measures.
 *
 * Bounds (T6): lanes span the full board, every prism is placed on a lane
 * cell, and the declared width/height ARE the lane extent — a prism can
 * never be declared outside the plate the view sizes from state.width/state.
 * The defensive check below makes the invariant explicit rather than implied.
 *
 * Random independent placement is never used: a scattered single-lane board
 * is exactly the forced-order, no-decision board this replaces.
 */
function buildSlide(rng: Rng, index: number): SlideConfig | null {
  const size = Math.min(6, 5 + Math.floor(index / 8));
  // Prism count ramps 4 → 7 across the pack.
  const count = Math.min(7, 4 + Math.floor(index / 6));
  const position = index + 1;

  const splits = slideLaneSplits(
    count - 1,
    minSlideDependencyDepth(position),
    minSlideSolutionCount(position),
  );
  if (splits.length === 0) {
    return null;
  }
  const [horizontal, above, below] = pick(splits, rng);

  // The intersection must leave room for every chain: `horizontal` columns
  // before the vertical line, `above` rows before the horizontal line, and
  // `below` rows after it.
  const rowChoices = range(size - 1).filter(
    (rowLine) => rowLine >= 1 && rowLine <= size - 2 && above <= rowLine && below <= size - 1 - rowLine,
  );
  const columnChoices = range(size - 1).filter(
    (columnLine) => columnLine >= 1 && columnLine <= size - 2 && horizontal <= columnLine,
  );
  if (rowChoices.length === 0 || columnChoices.length === 0) {
    return null;
  }
  const rowLine = pick(rowChoices, rng);
  const columnLine = pick(columnChoices, rng);

  const pieces: { row: number; column: number; dir: SlideDir }[] = [];
  for (const column of shuffle(range(columnLine), rng).slice(0, horizontal)) {
    pieces.push({ row: rowLine, column, dir: 'right' });
  }
  for (const row of shuffle(range(rowLine), rng).slice(0, above)) {
    pieces.push({ row, column: columnLine, dir: 'up' });
  }
  pieces.push({ row: rowLine, column: columnLine, dir: 'up' }); // the chokepoint
  for (const row of shuffle(range(size - rowLine - 1), rng).slice(0, below)) {
    pieces.push({ row: rowLine + 1 + row, column: columnLine, dir: 'up' });
  }

  for (const piece of pieces) {
    if (piece.row < 0 || piece.row >= size || piece.column < 0 || piece.column >= size) {
      return null; // defensive: the board must always contain its own lanes
    }
  }
  return orientSlideBoard({ width: size, height: size, pieces }, rng);
}

/** T6 decision-space gate: the board must solve in more than one move sequence. */
function slideBranchesEnough(spec: LevelSpec, index: number): boolean {
  if (spec.mechanic !== 'slide') {
    return false;
  }
  return slideSolutionCount(spec.options) >= minSlideSolutionCount(index + 1);
}

/** Do the slide interlock gates (blocked fraction + chain band) hold? */
function slideInterlocked(spec: LevelSpec, index: number): boolean {
  const fraction = slideStartBlockedFraction(spec);
  if (fraction === null || fraction < MIN_SLIDE_BLOCKED_FRACTION) {
    return false;
  }
  const depth = slideDependencyDepth(spec);
  return depth !== null && depth >= minSlideDependencyDepth(index + 1);
}

/**
 * For every prism, the indices of the other prisms standing on its exit
 * path — the straight run from its cell to the board edge in its facing
 * direction — at the start state. A prism with blockers cannot leave until
 * at least one blocker has moved.
 */
function slideExitBlockers(config: SlideConfig): readonly (readonly number[])[] {
  const indexAt = new Map<string, number>();
  config.pieces.forEach((piece, index) => {
    indexAt.set(cellKey(piece.row, piece.column), index);
  });
  return config.pieces.map((piece) => {
    const [dr, dc] = SLIDE_DELTAS[piece.dir];
    const blockers: number[] = [];
    let row = piece.row + dr;
    let column = piece.column + dc;
    while (row >= 0 && row < config.height && column >= 0 && column < config.width) {
      const blocker = indexAt.get(cellKey(row, column));
      if (blocker !== undefined) {
        blockers.push(blocker);
      }
      row += dr;
      column += dc;
    }
    return blockers;
  });
}

/**
 * The fraction of prisms whose start-state exit path is blocked by at least
 * one other prism. Null for non-slide levels. This is the generator's own
 * gate, exported so tests verify the very same code path.
 */
export function slideStartBlockedFraction(spec: LevelSpec): number | null {
  if (spec.mechanic !== 'slide') {
    return null;
  }
  const pieces = spec.options.pieces;
  if (pieces.length === 0) {
    return null;
  }
  const blocked = slideExitBlockers(spec.options).filter(
    (blockers) => blockers.length > 0,
  ).length;
  return blocked / pieces.length;
}

/**
 * The longest forced-exit-order chain: an edge A → B wherever B stands on
 * A's start-state exit path (so B must exit before A can leave), measured
 * in prisms. A cycle simply ends the chain. Null for non-slide levels.
 */
export function slideDependencyDepth(spec: LevelSpec): number | null {
  if (spec.mechanic !== 'slide') {
    return null;
  }
  const count = spec.options.pieces.length;
  if (count === 0) {
    return 0;
  }
  const blockers = slideExitBlockers(spec.options);
  const memo = new Array<number>(count).fill(-1);
  const onStack = new Array<boolean>(count).fill(false);
  const chainFrom = (index: number): number => {
    if (memo[index]! >= 0) {
      return memo[index]!;
    }
    onStack[index] = true;
    let best = 1;
    for (const next of blockers[index]!) {
      if (!onStack[next]) {
        best = Math.max(best, 1 + chainFrom(next));
      }
    }
    onStack[index] = false;
    memo[index] = best;
    return best;
  };
  let deepest = 0;
  for (let index = 0; index < count; index += 1) {
    deepest = Math.max(deepest, chainFrom(index));
  }
  return deepest;
}

function slideKey(state: SlideState): string {
  return `${state.width}x${state.height}|${state.pieces
    .map((piece) => `${piece.row},${piece.column},${piece.dir}`)
    .join(';')}`;
}

function cloneSlideState(state: SlideState): SlideState {
  return {
    width: state.width,
    height: state.height,
    pieces: state.pieces.map((piece) => ({ ...piece })),
    total: state.total,
  };
}

/**
 * Breadth-first search over reachable board states, returning the fewest
 * moves that empty the board, or null when no such sequence exists (or the
 * safety valve trips). The start must be neither won nor lost. Exported so
 * tests can assert the solution depth the generator's boards demand.
 */
export function slideSolutionDepth(config: SlideConfig): number | null {
  const start = slideMechanic.create(config, () => 0) as SlideState;
  if (slideMechanic.status(start) !== 'playing') {
    return null;
  }
  const seen = new Set<string>([slideKey(start)]);
  const queue: { state: SlideState; depth: number }[] = [{ state: start, depth: 0 }];
  let head = 0;

  while (head < queue.length) {
    const { state, depth } = queue[head]!;
    head += 1;
    if (slideMechanic.status(state) === 'won') {
      return depth;
    }
    if (slideMechanic.status(state) === 'lost') {
      continue;
    }
    for (const move of slideMechanic.legalMoves(state)) {
      const next = cloneSlideState(state);
      slideMechanic.act(next, move);
      const key = slideKey(next);
      if (!seen.has(key)) {
        if (seen.size >= MAX_BFS_STATES) {
          return null; // safety valve; boards this large are not shipped
        }
        seen.add(key);
        queue.push({ state: next, depth: depth + 1 });
      }
    }
  }
  return null;
}

function slideSolvable(config: SlideConfig): boolean {
  return slideSolutionDepth(config) !== null;
}

/**
 * The number of distinct move sequences that solve the board (T6 decision
 * space): a DFS over `legalMoves` in the sim's deterministic piece order,
 * memoised per board state (piece positions only move toward their exit
 * edge, so the state graph is acyclic) and capped at `MAX_SLIDE_SOLUTIONS`
 * — a saturated count means "at least the cap", which is all the band
 * assertions need. Returns 0 for boards that start won, lost or unsolvable.
 * Exported so tests verify the very same code path the generator gated on.
 */
export function slideSolutionCount(config: SlideConfig): number {
  const start = slideMechanic.create(config, () => 0) as SlideState;
  if (slideMechanic.status(start) !== 'playing') {
    return 0;
  }
  const memo = new Map<string, number>();
  const countFrom = (state: SlideState): number => {
    const key = slideKey(state);
    const known = memo.get(key);
    if (known !== undefined) {
      return known;
    }
    if (state.pieces.length === 0) {
      memo.set(key, 1);
      return 1;
    }
    let total = 0;
    for (const move of slideMechanic.legalMoves(state)) {
      const next = cloneSlideState(state);
      slideMechanic.act(next, move);
      total += countFrom(next);
      if (total >= MAX_SLIDE_SOLUTIONS) {
        total = MAX_SLIDE_SOLUTIONS;
        break;
      }
    }
    memo.set(key, total);
    return total;
  };
  return countFrom(start);
}

/* ------------------------------------------------------------------ */
/* Cascade construction and scripted playthrough                       */
/* ------------------------------------------------------------------ */

/**
 * The cascade config is a pure ramp; the sim clamps tiers to 1..6 itself.
 * Late positions (index ≥ 16, i.e. pack slots 17-24) demand tiers ≥5 on
 * height ≥8 boards.
 */
function buildCascade(rng: Rng, index: number): CascadeConfig {
  const late = index >= 16;
  const width = randInt(rng, late ? 6 : 4, Math.min(8, 4 + Math.floor(index / 4)));
  const height = late
    ? randInt(rng, 8, 9)
    : randInt(rng, 5, Math.min(9, 5 + Math.floor(index / 4)));
  const tiers = randInt(rng, late ? 5 : 3, 6);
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
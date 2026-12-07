import { Container, Graphics } from 'pixi.js';
import type { GameEvent } from '../../core/types';
import { HintBar } from '../../render/hint';
import { BurstLayer } from '../../render/juice';
import { contains, LOGICAL_HEIGHT, LOGICAL_WIDTH, type Point, type Rect } from '../../render/layout';
import { drawGlow, drawLitEdges, drawPlate, drawToken, mix } from '../../render/skin';
import { easing } from '../../render/motion';
import { theme, tileColor } from '../../render/theme';
import type { MechanismView, ViewHost } from '../../render/types';
import {
  beamPieceAt,
  traceBeams,
  type BeamDir,
  type BeamPiece,
  type BeamPoint,
  type BeamState,
} from './sim';

const HUD_BOTTOM = 200;
const SIDE_MARGIN = 44;
const HINT_SPACE = 110;

/** The laser itself: a teal core under a wider, softer halo. */
const BEAM_CORE = mix(tileColor.teal, 0xffffff, 0.55);
const BEAM_GLOW = tileColor.teal;
/** White-hot filament inside the core: the emission point of the beam. */
const BEAM_HOT = mix(tileColor.teal, 0xffffff, 0.9);
/** Warm emission for a soaked target: success green pulled toward amber. */
const TARGET_WARM = mix(theme.success, tileColor.amber, 0.45);

/** A mirror's quarter turn (ms): the turn must be visible, not a snap. */
const MIRROR_TURN_MS = 140;
/** The new path reveals from the emitter along its polyline (ms). */
const PATH_REVEAL_MS = 180;
/** The superseded path fades out (ms). */
const PATH_FADE_MS = 120;

/** Drawn angle of the mirror bar: '/' is −45°, '\' is +45° (screen coords). */
const MIRROR_ANGLE: Record<0 | 1, number> = { 0: -Math.PI / 4, 1: Math.PI / 4 };

/** One in-flight mirror turn: the bar sweeps from → to over MIRROR_TURN_MS. */
interface MirrorTurn {
  readonly from: number;
  readonly to: number;
  readonly startMs: number;
}

/** A beam path in flight: revealing (the new trace) or fading (the old one). */
interface PathAnim {
  readonly segments: readonly (readonly BeamPoint[])[];
  readonly startMs: number;
}

interface Geometry {
  readonly cell: number;
  readonly originX: number;
  readonly originY: number;
  readonly boardWidth: number;
  readonly boardHeight: number;
}

const DIR_STUB: Record<BeamDir, { dx: number; dy: number }> = {
  up: { dx: 0, dy: -1 },
  down: { dx: 0, dy: 1 },
  left: { dx: -1, dy: 0 },
  right: { dx: 1, dy: 0 },
};

/** Total length of a polyline, in board cells. */
function polylineLength(points: readonly BeamPoint[]): number {
  let total = 0;
  for (let index = 1; index < points.length; index += 1) {
    total += Math.hypot(
      points[index]!.x - points[index - 1]!.x,
      points[index]!.y - points[index - 1]!.y,
    );
  }
  return total;
}

/**
 * Clip a polyline to `frac` of its total length, measured from the emitter:
 * the result ends on the interpolated point at that distance.
 */
function clipPolyline(
  points: readonly BeamPoint[],
  frac: number,
): readonly BeamPoint[] {
  if (frac >= 1) {
    return points;
  }
  const target = polylineLength(points) * Math.max(0, frac);
  const out: BeamPoint[] = [points[0]!];
  let acc = 0;
  for (let index = 1; index < points.length; index += 1) {
    const from = points[index - 1]!;
    const to = points[index]!;
    const leg = Math.hypot(to.x - from.x, to.y - from.y);
    if (acc + leg <= target) {
      out.push(to);
      acc += leg;
    } else {
      const t = leg > 0 ? (target - acc) / leg : 0;
      out.push({ x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t });
      break;
    }
  }
  return out;
}

/** Point-for-point equality of two traced paths. */
function sameSegments(
  a: readonly (readonly BeamPoint[])[],
  b: readonly (readonly BeamPoint[])[],
): boolean {
  return a.length === b.length && a.every((segment, i) => {
    const other = b[i]!;
    return (
      segment.length === other.length &&
      segment.every((point, j) => other[j]!.x === point.x && other[j]!.y === point.y)
    );
  });
}

/** Screen projection of a refraction board: tap a piece, it rotates. */
export class BeamView implements MechanismView<BeamState> {
  readonly container = new Container();

  private readonly board = new Graphics();
  private readonly beams = new Graphics();
  private readonly bursts = new BurstLayer();
  private readonly hint = new HintBar();

  private state: BeamState | null = null;
  private geo: Geometry = { cell: 100, originX: 0, originY: 0, boardWidth: 0, boardHeight: 0 };
  /** Accumulated tick time, in ms: the only source of the idle shimmer. */
  private timeMs = 0;

  /** In-flight mirror turns keyed by "row,column"; a newer turn supersedes. */
  private readonly mirrorTurns = new Map<string, MirrorTurn>();
  /** At most one reveal (new path) and one fade (superseded path) at a time. */
  private reveal: PathAnim | null = null;
  private fade: PathAnim | null = null;
  /** The previous sync's traced path and board size, for change detection. */
  private prevSegments: readonly (readonly BeamPoint[])[] | null = null;
  private prevWidth = 0;
  private prevHeight = 0;
  private hasPrev = false;

  constructor(private readonly host: ViewHost) {
    // Order matters: board under beams under sparks under the hint.
    this.container.addChild(this.board, this.beams, this.bursts.container, this.hint.container);
    for (const child of this.container.children) {
      child.eventMode = 'none';
    }
  }

  sync(state: BeamState, events: readonly GameEvent[]): void {
    this.state = state;
    this.geo = this.computeGeometry(state);
    this.hint.place(this.geo.originY + this.geo.boardHeight + 40);

    // Orientation changes are caught here, before the first draw of the new
    // board: the sim emits `rotated` on every turn, and the traced path is
    // diffed against the previous sync so a re-trace reads as re-ignition.
    const { segments } = traceBeams(state);
    const sizeChanged =
      !this.hasPrev || this.prevWidth !== state.width || this.prevHeight !== state.height;
    if (sizeChanged) {
      // A fresh board (or first level): no ghost of an older path.
      this.mirrorTurns.clear();
      this.reveal = null;
      this.fade = null;
    } else if (this.prevSegments !== null && !sameSegments(this.prevSegments, segments)) {
      // Superseded path fades out fast; the new one reveals from the emitter.
      this.reveal = { segments, startMs: this.timeMs };
      this.fade = { segments: this.prevSegments, startMs: this.timeMs };
    }
    this.prevSegments = segments;
    this.prevWidth = state.width;
    this.prevHeight = state.height;
    this.hasPrev = true;

    this.redraw();

    for (const event of events) {
      if (event.type === 'solved') {
        // Light lands everywhere at once: celebrate on every target ring.
        for (const target of state.targets) {
          const center = this.cellCenter(target.column, target.row);
          this.bursts.spawn(center.x, center.y, theme.success, 20);
        }
        this.host.shake(6);
      } else if (event.type === 'rotated') {
        const piece = beamPieceAt(state, Number(event.row), Number(event.column));
        if (piece !== undefined && piece.kind === 'mirror') {
          this.startMirrorTurn(piece);
        }
        this.host.shake(2);
      }
    }
  }

  tick(dtMs: number): void {
    this.bursts.update(dtMs);
    // Idle life: the beams breathe slowly. Deterministic — a sine of the
    // accumulated tick time, never Math.random — and free once the level
    // freezes, because play.ts stops ticking a finished board.
    if (this.state) {
      this.timeMs += dtMs;
      // Retire finished transients so they never replay.
      for (const [key, turn] of this.mirrorTurns) {
        if (this.timeMs - turn.startMs >= MIRROR_TURN_MS) {
          this.mirrorTurns.delete(key);
        }
      }
      if (this.reveal !== null && this.timeMs - this.reveal.startMs >= PATH_REVEAL_MS) {
        this.reveal = null;
      }
      if (this.fade !== null && this.timeMs - this.fade.startMs >= PATH_FADE_MS) {
        this.fade = null;
      }
      if (this.mirrorTurns.size > 0) {
        // A turn is in flight: redraw the board so the glass sweeps visibly.
        this.redraw();
      }
      this.drawBeams(this.state);
    }
  }

  handlePointer(point: Point): void {
    const state = this.state;
    if (!state) {
      return;
    }

    const board: Rect = {
      x: this.geo.originX,
      y: this.geo.originY,
      width: this.geo.boardWidth,
      height: this.geo.boardHeight,
    };
    if (!contains(board, point)) {
      return;
    }

    const column = Math.floor((point.x - this.geo.originX) / this.geo.cell);
    const row = Math.floor((point.y - this.geo.originY) / this.geo.cell);
    if (row < 0 || row >= state.height || column < 0 || column >= state.width) {
      return;
    }

    if (beamPieceAt(state, row, column) === undefined) {
      // Nothing to turn here: the shared illegal-action feedback, no move.
      this.host.shake(4);
      this.bursts.spawn(point.x, point.y, theme.danger, 8);
      return;
    }

    this.host.play({ kind: 'rotate', row, column });
  }

  destroy(): void {
    this.bursts.destroy();
    this.container.destroy({ children: true });
  }

  /* ---------------------------------------------------------------- *
   * Drawing
   * ---------------------------------------------------------------- */

  private computeGeometry(state: BeamState): Geometry {
    const cell = Math.floor(
      Math.min(
        (LOGICAL_WIDTH - SIDE_MARGIN * 2) / state.width,
        (LOGICAL_HEIGHT - HUD_BOTTOM - HINT_SPACE) / state.height,
      ),
    );
    const boardWidth = cell * state.width;
    const boardHeight = cell * state.height;
    const available = LOGICAL_HEIGHT - HUD_BOTTOM - HINT_SPACE;

    return {
      cell,
      originX: Math.round((LOGICAL_WIDTH - boardWidth) / 2),
      originY: Math.round(HUD_BOTTOM + (available - boardHeight) / 2),
      boardWidth,
      boardHeight,
    };
  }

  private cellRect(column: number, row: number, inset = 0): Rect {
    return {
      x: this.geo.originX + column * this.geo.cell + inset,
      y: this.geo.originY + row * this.geo.cell + inset,
      width: this.geo.cell - inset * 2,
      height: this.geo.cell - inset * 2,
    };
  }

  private cellCenter(column: number, row: number): Point {
    return {
      x: this.geo.originX + (column + 0.5) * this.geo.cell,
      y: this.geo.originY + (row + 0.5) * this.geo.cell,
    };
  }

  private redraw(): void {
    const state = this.state;
    if (!state) {
      return;
    }

    this.drawBoard(state);
    this.drawBeams(state);
    this.hint.set('Tap a mirror to bend the light');
  }

  private drawBoard(state: BeamState): void {
    const { cell } = this.geo;
    this.board.clear();

    drawPlate(
      this.board,
      {
        x: this.geo.originX - 16,
        y: this.geo.originY - 16,
        width: this.geo.boardWidth + 32,
        height: this.geo.boardHeight + 32,
      },
      28,
      { alpha: 0.85, glass: true },
    );

    // A quiet grid: lines, not boxes, so the light stays the loudest thing.
    for (let row = 0; row <= state.height; row += 1) {
      const y = this.geo.originY + row * cell;
      this.board
        .moveTo(this.geo.originX, y)
        .lineTo(this.geo.originX + this.geo.boardWidth, y)
        .stroke({ width: 1.5, color: theme.panelEdge, alpha: 0.55 });
    }
    for (let column = 0; column <= state.width; column += 1) {
      const x = this.geo.originX + column * cell;
      this.board
        .moveTo(x, this.geo.originY)
        .lineTo(x, this.geo.originY + this.geo.boardHeight)
        .stroke({ width: 1.5, color: theme.panelEdge, alpha: 0.55 });
    }

    const trace = traceBeams(state);
    const litAt = new Map<string, boolean>();
    state.targets.forEach((target, index) => {
      litAt.set(`${target.row},${target.column}`, trace.lit[index] === true);
    });

    for (const target of state.targets) {
      this.drawTarget(target.column, target.row, litAt.get(`${target.row},${target.column}`) === true);
    }
    for (const emitter of state.emitters) {
      this.drawEmitter(emitter.column, emitter.row, emitter.dir);
    }
    for (const piece of state.pieces) {
      if (piece.kind === 'mirror') {
        this.drawMirror(piece.column, piece.row, this.mirrorAngle(piece));
      } else {
        this.drawSplit(piece.column, piece.row);
      }
    }
  }

  /** Targets are rings: dim until a beam soaks them, then they glow warm. */
  private drawTarget(column: number, row: number, lit: boolean): void {
    const center = this.cellCenter(column, row);
    const radius = this.geo.cell * 0.3;
    const color = lit ? theme.success : mix(theme.inkMuted, theme.panel, 0.35);

    // Emission, not a painted disc: stacked translucent discs read as the
    // target soaking up light (lit) or idling faintly (unlit).
    if (lit) {
      drawGlow(this.board, center.x, center.y, radius * 2.1, TARGET_WARM, 0.7);
    } else {
      drawGlow(this.board, center.x, center.y, radius * 1.4, color, 0.08);
    }
    this.board
      .circle(center.x, center.y, radius)
      .stroke({ width: this.geo.cell * 0.09, color });
    this.board.circle(center.x, center.y, radius * 0.35).fill({
      color: lit ? TARGET_WARM : color,
      alpha: lit ? 0.95 : 0.5,
    });
  }

  /** Emitters are violet tokens with a nozzle stub pointing where they fire. */
  private drawEmitter(column: number, row: number, dir: BeamDir): void {
    const rect = this.cellRect(column, row, this.geo.cell * 0.14);
    drawToken(this.board, rect, this.geo.cell * 0.26, tileColor.violet, { gloss: 0.9 });

    const center = this.cellCenter(column, row);
    const stub = DIR_STUB[dir];
    const half = rect.width / 2;
    const nozzle = this.geo.cell * 0.12;
    const nx = center.x + stub.dx * (half + nozzle * 0.4);
    const ny = center.y + stub.dy * (half + nozzle * 0.4);
    // The nozzle is a source: a soft emission halo under the hot tip.
    drawGlow(this.board, nx, ny, this.geo.cell * 0.26, BEAM_GLOW, 0.5);
    this.board.circle(nx, ny, nozzle).fill({ color: BEAM_CORE, alpha: 0.95 });
    this.board.circle(nx, ny, nozzle * 0.45).fill({ color: BEAM_HOT, alpha: 0.95 });
  }

  /* ---------------------------------------------------------------- *
   * Direction-change motion
   * ---------------------------------------------------------------- */

  /**
   * Start a mirror turn from the sim's `rotated` event. A fast double tap
   * turns from wherever the glass currently sits, so the newer change
   * supersedes the older without a snap.
   */
  private startMirrorTurn(piece: BeamPiece): void {
    const key = `${piece.row},${piece.column}`;
    const running = this.mirrorTurns.get(key);
    const from =
      running !== undefined
        ? this.turnAngle(running)
        : MIRROR_ANGLE[piece.orient === 0 ? 1 : 0];
    this.mirrorTurns.set(key, {
      from,
      to: MIRROR_ANGLE[piece.orient],
      startMs: this.timeMs,
    });
  }

  /** Eased progress of one in-flight turn: 0..1 over MIRROR_TURN_MS. */
  private turnAngle(turn: MirrorTurn): number {
    const t = Math.max(0, Math.min(1, (this.timeMs - turn.startMs) / MIRROR_TURN_MS));
    return turn.from + (turn.to - turn.from) * easing.out(t);
  }

  /** The drawn angle of a mirror: mid-turn while a rotation is in flight. */
  private mirrorAngle(piece: BeamPiece): number {
    const turn = this.mirrorTurns.get(`${piece.row},${piece.column}`);
    return turn === undefined ? MIRROR_ANGLE[piece.orient] : this.turnAngle(turn);
  }

  /** Mirrors are diagonal glass bars: '/' or '\' across the cell. */
  private drawMirror(column: number, row: number, angle: number): void {
    const rect = this.cellRect(column, row, this.geo.cell * 0.18);
    // The bar sweeps about the cell centre; at ±45° its ends land exactly
    // on the cell corners, matching the axis-aligned drawing.
    const center = this.cellCenter(column, row);
    const half = this.geo.cell * 0.32 * Math.SQRT2;
    const ax = center.x - Math.cos(angle) * half;
    const ay = center.y - Math.sin(angle) * half;
    const bx = center.x + Math.cos(angle) * half;
    const by = center.y + Math.sin(angle) * half;

    // Glass mount: the cell catches the same key light as every solid.
    drawLitEdges(this.board, rect, this.geo.cell * 0.1, 0.14);
    // Refraction sheen: a faint glare streak floating beside the bar.
    const len = Math.hypot(bx - ax, by - ay);
    const ux = (bx - ax) / len;
    const uy = (by - ay) / len;
    // Perpendicular pointing "up" the screen: whichever way y is negative.
    let px = -uy;
    let py = ux;
    if (py > 0) {
      px = -px;
      py = -py;
    }
    const sheenOffset = this.geo.cell * 0.055;
    const sheenHalf = len * 0.32;
    const sx = (ax + bx) / 2 + px * sheenOffset;
    const sy = (ay + by) / 2 + py * sheenOffset;
    this.board
      .moveTo(sx - ux * sheenHalf, sy - uy * sheenHalf)
      .lineTo(sx + ux * sheenHalf, sy + uy * sheenHalf)
      .stroke({ width: this.geo.cell * 0.02, color: 0xffffff, alpha: 0.18, cap: 'round' });

    this.board.moveTo(ax, ay).lineTo(bx, by).stroke({ width: this.geo.cell * 0.18, color: theme.shadow, alpha: 0.5 });
    this.board.moveTo(ax, ay).lineTo(bx, by).stroke({ width: this.geo.cell * 0.12, color: mix(theme.ink, tileColor.sky, 0.4), alpha: 0.95 });
    // Rim-lit face: the upward-facing side of the glass catches the key light.
    const rimOffset = this.geo.cell * 0.045;
    this.board
      .moveTo(ax + px * rimOffset, ay + py * rimOffset)
      .lineTo(bx + px * rimOffset, by + py * rimOffset)
      .stroke({ width: this.geo.cell * 0.03, color: theme.rimLight, alpha: 0.55, cap: 'round' });
    this.board.moveTo(ax, ay).lineTo(bx, by).stroke({ width: this.geo.cell * 0.04, color: 0xffffff, alpha: 0.9 });
  }

  /** Split prisms are small triangles: light goes through and turns aside. */
  private drawSplit(column: number, row: number): void {
    const rect = this.cellRect(column, row, this.geo.cell * 0.2);
    const cx = rect.x + rect.width / 2;
    const cy = rect.y + rect.height / 2;
    const r = rect.width / 2;

    this.board
      .poly([cx, cy - r, cx + r * 0.9, cy + r * 0.75, cx - r * 0.9, cy + r * 0.75])
      .fill({ color: mix(tileColor.sky, theme.panel, 0.25), alpha: 0.95 });
    this.board
      .poly([cx, cy - r, cx + r * 0.9, cy + r * 0.75, cx - r * 0.9, cy + r * 0.75])
      .stroke({ width: this.geo.cell * 0.05, color: mix(theme.ink, tileColor.sky, 0.5), alignment: 0 });
    // Rim-lit faces: the two upper edges of the prism catch the key light.
    this.board
      .moveTo(cx, cy - r)
      .lineTo(cx + r * 0.9, cy + r * 0.75)
      .stroke({ width: this.geo.cell * 0.03, color: theme.rimLight, alpha: 0.5 });
    this.board
      .moveTo(cx, cy - r)
      .lineTo(cx - r * 0.9, cy + r * 0.75)
      .stroke({ width: this.geo.cell * 0.03, color: theme.rimLight, alpha: 0.5 });
    // Refraction sheen: a sliver of light caught inside the glass.
    this.board
      .poly([cx, cy - r * 0.72, cx + r * 0.42, cy + r * 0.3, cx - r * 0.42, cy + r * 0.3])
      .fill({ color: 0xffffff, alpha: 0.07 });
    this.board.circle(cx, cy, r * 0.18).fill({ color: 0xffffff, alpha: 0.85 });
  }

  /** Idle shimmer for one beam: 0..1, a deterministic sine of the tick clock. */
  private shimmer(segIndex: number): number {
    return 0.5 + 0.5 * Math.sin(this.timeMs * 0.0018 + segIndex * 1.7);
  }

  /**
   * The beams themselves: emitted light, per traceBeams. The superseded
   * path fades out underneath while the new one reveals from the emitter;
   * once revealed, the path carries its idle shimmer.
   */
  private drawBeams(state: BeamState): void {
    this.beams.clear();
    const { segments } = traceBeams(state);

    if (this.fade !== null) {
      const t = Math.max(0, (this.timeMs - this.fade.startMs) / PATH_FADE_MS);
      this.strokeSegments(this.fade.segments, Math.max(0, 1 - t));
    }
    let reveal: number | undefined;
    if (this.reveal !== null) {
      reveal = Math.max(0, Math.min(1, (this.timeMs - this.reveal.startMs) / PATH_REVEAL_MS));
    }
    this.strokeSegments(segments, 1, reveal);
  }

  /**
   * Stroke one set of beam paths. Layered alpha strokes stack a wide soft
   * halo, a mid glow, the bright core and a white-hot filament; bends bloom
   * with small emission discs. `reveal` (0..1) clips every polyline to a
   * fraction of its length from the emitter; `alphaScale` dims a fading path.
   */
  private strokeSegments(
    segments: readonly (readonly BeamPoint[])[],
    alphaScale: number,
    reveal?: number,
  ): void {
    const core = this.geo.cell * 0.07;
    segments.forEach((segment, segIndex) => {
      if (segment.length < 2) {
        return;
      }
      const shimmer = this.shimmer(segIndex);
      const drawn = reveal === undefined ? segment : clipPolyline(segment, reveal);
      // Outer-to-inner: each pass is narrower and brighter than the last.
      const passes = [
        { width: core * 4.8, color: BEAM_GLOW, alpha: 0.08 + shimmer * 0.05 },
        { width: core * 2.6, color: BEAM_GLOW, alpha: 0.18 + shimmer * 0.08 },
        { width: core * 1.4, color: BEAM_CORE, alpha: 0.55 },
        { width: core, color: BEAM_CORE, alpha: 0.95 },
        { width: core * 0.4, color: BEAM_HOT, alpha: 0.7 + shimmer * 0.25 },
      ];
      if (drawn.length >= 2) {
        for (const pass of passes) {
          for (let index = 1; index < drawn.length; index += 1) {
            const from = this.cellCenter(drawn[index - 1]!.x, drawn[index - 1]!.y);
            const to = this.cellCenter(drawn[index]!.x, drawn[index]!.y);
            this.beams
              .moveTo(from.x, from.y)
              .lineTo(to.x, to.y)
              .stroke({ width: pass.width, color: pass.color, alpha: pass.alpha * alphaScale, cap: 'round', join: 'round' });
          }
        }
      }
      if (reveal === undefined) {
        // Where the light turns (mirrors, splits) it blooms a little.
        for (let index = 1; index < segment.length - 1; index += 1) {
          const bend = this.cellCenter(segment[index]!.x, segment[index]!.y);
          drawGlow(this.beams, bend.x, bend.y, this.geo.cell * 0.22, BEAM_GLOW, (0.3 + shimmer * 0.18) * alphaScale);
        }
        return;
      }
      // Mid-reveal: blooms light up only once the head has passed the bend.
      const total = polylineLength(segment);
      let acc = 0;
      for (let index = 1; index < segment.length - 1; index += 1) {
        acc += Math.hypot(
          segment[index]!.x - segment[index - 1]!.x,
          segment[index]!.y - segment[index - 1]!.y,
        );
        if (acc > reveal * total) {
          break;
        }
        const bend = this.cellCenter(segment[index]!.x, segment[index]!.y);
        drawGlow(this.beams, bend.x, bend.y, this.geo.cell * 0.22, BEAM_GLOW, 0.3 + shimmer * 0.18);
      }
      // The leading edge of a reveal carries a hot spark.
      if (reveal < 1 && drawn.length > 0) {
        const tip = drawn[drawn.length - 1]!;
        const head = this.cellCenter(tip.x, tip.y);
        drawGlow(this.beams, head.x, head.y, this.geo.cell * 0.3, BEAM_HOT, 0.9);
      }
    });
  }
}
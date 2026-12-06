import { Container, Graphics } from 'pixi.js';
import type { GameEvent } from '../../core/types';
import { HintBar } from '../../render/hint';
import { BurstLayer } from '../../render/juice';
import { contains, LOGICAL_HEIGHT, LOGICAL_WIDTH, type Point, type Rect } from '../../render/layout';
import { drawGlow, drawLitEdges, drawPlate, drawToken, mix } from '../../render/skin';
import { theme, tileColor } from '../../render/theme';
import type { MechanismView, ViewHost } from '../../render/types';
import { beamPieceAt, traceBeams, type BeamDir, type BeamState } from './sim';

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
        this.drawMirror(piece.column, piece.row, piece.orient);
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

  /** Mirrors are diagonal glass bars: '/' or '\' across the cell. */
  private drawMirror(column: number, row: number, orient: 0 | 1): void {
    const rect = this.cellRect(column, row, this.geo.cell * 0.18);
    const x0 = rect.x;
    const y0 = rect.y;
    const x1 = rect.x + rect.width;
    const y1 = rect.y + rect.height;
    // orient 0 is '/', orient 1 is '\'.
    const [ax, ay, bx, by] =
      orient === 0 ? [x0, y1, x1, y0] : [x0, y0, x1, y1];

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
   * The beams themselves: emitted light, per traceBeams. Layered alpha
   * strokes stack a wide soft halo, a mid glow, the bright core and a
   * white-hot filament; bends bloom with small emission discs.
   */
  private drawBeams(state: BeamState): void {
    this.beams.clear();
    const { segments } = traceBeams(state);

    const core = this.geo.cell * 0.07;
    segments.forEach((segment, segIndex) => {
      if (segment.length < 2) {
        return;
      }
      const shimmer = this.shimmer(segIndex);
      // Outer-to-inner: each pass is narrower and brighter than the last.
      const passes = [
        { width: core * 4.8, color: BEAM_GLOW, alpha: 0.08 + shimmer * 0.05 },
        { width: core * 2.6, color: BEAM_GLOW, alpha: 0.18 + shimmer * 0.08 },
        { width: core * 1.4, color: BEAM_CORE, alpha: 0.55 },
        { width: core, color: BEAM_CORE, alpha: 0.95 },
        { width: core * 0.4, color: BEAM_HOT, alpha: 0.7 + shimmer * 0.25 },
      ];
      for (const pass of passes) {
        for (let index = 1; index < segment.length; index += 1) {
          const from = this.cellCenter(segment[index - 1]!.x, segment[index - 1]!.y);
          const to = this.cellCenter(segment[index]!.x, segment[index]!.y);
          this.beams
            .moveTo(from.x, from.y)
            .lineTo(to.x, to.y)
            .stroke({ width: pass.width, color: pass.color, alpha: pass.alpha, cap: 'round', join: 'round' });
        }
      }
      // Where the light turns (mirrors, splits) it blooms a little.
      for (let index = 1; index < segment.length - 1; index += 1) {
        const bend = this.cellCenter(segment[index]!.x, segment[index]!.y);
        drawGlow(this.beams, bend.x, bend.y, this.geo.cell * 0.22, BEAM_GLOW, 0.3 + shimmer * 0.18);
      }
    });
  }
}
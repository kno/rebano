import { Container, Graphics } from 'pixi.js';
import type { GameEvent, Move } from '../../core/types';
import { HintBar } from '../../render/hint';
import { BurstLayer } from '../../render/juice';
import { contains, LOGICAL_HEIGHT, LOGICAL_WIDTH, type Point, type Rect } from '../../render/layout';
import { drawGlow, drawLitEdges, drawPlate, drawShadow, mix } from '../../render/skin';
import { theme, tileColor } from '../../render/theme';
import type { MechanismView, ViewHost } from '../../render/types';
import { pieceAt, slideTarget, type SlideDir, type SlideState } from './sim';

/**
 * Screen projection of a prism slide level: tap a prism, it slides along its
 * axis until something stops it. Pure presentation: the view maps a tap to a
 * cell and asks the host to play the move; the simulation decides everything.
 *
 * Prisms are glass tokens: a deep tinted body, a lit inner pane, a facet that
 * catches the light on the exit edge and sinks on the entry edge, and an arrow
 * notch that reads the direction at a glance. A tapped prism lifts and glows
 * as it departs; the board carries a slow shimmer so the glass never sits dead.
 * Every animated value is a pure function of the accumulated clock and cell
 * coordinates — no randomness in the render path.
 */

const MARGIN = 40;
const HUD_BOTTOM = 200;
const BOTTOM_MARGIN = 90;
const BOARD_PAD = 26;

/** How long a departing prism stays lifted and glowing, ms. */
const LIFT_MS = 260;
/** How long a light pulse (departure, exit, frozen tap) lives, ms. */
const PULSE_MS = 340;
/** One shimmer sweep across a prism, ms. */
const SHIMMER_MS = 2600;

/** One hue per direction, so an arrow reads by its colour alone. */
const DIR_COLOR: Record<SlideDir, number> = {
  left: tileColor.sky,
  right: tileColor.teal,
  up: tileColor.violet,
  down: tileColor.amber,
};

/** The unit vector a prism travels along, per direction. */
const DIR_UNIT: Record<SlideDir, [number, number]> = {
  left: [-1, 0],
  right: [1, 0],
  up: [0, -1],
  down: [0, 1],
};

interface Geometry {
  readonly board: Rect;
  readonly cell: number;
}

function computeGeometry(state: SlideState): Geometry {
  const availableWidth = LOGICAL_WIDTH - MARGIN * 2;
  const availableHeight = LOGICAL_HEIGHT - HUD_BOTTOM - BOTTOM_MARGIN;
  const cell = Math.max(
    8,
    Math.floor(Math.min(availableWidth / state.width, availableHeight / state.height)),
  );
  const boardWidth = state.width * cell + BOARD_PAD * 2;
  const boardHeight = state.height * cell + BOARD_PAD * 2;

  return {
    board: {
      x: (LOGICAL_WIDTH - boardWidth) / 2,
      y: HUD_BOTTOM + (availableHeight - boardHeight) / 2,
      width: boardWidth,
      height: boardHeight,
    },
    cell,
  };
}

/** A fading light pulse: the shared shape of every momentary feedback flash. */
interface Pulse {
  readonly x: number;
  readonly y: number;
  readonly radius: number;
  readonly color: number;
  elapsed: number;
}

/** The one prism that is currently lifting and glowing after a tap. */
interface Lift {
  readonly row: number;
  readonly column: number;
  elapsed: number;
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

export class SlideView implements MechanismView<SlideState> {
  readonly container = new Container();

  private readonly boardGraphic = new Graphics();
  private readonly prisms = new Graphics();
  private readonly bursts = new BurstLayer();
  private readonly hint = new HintBar();

  private state: SlideState | null = null;
  private geo: Geometry = { board: { x: 0, y: 0, width: 0, height: 0 }, cell: 40 };

  /** Accumulated animation clock; drives the shimmer and every transient. */
  private elapsed = 0;
  private lift: Lift | null = null;
  private pulses: Pulse[] = [];

  constructor(private readonly host: ViewHost) {
    // Order matters: plate and lanes under the prisms under the sparks.
    this.container.addChild(this.boardGraphic, this.prisms, this.bursts.container, this.hint.container);
    for (const child of this.container.children) {
      child.eventMode = 'none';
    }
  }

  sync(state: SlideState, events: readonly GameEvent[]): void {
    this.state = state;
    this.geo = computeGeometry(state);
    this.hint.place(this.geo.board.y + this.geo.board.height + 36);
    this.redraw();

    for (const event of events) {
      if (event.type === 'exited') {
        const center = this.cellCenter(Number(event.row), Number(event.column));
        this.bursts.spawn(center.x, center.y, theme.accent, 16);
        this.pulses.push({
          x: center.x,
          y: center.y,
          radius: this.geo.cell * 0.8,
          color: mix(theme.accent, theme.glow, 0.3),
          elapsed: 0,
        });
        this.host.shake(4);
      } else if (event.type === 'slid') {
        // The tap reads as an activation: the prism lifts and glows where it
        // landed, and a light pulse marks where it came from.
        const toRow = Number(event.toRow);
        const toColumn = Number(event.toColumn);
        this.lift = { row: toRow, column: toColumn, elapsed: 0 };
        const moved = pieceAt(state, toRow, toColumn);
        const from = this.cellCenter(Number(event.fromRow), Number(event.fromColumn));
        this.pulses.push({
          x: from.x,
          y: from.y,
          radius: this.geo.cell * 0.6,
          color: moved ? mix(DIR_COLOR[moved.dir], theme.glow, 0.35) : theme.glow,
          elapsed: 0,
        });
        this.host.shake(2);
      } else if (event.type === 'solved') {
        const center = this.cellCenter(0, 0);
        this.bursts.spawn(center.x, center.y, theme.success, 24);
        this.host.shake(6);
      } else if (event.type === 'stuck') {
        const center = this.cellCenter(0, 0);
        this.bursts.spawn(center.x, center.y, theme.danger, 14);
        this.host.shake(5);
      }
    }
    this.drawPrisms();
  }

  tick(dtMs: number): void {
    this.elapsed += dtMs;
    this.bursts.update(dtMs);
    if (this.lift) {
      this.lift.elapsed += dtMs;
      if (this.lift.elapsed >= LIFT_MS) {
        this.lift = null;
      }
    }
    for (const pulse of this.pulses) {
      pulse.elapsed += dtMs;
    }
    if (this.pulses.length > 0) {
      this.pulses = this.pulses.filter((pulse) => pulse.elapsed < PULSE_MS);
    }
    this.drawPrisms();
  }

  /**
   * A tap becomes a slide move for whatever prism sits on that cell. Whether
   * the prism is frozen is the simulation's call, never this view's — but the
   * view may show the freeze: a frozen tap gets a danger pulse alongside the
   * host's invalid-move audio.
   */
  handlePointer(point: Point): void {
    const state = this.state;
    if (!state) {
      return;
    }

    const { board, cell } = this.geo;
    if (!contains(board, point)) {
      return;
    }

    const column = Math.floor((point.x - board.x - BOARD_PAD) / cell);
    const row = Math.floor((point.y - board.y - BOARD_PAD) / cell);
    if (row < 0 || row >= state.height || column < 0 || column >= state.width) {
      return;
    }
    const piece = pieceAt(state, row, column);
    if (piece === null) {
      return;
    }
    if (slideTarget(state, piece) === null) {
      const center = this.cellCenter(row, column);
      this.pulses.push({
        x: center.x,
        y: center.y,
        radius: cell * 0.55,
        color: theme.danger,
        elapsed: 0,
      });
    }

    const move: Move = { kind: 'slide', row, column };
    this.host.play(move);
  }

  private cellCenter(row: number, column: number): Point {
    return {
      x: this.geo.board.x + BOARD_PAD + column * this.geo.cell + this.geo.cell / 2,
      y: this.geo.board.y + BOARD_PAD + row * this.geo.cell + this.geo.cell / 2,
    };
  }

  private cellRect(row: number, column: number): Rect {
    return {
      x: this.geo.board.x + BOARD_PAD + column * this.geo.cell,
      y: this.geo.board.y + BOARD_PAD + row * this.geo.cell,
      width: this.geo.cell,
      height: this.geo.cell,
    };
  }

  /** The static layer: glass plate and the lanes the prisms travel along. */
  private redraw(): void {
    this.boardGraphic.clear();

    const state = this.state;
    if (!state) {
      return;
    }

    drawPlate(this.boardGraphic, this.geo.board, 30, { glass: true });

    // Quiet cell grid, so the board reads as lanes the prisms travel along.
    for (let row = 0; row < state.height; row += 1) {
      for (let column = 0; column < state.width; column += 1) {
        const cellRect = this.cellRect(row, column);
        this.boardGraphic
          .roundRect(cellRect.x, cellRect.y, cellRect.width, cellRect.height, 4)
          .stroke({ width: 1, color: theme.panelEdge, alpha: 0.6 });
      }
    }

    this.hint.set('Tap a prism — it slides until something stops it');
  }

  /** The living layer: every prism, the lift, and the light pulses. */
  private drawPrisms(): void {
    this.prisms.clear();

    const state = this.state;
    if (!state) {
      return;
    }

    const radius = Math.round(this.geo.cell * 0.22);

    for (const piece of state.pieces) {
      const rect = this.cellRect(piece.row, piece.column);
      const inset = Math.round(this.geo.cell * 0.1);
      const token: Rect = {
        x: rect.x + inset,
        y: rect.y + inset,
        width: rect.width - inset * 2,
        height: rect.height - inset * 2,
      };
      const color = DIR_COLOR[piece.dir];

      const lift =
        this.lift !== null && this.lift.row === piece.row && this.lift.column === piece.column
          ? Math.sin(Math.PI * clamp01(this.lift.elapsed / LIFT_MS))
          : 0;
      const rise = lift * this.geo.cell * 0.14;
      const raised: Rect = { ...token, y: token.y - rise };

      // The glow sits under the raised token: light pooling where it lifted.
      if (lift > 0) {
        drawGlow(
          this.prisms,
          raised.x + raised.width / 2,
          raised.y + raised.height / 2,
          this.geo.cell * 0.72,
          mix(color, theme.glow, 0.35),
          0.5 * lift,
        );
      }
      drawShadow(this.prisms, raised, radius, 1 + lift * 1.5);

      this.drawGlassPrism(raised, piece, color, radius, lift);
    }

    for (const pulse of this.pulses) {
      const progress = clamp01(pulse.elapsed / PULSE_MS);
      drawGlow(
        this.prisms,
        pulse.x,
        pulse.y,
        pulse.radius * (0.5 + 0.5 * progress),
        pulse.color,
        0.55 * (1 - progress),
      );
    }
  }

  /**
   * One glass prism: a deep tinted body, a lighter cut pane, a facet band that
   * catches the light on the exit edge and sinks on the entry edge, the key
   * light on top, a specular dot, a shimmer sweep and the arrow notch.
   */
  private drawGlassPrism(
    token: Rect,
    piece: { row: number; column: number; dir: SlideDir },
    color: number,
    radius: number,
    lift: number,
  ): void {
    const g = this.prisms;
    const dir = piece.dir;
    const [ux, uy] = DIR_UNIT[dir];
    const px = -uy;
    const py = ux;
    const horizontal = ux !== 0;
    const lip = Math.max(2, token.width * 0.05);

    // Deep glass body.
    g.roundRect(token.x, token.y, token.width, token.height, radius)
      .fill({ color: mix(color, theme.shadow, 0.42), alpha: 0.96 });

    // Cut inner pane: the lighter core of the prism.
    const paneInset = Math.max(3, token.width * 0.11);
    const pane: Rect = {
      x: token.x + paneInset,
      y: token.y + paneInset,
      width: token.width - paneInset * 2,
      height: token.height - paneInset * 2,
    };
    g.roundRect(pane.x, pane.y, pane.width, pane.height, radius * 0.6)
      .fill({ color: mix(color, 0xffffff, 0.16), alpha: 0.3 });

    // Directional facets: the exit edge catches the light, the entry sinks.
    const span = horizontal ? token.width : token.height;
    const depth = span * 0.3;
    const exitStrip: Rect = horizontal
      ? ux > 0
        ? { x: token.x + token.width - depth, y: token.y + lip, width: depth - lip, height: token.height - lip * 2 }
        : { x: token.x + lip, y: token.y + lip, width: depth - lip, height: token.height - lip * 2 }
      : uy > 0
        ? { x: token.x + lip, y: token.y + token.height - depth, width: token.width - lip * 2, height: depth - lip }
        : { x: token.x + lip, y: token.y + lip, width: token.width - lip * 2, height: depth - lip };
    const entryStrip: Rect = horizontal
      ? ux > 0
        ? { x: token.x + lip, y: token.y + lip, width: depth * 0.7, height: token.height - lip * 2 }
        : { x: token.x + token.width - lip - depth * 0.7, y: token.y + lip, width: depth * 0.7, height: token.height - lip * 2 }
      : uy > 0
        ? { x: token.x + lip, y: token.y + lip, width: token.width - lip * 2, height: depth * 0.7 }
        : { x: token.x + lip, y: token.y + token.height - lip - depth * 0.7, width: token.width - lip * 2, height: depth * 0.7 };
    g.roundRect(exitStrip.x, exitStrip.y, exitStrip.width, exitStrip.height, radius * 0.5)
      .fill({ color: mix(theme.glow, color, 0.3), alpha: 0.15 + lift * 0.1 });
    g.roundRect(entryStrip.x, entryStrip.y, entryStrip.width, entryStrip.height, radius * 0.5)
      .fill({ color: theme.shadow, alpha: 0.26 });

    // Top gloss and the key light, shared with every other token in the game.
    g.roundRect(token.x + lip, token.y + lip, token.width - lip * 2, token.height * 0.26, radius * 0.5)
      .fill({ color: 0xffffff, alpha: 0.09 + lift * 0.06 });
    drawLitEdges(g, token, radius, 0.3);

    // Rim: a bright tinted outline closes the glass.
    g.roundRect(token.x + 1, token.y + 1, token.width - 2, token.height - 2, Math.max(2, radius - 1))
      .stroke({ width: 2, color: mix(color, theme.rimLight, 0.45), alpha: 0.85, alignment: 0 });

    // Specular: one small bright dot sells the gloss.
    g.circle(token.x + token.width * 0.3, token.y + token.height * 0.24, Math.max(2, token.width * 0.05))
      .fill({ color: 0xffffff, alpha: 0.4 });

    // Shimmer: a slow sheen sweeping toward the exit, phase fixed per cell.
    const phase = ((piece.row * 53 + piece.column * 97) % 89) / 89;
    const sweep = (this.elapsed / SHIMMER_MS + phase) % 1;
    const travel = ux < 0 || uy < 0 ? 1 - sweep : sweep;
    const center = travel * span;
    const half = span * 0.14;
    const start = Math.max(0, center - half);
    const end = Math.min(span, center + half);
    if (end > start) {
      const band = horizontal
        ? { x: token.x + start, y: token.y + lip, width: end - start, height: token.height - lip * 2 }
        : { x: token.x + lip, y: token.y + start, width: token.width - lip * 2, height: end - start };
      g.rect(band.x, band.y, band.width, band.height)
        .fill({ color: 0xffffff, alpha: 0.055 + lift * 0.05 });
    }

    // The exit edge itself lights up, with a small notch pointing the way.
    const edgeCenter: Point = {
      x: token.x + token.width / 2 + ux * (span / 2 - 2),
      y: token.y + token.height / 2 + uy * (span / 2 - 2),
    };
    g.moveTo(edgeCenter.x - px * span * 0.1, edgeCenter.y - py * span * 0.1)
      .lineTo(edgeCenter.x - ux * span * 0.08, edgeCenter.y - uy * span * 0.08)
      .lineTo(edgeCenter.x + px * span * 0.1, edgeCenter.y + py * span * 0.1)
      .stroke({ width: 2.5, color: mix(color, theme.glow, 0.55), alpha: 0.55 });

    this.drawArrow(token, dir);
  }

  /** A small triangle on the token, pointing where the prism will travel. */
  private drawArrow(token: Rect, dir: SlideDir): void {
    const cx = token.x + token.width / 2;
    const cy = token.y + token.height / 2;
    const [ux, uy] = DIR_UNIT[dir];
    const size = Math.min(token.width, token.height) * 0.2;
    const ox = cx + ux * size * 0.35;
    const oy = cy + uy * size * 0.35;

    // Perpendicular offsets give the arrowhead its base.
    const px = -uy;
    const py = ux;
    const tipX = ox + ux * size;
    const tipY = oy + uy * size;
    const baseX = ox - ux * size * 0.6;
    const baseY = oy - uy * size * 0.6;

    this.prisms
      .poly([
        tipX,
        tipY,
        baseX + px * size * 0.7,
        baseY + py * size * 0.7,
        baseX - px * size * 0.7,
        baseY - py * size * 0.7,
      ])
      .fill({ color: theme.shadow, alpha: 0.7 });
    this.prisms
      .poly([
        tipX,
        tipY,
        baseX + px * size * 0.55,
        baseY + py * size * 0.55,
        baseX - px * size * 0.55,
        baseY - py * size * 0.55,
      ])
      .fill({ color: mix(DIR_COLOR[dir], 0xffffff, 0.5), alpha: 0.95 });
  }

  destroy(): void {
    this.bursts.destroy();
    this.container.destroy({ children: true });
  }
}
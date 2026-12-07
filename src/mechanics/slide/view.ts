import { Container, Graphics } from 'pixi.js';
import type { GameEvent, Move } from '../../core/types';
import { HintBar } from '../../render/hint';
import { BurstLayer } from '../../render/juice';
import { contains, LOGICAL_HEIGHT, LOGICAL_WIDTH, type Point, type Rect } from '../../render/layout';
import { easing, motion } from '../../render/motion';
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
 * notch that reads the direction at a glance. A tapped prism visibly travels
 * along its lane — eased glide, a slight lift and a glow trail behind it —
 * and a light pulse marks where it came from; the board carries a slow
 * shimmer so the glass never sits dead. Every animated value is a pure
 * function of the accumulated clock and cell coordinates — no randomness in
 * the render path.
 */

const MARGIN = 40;
const HUD_BOTTOM = 200;
const BOTTOM_MARGIN = 90;
const BOARD_PAD = 26;

/** How long a prism travels from its origin to its destination, ms. */
const TRAVEL_MS = motion.medium;
/** How far behind the prism the glow trail dots sit, in travel progress. */
const TRAIL_STEP = 0.1;
/** How many glow-trail dots stream behind a travelling prism. */
const TRAIL_COUNT = 3;
/** The most travels alive at once; a fast tap burst can never stack beyond it. */
const MAX_ACTIVE_TRAVELS = 16;
/** How long a light pulse (departure, landing, exit, frozen tap) lives, ms. */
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

/**
 * One prism in flight: interpolated between two cell centres on the shared
 * clock, keyed by its destination cell so concurrent travels decay
 * independently. `exits` travels end off the piece list — the prism is gone
 * from `state.pieces` and is drawn as a ghost until it arrives.
 */
interface Travel {
  readonly fromRow: number;
  readonly fromColumn: number;
  readonly toRow: number;
  readonly toColumn: number;
  /** Pixel centres of the origin and destination cells. */
  readonly from: Point;
  readonly to: Point;
  readonly exits: boolean;
  /** The prism's facing; set from the 'exited' event for departing prisms. */
  dir: SlideDir | null;
  elapsed: number;
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

function lerpPoint(a: Point, b: Point, t: number): Point {
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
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
  /** Active travels, keyed by destination cell; fast taps stack, not queue. */
  private readonly travels = new Map<number, Travel>();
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

    // Pre-pass: 'exited' events carry the departing prism's direction, and
    // they arrive right after the 'slid' that launched it.
    const exitDir = new Map<number, SlideDir>();
    for (const event of events) {
      if (event.type === 'exited') {
        exitDir.set(
          this.cellKey(Number(event.row), Number(event.column)),
          event.dir as SlideDir,
        );
      }
    }

    for (const event of events) {
      if (event.type === 'exited') {
        const fromRow = Number(event.row);
        const fromColumn = Number(event.column);
        const travel = this.travelFrom(fromRow, fromColumn);
        if (travel !== null) {
          // The prism is still in flight: its exit burst lands where it
          // arrives, not where it started.
          travel.dir = event.dir as SlideDir;
        } else {
          // Defensive fallback: nothing launched it, so burst where it sat.
          const center = this.cellCenter(fromRow, fromColumn);
          this.bursts.spawn(center.x, center.y, theme.accent, 16);
          this.pulses.push({
            x: center.x,
            y: center.y,
            radius: this.geo.cell * 0.8,
            color: mix(theme.accent, theme.glow, 0.3),
            elapsed: 0,
          });
          this.host.shake(4);
        }
      } else if (event.type === 'slid') {
        // The tap reads as an activation: a light pulse marks where the prism
        // came from while it travels to where it landed.
        const fromRow = Number(event.fromRow);
        const fromColumn = Number(event.fromColumn);
        const toRow = Number(event.toRow);
        const toColumn = Number(event.toColumn);
        const moved = pieceAt(state, toRow, toColumn);
        const from = this.cellCenter(fromRow, fromColumn);
        this.pulses.push({
          x: from.x,
          y: from.y,
          radius: this.geo.cell * 0.6,
          color: moved ? mix(DIR_COLOR[moved.dir], theme.glow, 0.35) : theme.glow,
          elapsed: 0,
        });
        this.spawnTravel(
          fromRow,
          fromColumn,
          toRow,
          toColumn,
          moved === null,
          moved?.dir ?? exitDir.get(this.cellKey(fromRow, fromColumn)) ?? null,
        );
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
    this.updateTravels(dtMs);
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

  /** Cells are small; a numeric key keeps the travel map allocation-free. */
  private cellKey(row: number, column: number): number {
    return row * 1024 + column;
  }

  /** Launch a travel; concurrent travels coexist, capped at MAX_ACTIVE_TRAVELS. */
  private spawnTravel(
    fromRow: number,
    fromColumn: number,
    toRow: number,
    toColumn: number,
    exits: boolean,
    dir: SlideDir | null,
  ): void {
    if (this.travels.size >= MAX_ACTIVE_TRAVELS) {
      const oldest = this.travels.keys().next().value;
      if (oldest !== undefined) {
        this.travels.delete(oldest);
      }
    }
    this.travels.set(this.cellKey(toRow, toColumn), {
      fromRow,
      fromColumn,
      toRow,
      toColumn,
      from: this.cellCenter(fromRow, fromColumn),
      to: this.cellCenter(toRow, toColumn),
      exits,
      dir,
      elapsed: 0,
    });
  }

  /** The travel a prism launched from the given cell, if one is in flight. */
  private travelFrom(row: number, column: number): Travel | null {
    for (const travel of this.travels.values()) {
      if (travel.fromRow === row && travel.fromColumn === column) {
        return travel;
      }
    }
    return null;
  }

  /** Advance every travel; arrivals land, superseded travels decay away. */
  private updateTravels(dtMs: number): void {
    if (this.travels.size === 0) {
      return;
    }
    const state = this.state;
    const arrived: Travel[] = [];
    for (const [key, travel] of this.travels) {
      travel.elapsed += dtMs;
      if (travel.elapsed >= TRAVEL_MS) {
        this.travels.delete(key);
        arrived.push(travel);
      } else if (
        !travel.exits &&
        state !== null &&
        pieceAt(state, travel.toRow, travel.toColumn) === null
      ) {
        // A faster follow-up tap moved the prism on: this travel is stale.
        this.travels.delete(key);
      }
    }
    for (const travel of arrived) {
      this.arrive(travel);
    }
  }

  /** Arrival: a small landing glow, or the exit burst for a departing prism. */
  private arrive(travel: Travel): void {
    if (travel.exits) {
      this.bursts.spawn(travel.to.x, travel.to.y, theme.accent, 16);
      this.pulses.push({
        x: travel.to.x,
        y: travel.to.y,
        radius: this.geo.cell * 0.8,
        color: mix(theme.accent, theme.glow, 0.3),
        elapsed: 0,
      });
      this.host.shake(4);
      return;
    }
    const color = travel.dir !== null ? DIR_COLOR[travel.dir] : theme.glow;
    this.pulses.push({
      x: travel.to.x,
      y: travel.to.y,
      radius: this.geo.cell * 0.5,
      color: mix(color, theme.glow, 0.4),
      elapsed: 0,
    });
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

  /** The living layer: every prism, the travels, and the light pulses. */
  private drawPrisms(): void {
    this.prisms.clear();

    const state = this.state;
    if (!state) {
      return;
    }

    const radius = Math.round(this.geo.cell * 0.22);
    const inset = Math.round(this.geo.cell * 0.1);

    for (const piece of state.pieces) {
      const travel = this.travels.get(this.cellKey(piece.row, piece.column)) ?? null;
      if (travel !== null) {
        // In flight: drawn at the interpolated position, never at rest at the
        // destination until the travel completes.
        this.drawTravelledPrism(piece, travel, radius, inset);
        continue;
      }

      const center = this.cellCenter(piece.row, piece.column);
      const token = this.tokenAt(center, inset);
      const color = DIR_COLOR[piece.dir];
      drawShadow(this.prisms, token, radius, 1);
      this.drawGlassPrism(token, piece, color, radius, 0);
    }

    // Departing prisms are gone from the state: draw them as ghosts in flight.
    for (const travel of this.travels.values()) {
      if (travel.exits) {
        this.drawTravelledPrism(
          { row: travel.toRow, column: travel.toColumn, dir: travel.dir ?? 'right' },
          travel,
          radius,
          inset,
        );
      }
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

  /** The token rect for a prism whose centre sits at `center`.
   */
  private tokenAt(center: Point, inset: number): Rect {
    const cell = this.geo.cell;
    return {
      x: center.x - cell / 2 + inset,
      y: center.y - cell / 2 + inset,
      width: cell - inset * 2,
      height: cell - inset * 2,
    };
  }

  /**
   * A prism mid-travel: glow trail behind it, eased position along the lane,
   * a slight lift, and the usual glass body riding on top.
   */
  private drawTravelledPrism(
    piece: { row: number; column: number; dir: SlideDir },
    travel: Travel,
    radius: number,
    inset: number,
  ): void {
    const t = clamp01(travel.elapsed / TRAVEL_MS);
    const color = travel.dir !== null ? DIR_COLOR[travel.dir] : theme.glow;

    // The trail: fading pulses streaming along the path behind the prism.
    for (let i = TRAIL_COUNT; i >= 1; i -= 1) {
      const trailT = t - i * TRAIL_STEP;
      if (trailT <= 0) {
        continue;
      }
      const point = lerpPoint(travel.from, travel.to, easing.out(trailT));
      drawGlow(
        this.prisms,
        point.x,
        point.y,
        this.geo.cell * (0.42 - i * 0.05),
        mix(color, theme.glow, 0.3),
        0.3 * (1 - i / (TRAIL_COUNT + 1)) * (1 - 0.5 * t),
      );
    }

    const center = lerpPoint(travel.from, travel.to, easing.out(t));
    const lift = Math.sin(Math.PI * t);
    const token = this.tokenAt(center, inset);
    // The lift raises the token slightly off its lane while it travels.
    const raised: Rect = { ...token, y: token.y - lift * this.geo.cell * 0.14 };

    // The glow sits under the raised token: light pooling where it travelled.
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
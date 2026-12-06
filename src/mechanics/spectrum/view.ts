import { Container, Graphics } from 'pixi.js';
import type { GameEvent } from '../../core/types';
import { HintBar } from '../../render/hint';
import { BurstLayer } from '../../render/juice';
import { contains, LOGICAL_HEIGHT, LOGICAL_WIDTH, type Point, type Rect } from '../../render/layout';
import { drawGlow, drawPlate, drawToken, mix } from '../../render/skin';
import { theme, tileColor } from '../../render/theme';
import type { MechanismView, ViewHost } from '../../render/types';
import { spectrumPieceAt, traceBeams, type SpectrumColor, type SpectrumDir, type SpectrumState } from './sim';

const HUD_BOTTOM = 200;
const SIDE_MARGIN = 44;
const HINT_SPACE = 110;

/**
 * The three light primaries, mapped onto the house hues that read most like
 * them: the theme has no literal red/green/blue, so this is the only place
 * the mechanic's colour names meet the palette tokens.
 */
const LIGHT_COLORS: Record<SpectrumColor, number> = {
  red: tileColor.coral,
  green: tileColor.lime,
  blue: tileColor.sky,
};

/** A lighter sibling of each primary: the bright core under the halo. */
const BEAM_CORE: Record<SpectrumColor, number> = {
  red: mix(tileColor.coral, 0xffffff, 0.55),
  green: mix(tileColor.lime, 0xffffff, 0.55),
  blue: mix(tileColor.sky, 0xffffff, 0.55),
};

/**
 * How a target reads against the light that has arrived: every want met
 * (full), only some (partial), or nothing/mismatch (dim). Partial targets
 * show the ask coming true without pretending the mix is done.
 */
type TargetMood = 'full' | 'partial' | 'dim';

/** Deterministic slow wave from the accumulated clock: no Math.random in render. */
function breathe(clockMs: number, speedMs: number, phase: number): number {
  return 0.5 + 0.5 * Math.sin(clockMs / speedMs + phase);
}

interface Geometry {
  readonly cell: number;
  readonly originX: number;
  readonly originY: number;
  readonly boardWidth: number;
  readonly boardHeight: number;
}

const DIR_STUB: Record<SpectrumDir, { dx: number; dy: number }> = {
  up: { dx: 0, dy: -1 },
  down: { dx: 0, dy: 1 },
  left: { dx: -1, dy: 0 },
  right: { dx: 1, dy: 0 },
};

/** Screen projection of a spectrum board: tap a piece, it rotates. */
export class SpectrumView implements MechanismView<SpectrumState> {
  readonly container = new Container();

  private readonly board = new Graphics();
  private readonly glow = new Graphics();
  private readonly beams = new Graphics();
  private readonly bursts = new BurstLayer();
  private readonly hint = new HintBar();

  private state: SpectrumState | null = null;
  private geo: Geometry = { cell: 100, originX: 0, originY: 0, boardWidth: 0, boardHeight: 0 };
  /** Accumulated tick time, the only clock the idle shimmer may use. */
  private clockMs = 0;

  constructor(private readonly host: ViewHost) {
    // Order matters: board under glow under beams under sparks under the hint.
    this.container.addChild(this.board, this.glow, this.beams, this.bursts.container, this.hint.container);
    for (const child of this.container.children) {
      child.eventMode = 'none';
    }
  }

  sync(state: SpectrumState, events: readonly GameEvent[]): void {
    this.state = state;
    this.geo = this.computeGeometry(state);
    this.hint.place(this.geo.originY + this.geo.boardHeight + 40);
    this.redraw();

    for (const event of events) {
      if (event.type === 'solved') {
        // The colours land together: celebrate on every target ring.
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
    const state = this.state;
    if (!state) {
      return;
    }
    this.clockMs += dtMs;
    // Idle life: the glow layer breathes and the beam halos shimmer, both
    // pure functions of the accumulated clock.
    this.drawGlowLayer(state);
    this.drawBeams(state);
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

    if (spectrumPieceAt(state, row, column) === undefined) {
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

  private computeGeometry(state: SpectrumState): Geometry {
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
    this.hint.set('Mix the beams — every target wants its exact colour');
  }

  private drawBoard(state: SpectrumState): void {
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

    const moods = this.targetMoods(state);
    for (const target of state.targets) {
      this.drawTarget(
        target.column,
        target.row,
        target.wants,
        moods.get(`${target.row},${target.column}`) ?? 'dim',
      );
    }
    for (const emitter of state.emitters) {
      this.drawEmitter(emitter.column, emitter.row, emitter.dir, emitter.color);
    }
    for (const piece of state.pieces) {
      if (piece.kind === 'mirror') {
        this.drawMirror(piece.column, piece.row, piece.orient);
      } else {
        this.drawSplit(piece.column, piece.row);
      }
    }
  }

  /**
   * What has arrived at each target, in words: full when the exact colour set
   * landed, partial when only some wants (no extras) are lit, dim otherwise.
   * A stray extra colour reads as wrong, not as progress.
   */
  private targetMoods(state: SpectrumState): Map<string, TargetMood> {
    const { received } = traceBeams(state);
    const moods = new Map<string, TargetMood>();
    state.targets.forEach((target, index) => {
      const wantsSet = new Set<SpectrumColor>(target.wants);
      const matched = new Set<SpectrumColor>();
      let hasExtra = false;
      for (const color of received[index] ?? []) {
        if (wantsSet.has(color)) {
          matched.add(color);
        } else {
          hasExtra = true;
        }
      }
      const mood: TargetMood = hasExtra
        ? 'dim'
        : matched.size === target.wants.length
          ? 'full'
          : matched.size > 0
            ? 'partial'
            : 'dim';
      moods.set(`${target.row},${target.column}`, mood);
    });
    return moods;
  }

  /** Blend a target's wants into the one hue its ring wears. */
  private wantTint(wants: readonly SpectrumColor[]): number {
    let tint: number = LIGHT_COLORS[wants[0]!] ?? theme.ink;
    for (let index = 1; index < wants.length; index += 1) {
      tint = mix(tint, LIGHT_COLORS[wants[index]!], 0.6);
    }
    return tint;
  }

  /**
   * Targets are rings: dim ink until the light answers, then tinted with the
   * wanted colours — faintly while only part of the ask is lit, fully once
   * the exact set lands. Small pips around the ring always show what the
   * target wants, so the ask is readable before any light arrives.
   */
  private drawTarget(
    column: number,
    row: number,
    wants: readonly SpectrumColor[],
    mood: TargetMood,
  ): void {
    const center = this.cellCenter(column, row);
    const radius = this.geo.cell * 0.3;

    const tint = this.wantTint(wants);
    // Partial: the wanted hue, pulled toward ink and held back a little.
    const ringColor = mood === 'dim' ? theme.ink : mood === 'partial' ? mix(tint, theme.ink, 0.35) : tint;
    const ringAlpha = mood === 'full' ? 1 : mood === 'partial' ? 0.8 : 1;

    if (mood === 'full') {
      // A quiet wash under the ring; the breathing halo lives on the glow layer.
      this.board.circle(center.x, center.y, radius * 1.5).fill({ color: ringColor, alpha: 0.12 });
    }
    this.board
      .circle(center.x, center.y, radius)
      .stroke({
        width: this.geo.cell * (mood === 'full' ? 0.09 : mood === 'partial' ? 0.07 : 0.075),
        color: ringColor,
        alpha: ringAlpha,
      });

    // One pip per wanted colour, spaced around the ring.
    const pipRadius = this.geo.cell * 0.055;
    const pipTrack = radius + this.geo.cell * 0.16;
    const pipAlpha = mood === 'full' ? 0.95 : mood === 'partial' ? 0.65 : 0.95;
    wants.forEach((color, index) => {
      const angle = (Math.PI * 2 * index) / Math.max(1, wants.length) - Math.PI / 2;
      this.board
        .circle(
          center.x + Math.cos(angle) * pipTrack,
          center.y + Math.sin(angle) * pipTrack,
          pipRadius,
        )
        .fill({ color: LIGHT_COLORS[color], alpha: pipAlpha });
    });

    const coreAlpha = mood === 'full' ? 0.95 : mood === 'partial' ? 0.55 : 0.5;
    this.board.circle(center.x, center.y, radius * 0.35).fill({ color: ringColor, alpha: coreAlpha });
  }

  /** Emitters are tokens in their own colour, with a nozzle stub where they fire. */
  private drawEmitter(column: number, row: number, dir: SpectrumDir, color: SpectrumColor): void {
    const rect = this.cellRect(column, row, this.geo.cell * 0.14);
    drawToken(this.board, rect, this.geo.cell * 0.26, LIGHT_COLORS[color], { gloss: 0.9 });

    const center = this.cellCenter(column, row);
    const stub = DIR_STUB[dir];
    const half = rect.width / 2;
    const nozzle = this.geo.cell * 0.12;
    this.board
      .circle(center.x + stub.dx * (half + nozzle * 0.4), center.y + stub.dy * (half + nozzle * 0.4), nozzle)
      .fill({ color: BEAM_CORE[color], alpha: 0.95 });
  }

  /** Mirrors are diagonal glass bars: '/' or '\' across the cell, rim-lit from above. */
  private drawMirror(column: number, row: number, orient: 0 | 1): void {
    const rect = this.cellRect(column, row, this.geo.cell * 0.18);
    const x0 = rect.x;
    const y0 = rect.y;
    const x1 = rect.x + rect.width;
    const y1 = rect.y + rect.height;
    // orient 0 is '/', orient 1 is '\'.
    const [ax, ay, bx, by] =
      orient === 0 ? [x0, y1, x1, y0] : [x0, y0, x1, y1];

    // The face normal pointing up, so the rim light always lands on the top face.
    const dx = bx - ax;
    const dy = by - ay;
    const len = Math.hypot(dx, dy) || 1;
    let nx = -dy / len;
    let ny = dx / len;
    if (ny > 0) {
      nx = -nx;
      ny = -ny;
    }
    const rimOffset = this.geo.cell * 0.045;

    // Drop shadow under the glass, then the translucent body.
    this.board.moveTo(ax, ay).lineTo(bx, by).stroke({ width: this.geo.cell * 0.18, color: theme.shadow, alpha: 0.5 });
    this.board.moveTo(ax, ay).lineTo(bx, by).stroke({ width: this.geo.cell * 0.13, color: mix(theme.ink, tileColor.sky, 0.55), alpha: 0.45 });
    this.board.moveTo(ax, ay).lineTo(bx, by).stroke({ width: this.geo.cell * 0.08, color: mix(tileColor.sky, theme.ink, 0.3), alpha: 0.4 });
    // Rim light along the top face, fill light along the bottom.
    this.board
      .moveTo(ax + nx * rimOffset, ay + ny * rimOffset)
      .lineTo(bx + nx * rimOffset, by + ny * rimOffset)
      .stroke({ width: this.geo.cell * 0.03, color: theme.rimLight, alpha: 0.85, cap: 'round' });
    this.board
      .moveTo(ax - nx * rimOffset, ay - ny * rimOffset)
      .lineTo(bx - nx * rimOffset, by - ny * rimOffset)
      .stroke({ width: this.geo.cell * 0.03, color: theme.fillLight, alpha: 0.55, cap: 'round' });
    // Specular streak down the middle sells the polish.
    this.board.moveTo(ax, ay).lineTo(bx, by).stroke({ width: this.geo.cell * 0.028, color: 0xffffff, alpha: 0.8, cap: 'round' });
  }

  /**
   * Split prisms are small glass triangles: light goes through and copies
   * aside. The two upper edges catch the key light; the base takes the cool
   * fill bounce.
   */
  private drawSplit(column: number, row: number): void {
    const rect = this.cellRect(column, row, this.geo.cell * 0.2);
    const cx = rect.x + rect.width / 2;
    const cy = rect.y + rect.height / 2;
    const r = rect.width / 2;

    const apex: Point = { x: cx, y: cy - r };
    const right: Point = { x: cx + r * 0.9, y: cy + r * 0.75 };
    const left: Point = { x: cx - r * 0.9, y: cy + r * 0.75 };

    // Glass body: a clear cool fill with a lighter sheen across the top half.
    this.board
      .poly([apex.x, apex.y, right.x, right.y, left.x, left.y])
      .fill({ color: mix(tileColor.sky, theme.ink, 0.45), alpha: 0.32 });
    this.board
      .poly([apex.x, apex.y, cx + r * 0.45, cy + r * 0.1, cx - r * 0.45, cy + r * 0.1])
      .fill({ color: 0xffffff, alpha: 0.12 });
    // Rim light on the upper edges, fill light on the base.
    const edgeWidth = this.geo.cell * 0.04;
    this.board
      .moveTo(apex.x, apex.y)
      .lineTo(right.x, right.y)
      .stroke({ width: edgeWidth, color: theme.rimLight, alpha: 0.8, cap: 'round', join: 'round' });
    this.board
      .moveTo(apex.x, apex.y)
      .lineTo(left.x, left.y)
      .stroke({ width: edgeWidth, color: theme.rimLight, alpha: 0.55, cap: 'round', join: 'round' });
    this.board
      .moveTo(left.x, left.y)
      .lineTo(right.x, right.y)
      .stroke({ width: edgeWidth * 1.1, color: theme.fillLight, alpha: 0.7, cap: 'round' });
    // The light sitting inside the prism.
    drawGlow(this.board, cx, cy + r * 0.1, r * 0.5, tileColor.sky, 0.3);
    this.board.circle(cx, cy, r * 0.18).fill({ color: 0xffffff, alpha: 0.85 });
  }

  /**
   * The idle glow layer: emitters breathe in their own hue, satisfied
   * targets glow harder (and slower) than partially lit ones. Everything is
   * a function of the accumulated clock, so the same frame always draws the
   * same pixels.
   */
  private drawGlowLayer(state: SpectrumState): void {
    this.glow.clear();
    const moods = this.targetMoods(state);

    state.emitters.forEach((emitter, index) => {
      const center = this.cellCenter(emitter.column, emitter.row);
      const pulse = breathe(this.clockMs, 640, index * 2.1);
      drawGlow(
        this.glow,
        center.x,
        center.y,
        this.geo.cell * (0.4 + 0.05 * pulse),
        LIGHT_COLORS[emitter.color],
        0.28 + 0.16 * pulse,
      );
    });

    state.targets.forEach((target, index) => {
      const mood = moods.get(`${target.row},${target.column}`) ?? 'dim';
      if (mood === 'dim') {
        return; // unsatisfied stays dark on purpose
      }
      const center = this.cellCenter(target.column, target.row);
      const tint = this.wantTint(target.wants);
      if (mood === 'full') {
        const pulse = breathe(this.clockMs, 900, index * 1.3);
        drawGlow(
          this.glow,
          center.x,
          center.y,
          this.geo.cell * (0.58 + 0.08 * pulse),
          tint,
          0.38 + 0.14 * pulse,
        );
      } else {
        drawGlow(this.glow, center.x, center.y, this.geo.cell * 0.38, tint, 0.16);
      }
    });
  }

  /**
   * The beams themselves: emitted light, not painted lines. A wide outer haze
   * and a mid halo in the beam's own hue under a hot near-white core, with
   * glow pools at every lit cell along the path. The halos shimmer slowly.
   */
  private drawBeams(state: SpectrumState): void {
    this.beams.clear();
    const { segments } = traceBeams(state);

    const core = this.geo.cell * 0.07;
    segments.forEach((segment, segmentIndex) => {
      if (segment.points.length < 2) {
        return;
      }
      const hue = LIGHT_COLORS[segment.color];
      const shimmer = breathe(this.clockMs, 480, segmentIndex * 1.9);
      const passes = [
        { width: core * 4.6, color: hue, alpha: 0.1 + 0.05 * shimmer },
        { width: core * 2.2, color: mix(hue, BEAM_CORE[segment.color], 0.5), alpha: 0.3 + 0.08 * shimmer },
        { width: core, color: BEAM_CORE[segment.color], alpha: 0.95 },
      ];
      for (const pass of passes) {
        for (let index = 1; index < segment.points.length; index += 1) {
          const from = this.cellCenter(segment.points[index - 1]!.x, segment.points[index - 1]!.y);
          const to = this.cellCenter(segment.points[index]!.x, segment.points[index]!.y);
          this.beams
            .moveTo(from.x, from.y)
            .lineTo(to.x, to.y)
            .stroke({ width: pass.width, color: pass.color, alpha: pass.alpha, cap: 'round', join: 'round' });
        }
      }
      // Glow cores along the lit path: the beam pools light at every cell it crosses.
      for (const point of segment.points) {
        const at = this.cellCenter(point.x, point.y);
        drawGlow(this.beams, at.x, at.y, core * 2.2, hue, 0.24);
      }
    });
  }
}
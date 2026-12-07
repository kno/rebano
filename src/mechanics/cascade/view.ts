import { Container, Graphics, Text } from 'pixi.js';
import type { GameEvent, Move } from '../../core/types';
import { HintBar } from '../../render/hint';
import { BurstLayer } from '../../render/juice';
import { contains, LOGICAL_HEIGHT, LOGICAL_WIDTH, type Point, type Rect } from '../../render/layout';
import { easing } from '../../render/motion';
import { drawGlow, drawPlate, drawToken, mix } from '../../render/skin';
import { theme, tileColor } from '../../render/theme';
import type { MechanismView, ViewHost } from '../../render/types';
import { canDrop, lowestEmptyRow, wavelengthColor, type CascadeState } from './sim';

const HUD_BOTTOM = 200;
const BOTTOM_MARGIN = 90;
const HINT_HEIGHT = 60;
const BOARD_MARGIN = 28;
const PREVIEW_TOP = HUD_BOTTOM + 30;
const PREVIEW_HEIGHT = 92;
const BOARD_GAP = 30;

const CURRENT_SIZE = 72;
const NEXT_SIZE = 50;
const PREVIEW_GAP = 56;

/** How long a fusion flash burns at the merge point, in ms. */
const FLASH_MS = 420;
/** Ceiling on simultaneous flashes, so a long chain cannot stack unbounded. */
const MAX_FLASHES = 24;

/** Fall time from above the column to the resting cell, in ms. */
const DROP_FALL_MS = 240;
/** Brief landing squash that follows the fall, in ms. */
const DROP_SQUASH_MS = 90;
/** Merge pop: the fused prism scales up and settles, in ms. */
const POP_MS = 180;

function clamp01(t: number): number {
  return Math.max(0, Math.min(1, t));
}

/** Deterministic slow wave from the accumulated clock: no Math.random in render. */
function breathe(clockMs: number, speedMs: number, phase: number): number {
  return 0.5 + 0.5 * Math.sin(clockMs / speedMs + phase);
}

/** Stable map key for the cell an animation is bound to. */
function cellKey(row: number, column: number): string {
  return `${row}:${column}`;
}

interface PrismAnim {
  readonly kind: 'drop' | 'pop';
  readonly row: number;
  readonly column: number;
  readonly tier: number;
  /** Drop only: the y the orb falls from, above its column. */
  readonly fromY: number;
  /** The resting cell's center y; pops also rest here. */
  readonly restY: number;
  /** Milliseconds alive on the view's own clock; decays against the durations. */
  elapsed: number;
}

function animDuration(anim: PrismAnim): number {
  return anim.kind === 'drop' ? DROP_FALL_MS + DROP_SQUASH_MS : POP_MS;
}

interface MergeFlash {
  readonly x: number;
  readonly y: number;
  readonly color: number;
  life: number;
  readonly maxLife: number;
}

interface Geometry {
  readonly cell: number;
  readonly boardX: number;
  readonly boardY: number;
  /** Vertical center of the queue strip, and the two queued-prism centers. */
  readonly previewY: number;
  readonly currentX: number;
  readonly nextX: number;
}

/** Screen projection of a fusion cascade: tap a column, the prism drops in. */
export class CascadeView implements MechanismView<CascadeState> {
  readonly container = new Container();

  private readonly boardGraphic = new Graphics();
  private readonly glowLayer = new Graphics();
  private readonly animLayer = new Graphics();
  private readonly bursts = new BurstLayer();
  private readonly hint = new HintBar();

  /** Accumulated tick time, the only clock the idle shimmer may use. */
  private clockMs = 0;
  /** Live fusion flashes; pure view data, the sim never learns they exist. */
  private readonly flashes: MergeFlash[] = [];
  /**
   * Live drop-falls and merge pops, keyed by cell so rapid drops animate
   * concurrently. Pure view data decayed on the accumulated clock.
   */
  private readonly anims = new Map<string, PrismAnim>();

  private readonly nowLabel: Text;
  private readonly nextLabel: Text;

  private state: CascadeState | null = null;
  private geo: Geometry = {
    cell: 100,
    boardX: 0,
    boardY: 600,
    previewY: 0,
    currentX: 0,
    nextX: 0,
  };
  private hits: { readonly rect: Rect; readonly column: number }[] = [];

  constructor(private readonly host: ViewHost) {
    const labelStyle = {
      fontFamily: theme.font,
      fontSize: theme.type.xs,
      fontWeight: '700' as const,
      fill: theme.inkMuted,
      padding: theme.textPadding,
    };
    this.nowLabel = new Text({ text: 'NOW', style: labelStyle });
    this.nextLabel = new Text({ text: 'NEXT', style: labelStyle });
    this.nowLabel.anchor.set(0.5, 1);
    this.nextLabel.anchor.set(0.5, 1);

    // Order matters: the prism bodies under the light they emit, then the
    // orbs in flight, then sparks.
    this.container.addChild(
      this.boardGraphic,
      this.glowLayer,
      this.animLayer,
      this.bursts.container,
      this.nowLabel,
      this.nextLabel,
      this.hint.container,
    );
    for (const child of this.container.children) {
      child.eventMode = 'none';
    }
  }

  sync(state: CascadeState, events: readonly GameEvent[]): void {
    // The prism that is about to drop is the queue's front *before* the move;
    // the `dropped` event carries only the column, so the tier is remembered
    // from the previous sync.
    const previous = this.state;
    this.state = state;
    this.geo = this.computeGeometry(state);
    this.hint.place(this.geo.boardY + state.height * this.geo.cell + 26);
    this.hint.set('Tap a column — equal wavelengths fuse');

    // Gravity compaction moves existing orbs when a fusion opens space below;
    // those orbs must fall too, not teleport. Spawned before the event loop so
    // a fresh drop or pop on the same cell still wins.
    this.spawnDisplacementAnims(previous, state);

    for (const event of events) {
      if (event.type === 'dropped') {
        this.startDropAnim(previous, Number(event.column));
      } else if (event.type === 'merged') {
        const row = Number(event.row);
        const column = Number(event.column);
        const tier = Number(event.tier);
        const cascade = Number(event.cascade);
        const anchor = this.cellCenter(row, column);
        // Every fusion sparks; later links of a chain burn brighter.
        const hue = tileColor[wavelengthColor(tier)];
        this.bursts.spawn(anchor.x, anchor.y, hue, 10 + 8 * Math.min(cascade, 6));
        // A brief glow burst at the merge point, on the view's own clock.
        this.flashes.push({ x: anchor.x, y: anchor.y, color: hue, life: FLASH_MS, maxLife: FLASH_MS });
        if (this.flashes.length > MAX_FLASHES) {
          this.flashes.shift();
        }
        this.startPopAnim(row, column, tier);
        this.host.shake(2 + cascade);
      } else if (event.type === 'solved') {
        const boardHeight = state.height * this.geo.cell;
        this.bursts.spawn(
          LOGICAL_WIDTH / 2,
          this.geo.boardY + boardHeight / 2,
          theme.success,
          26,
        );
        this.flashes.push({
          x: LOGICAL_WIDTH / 2,
          y: this.geo.boardY + boardHeight / 2,
          color: theme.success,
          life: FLASH_MS,
          maxLife: FLASH_MS,
        });
      }
    }

    // Register animations before the static redraw so the moving orb is never
    // drawn twice — once at rest, once in flight.
    this.redraw();
    this.drawAnimLayer();
  }

  tick(dtMs: number): void {
    this.bursts.update(dtMs);
    const state = this.state;
    if (!state) {
      return;
    }
    this.clockMs += dtMs;
    for (let index = this.flashes.length - 1; index >= 0; index -= 1) {
      const flash = this.flashes[index]!;
      flash.life -= dtMs;
      if (flash.life <= 0) {
        this.flashes.splice(index, 1);
      }
    }
    // Drop-falls and merge pops decay on the same clock; when one finishes,
    // the static board redraws so the resting prism returns.
    let animFinished = false;
    for (const [key, anim] of this.anims) {
      anim.elapsed += dtMs;
      if (anim.elapsed >= animDuration(anim)) {
        this.anims.delete(key);
        animFinished = true;
      }
    }
    if (animFinished) {
      this.redraw();
    }
    // Idle life: every prism breathes in its own hue, the queue shimmers and
    // fusion flashes decay — all pure functions of the accumulated clock.
    this.drawGlowLayer(state);
    this.drawAnimLayer();
  }

  handlePointer(point: Point): void {
    const state = this.state;
    if (!state) {
      return;
    }

    for (const hit of this.hits) {
      if (!contains(hit.rect, point)) {
        continue;
      }

      if (canDrop(state, hit.column)) {
        const move: Move = { kind: 'drop', column: hit.column };
        this.host.play(move);
        return;
      }

      // The shared illegal-action feedback: the sim decides, this only reacts.
      this.host.shake(4);
      this.bursts.spawn(point.x, point.y, theme.danger, 8);
      return;
    }
  }

  destroy(): void {
    this.bursts.destroy();
    this.container.destroy({ children: true });
  }

  private computeGeometry(state: CascadeState): Geometry {
    const availableHeight =
      LOGICAL_HEIGHT -
      BOTTOM_MARGIN -
      HINT_HEIGHT -
      PREVIEW_TOP -
      PREVIEW_HEIGHT -
      BOARD_GAP;
    const cell = Math.min(
      (LOGICAL_WIDTH - BOARD_MARGIN * 2) / state.width,
      availableHeight / state.height,
    );
    const boardWidth = cell * state.width;
    const boardHeight = cell * state.height;

    return {
      cell,
      boardX: (LOGICAL_WIDTH - boardWidth) / 2,
      boardY:
        PREVIEW_TOP +
        PREVIEW_HEIGHT +
        BOARD_GAP +
        (availableHeight - boardHeight) / 2,
      previewY: PREVIEW_TOP + PREVIEW_HEIGHT / 2,
      currentX: LOGICAL_WIDTH / 2 - PREVIEW_GAP / 2 - CURRENT_SIZE / 2,
      nextX: LOGICAL_WIDTH / 2 + PREVIEW_GAP / 2 + NEXT_SIZE / 2,
    };
  }

  private cellCenter(row: number, column: number): Point {
    return {
      x: this.geo.boardX + (column + 0.5) * this.geo.cell,
      y: this.geo.boardY + (row + 0.5) * this.geo.cell,
    };
  }

  private prismSize(tier: number): number {
    // Higher wavelengths glow larger, but never spill out of their cell.
    return this.geo.cell * Math.min(0.94, 0.6 + 0.06 * tier);
  }

  private drawPrism(
    graphics: Graphics,
    centerX: number,
    centerY: number,
    size: number,
    tier: number,
  ): void {
    this.drawPrismScaled(graphics, centerX, centerY, size, tier, 1, 1);
  }

  /**
   * The same prism body, scaled for animations. The vertical scale anchors at
   * the cell's bottom edge, so a squash reads as the orb pressing into the
   * prism below it rather than sinking through the floor.
   */
  private drawPrismScaled(
    graphics: Graphics,
    centerX: number,
    centerY: number,
    size: number,
    tier: number,
    scaleX: number,
    scaleY: number,
  ): void {
    const color = tileColor[wavelengthColor(tier)];
    const width = size * scaleX;
    const height = size * scaleY;
    const x = centerX - width / 2;
    const y = centerY + size / 2 - height;

    // A soft halo in the prism's own hue, so the token reads as light rather
    // than as plastic.
    drawGlow(graphics, centerX, y + height / 2, Math.max(width, height) * 0.74, color, 0.32);

    drawToken(graphics, { x, y, width, height }, Math.max(6, Math.min(width, height) * 0.3), color, {
      gloss: 0.9,
    });

    // The liquid core: brighter light pooled just below the specular dot, so
    // the body reads as light held inside glass rather than as flat paint.
    drawGlow(
      graphics,
      centerX,
      y + height * 0.58,
      Math.min(width, height) * 0.3,
      mix(color, theme.glow, 0.45),
      0.3,
    );
  }

  /**
   * Where a dropped orb comes to rest, in the post-move grid. The event only
   * names the column, so the landing cell is reconstructed from the
   * pre-move state (the lowest empty cell); if a fusion or later gravity
   * moved the orb, the nearest cell below that still holds its wavelength
   * wins. Returns -1 when no such cell exists.
   */
  private droppedCellRow(previous: CascadeState | null, column: number): { row: number; tier: number } {
    const state = this.state!;
    const tier = previous ? previous.current : state.current;
    const landing = previous ? lowestEmptyRow(previous, column) : -1;
    if (landing === -1 || state.grid[landing]![column] !== tier) {
      // The orb fused away or was pulled lower by gravity: scan below the
      // landing cell for the closest cell that still holds its wavelength.
      for (let row = landing + 1; row < state.height; row += 1) {
        if (state.grid[row]![column] === tier) {
          return { row, tier };
        }
      }
      return { row: -1, tier };
    }
    return { row: landing, tier };
  }

  /**
   * When a fusion opens space below, gravity compaction moves the orbs above
   * down. They must fall, not teleport: each column's stack is compared
   * position-by-position from the bottom, and a same-tier orb whose row
   * changed gets a fall from its old centre to its new one.
   */
  private spawnDisplacementAnims(previous: CascadeState | null, state: CascadeState): void {
    if (!previous) {
      return;
    }
    for (let column = 0; column < state.width; column += 1) {
      const before: { readonly row: number; readonly tier: number }[] = [];
      const after: { readonly row: number; readonly tier: number }[] = [];
      for (let row = state.height - 1; row >= 0; row -= 1) {
        const prevTier = previous.grid[row]![column]!;
        if (prevTier !== null) {
          before.push({ row, tier: prevTier });
        }
        const currTier = state.grid[row]![column]!;
        if (currTier !== null) {
          after.push({ row, tier: currTier });
        }
      }
      for (let index = 0; index < Math.min(before.length, after.length); index += 1) {
        const from = before[index]!;
        const to = after[index]!;
        if (from.tier !== to.tier || from.row === to.row) {
          continue;
        }
        const key = cellKey(to.row, column);
        if (this.anims.has(key)) {
          continue;
        }
        this.anims.set(key, {
          kind: 'drop',
          row: to.row,
          column,
          tier: to.tier,
          fromY: this.cellCenter(from.row, column).y,
          restY: this.cellCenter(to.row, column).y,
          elapsed: 0,
        });
      }
    }
  }

  /** Register the fall of a freshly dropped orb: gravity ease-in, then squash. */
  private startDropAnim(previous: CascadeState | null, column: number): void {
    const state = this.state;
    if (!state || column < 0 || column >= state.width) {
      return;
    }
    const { row, tier } = this.droppedCellRow(previous, column);
    if (row === -1) {
      return;
    }
    const center = this.cellCenter(row, column);
    this.anims.set(cellKey(row, column), {
      kind: 'drop',
      row,
      column,
      tier,
      fromY: this.geo.boardY - this.geo.cell,
      restY: center.y,
      elapsed: 0,
    });
  }

  /**
   * Register the pop of a fused prism. The event's cell is where the fusion
   * happened, but gravity may have pulled the fused prism lower afterwards;
   * fall back to the lowest cell of the column holding the fused wavelength.
   */
  private startPopAnim(row: number, column: number, tier: number): void {
    const state = this.state;
    if (!state) {
      return;
    }
    let popRow = row;
    if (state.grid[row]![column] !== tier) {
      let found = -1;
      for (let scan = state.height - 1; scan >= 0; scan -= 1) {
        if (state.grid[scan]![column] === tier) {
          found = scan;
          break;
        }
      }
      if (found === -1) {
        return;
      }
      popRow = found;
    }
    const center = this.cellCenter(popRow, column);
    this.anims.set(cellKey(popRow, column), {
      kind: 'pop',
      row: popRow,
      column,
      tier,
      fromY: center.y,
      restY: center.y,
      elapsed: 0,
    });
  }

  /**
   * The orbs in flight: dropping prisms interpolated from above the column
   * (ease-in for the gravity feel, glow ramping up as they near the landing)
   * with a brief bottom-anchored squash, and fused prisms popping up and
   * settling. Pure functions of each animation's elapsed time.
   */
  private drawAnimLayer(): void {
    this.animLayer.clear();
    for (const anim of this.anims.values()) {
      const center = this.cellCenter(anim.row, anim.column);
      const size = this.prismSize(anim.tier);
      if (anim.kind === 'drop') {
        const fallT = clamp01(anim.elapsed / DROP_FALL_MS);
        const y = anim.fromY + (anim.restY - anim.fromY) * easing.in(fallT);
        let scaleX = 1;
        let scaleY = 1;
        if (anim.elapsed > DROP_FALL_MS) {
          const squashT = clamp01((anim.elapsed - DROP_FALL_MS) / DROP_SQUASH_MS);
          const dip = Math.sin(Math.PI * squashT);
          scaleY = 1 - 0.3 * dip;
          scaleX = 1 + 0.22 * dip;
        }
        // The existing glow treatment, brightening as the orb nears landing.
        drawGlow(
          this.animLayer,
          center.x,
          y,
          size * 0.8,
          tileColor[wavelengthColor(anim.tier)],
          0.18 + 0.2 * fallT,
        );
        this.drawPrismScaled(this.animLayer, center.x, y, size, anim.tier, scaleX, scaleY);
      } else {
        const t = clamp01(anim.elapsed / POP_MS);
        const scale = 1 + 0.45 * Math.sin(Math.PI * easing.out(t));
        this.drawPrismScaled(this.animLayer, center.x, center.y, size, anim.tier, scale, scale);
      }
    }
  }

  /**
   * The idle light layer, redrawn every tick: each prism breathes in its own
   * hue (higher wavelengths burn steadier and stronger), the queued prism
   * shimmers under its accent ring, and fusion flashes flare and decay.
   * Everything is a function of the accumulated clock, so the same frame
   * always draws the same pixels.
   */
  private drawGlowLayer(state: CascadeState): void {
    this.glowLayer.clear();
    const { cell } = this.geo;

    for (let row = 0; row < state.height; row += 1) {
      for (let column = 0; column < state.width; column += 1) {
        const tier = state.grid[row]![column]!;
        if (tier === null) {
          continue;
        }
        // An orb in flight carries its own glow on the animation layer; the
        // resting breath would smear it across the board.
        if (this.anims.get(cellKey(row, column))?.kind === 'drop') {
          continue;
        }
        const center = this.cellCenter(row, column);
        // A per-cell phase spreads the breaths so the board shimmers, not pulses.
        const phase = row * 2.4 + column * 1.7 + tier;
        const pulse = breathe(this.clockMs, 920 - tier * 60, phase);
        drawGlow(
          this.glowLayer,
          center.x,
          center.y,
          cell * (0.46 + 0.07 * pulse),
          tileColor[wavelengthColor(tier)],
          0.08 + 0.028 * tier + 0.05 * pulse,
        );
      }
    }

    // The prism about to drop breathes a little harder: it is the live one.
    const currentPulse = breathe(this.clockMs, 560, 0.6);
    drawGlow(
      this.glowLayer,
      this.geo.currentX,
      this.geo.previewY,
      CURRENT_SIZE * (0.72 + 0.08 * currentPulse),
      tileColor[wavelengthColor(state.current)],
      0.2 + 0.12 * currentPulse,
    );

    for (const flash of this.flashes) {
      const remaining = Math.max(0, flash.life / flash.maxLife);
      // Flare wide and bright the instant it lands, then fade and tighten.
      drawGlow(
        this.glowLayer,
        flash.x,
        flash.y,
        cell * (0.5 + 0.8 * (1 - remaining)),
        flash.color,
        0.6 * remaining,
      );
      this.glowLayer
        .circle(flash.x, flash.y, cell * 0.2 * remaining)
        .fill({ color: theme.glow, alpha: 0.7 * remaining });
    }
  }

  private redraw(): void {
    this.boardGraphic.clear();
    this.hits = [];

    const state = this.state;
    if (!state) {
      return;
    }

    const { cell, boardX, boardY } = this.geo;
    const boardWidth = cell * state.width;
    const boardHeight = cell * state.height;

    drawPlate(
      this.boardGraphic,
      { x: boardX - 14, y: boardY - 14, width: boardWidth + 28, height: boardHeight + 28 },
      28,
      { glass: true },
    );

    // The queue tray: the same glass as the board, so the preview reads as
    // part of one instrument, rim-lit like everything else.
    drawPlate(
      this.boardGraphic,
      { x: boardX - 14, y: PREVIEW_TOP + 2, width: boardWidth + 28, height: PREVIEW_HEIGHT - 4 },
      22,
      { glass: true },
    );

    // One generous hit column per grid column, reaching up into the preview
    // strip so a tap never has to be precise.
    for (let column = 0; column < state.width; column += 1) {
      this.hits.push({
        rect: {
          x: boardX + column * cell,
          y: PREVIEW_TOP,
          width: cell,
          height: boardY + boardHeight - PREVIEW_TOP,
        },
        column,
      });
    }

    for (let row = 0; row < state.height; row += 1) {
      for (let column = 0; column < state.width; column += 1) {
        const tier = state.grid[row]![column]!;
        if (tier === null) {
          continue;
        }
        // Cells with a live animation are drawn on the animation layer instead,
        // so the orb is never both at rest and in flight.
        if (this.anims.has(cellKey(row, column))) {
          continue;
        }
        const center = this.cellCenter(row, column);
        this.drawPrism(this.boardGraphic, center.x, center.y, this.prismSize(tier), tier);
      }
    }

    // The queued prisms above the board: the one about to drop wears an
    // accent ring, the one behind it waits quietly.
    const { previewY, currentX, nextX } = this.geo;

    this.drawPrism(this.boardGraphic, currentX, previewY, CURRENT_SIZE, state.current);
    this.boardGraphic
      .roundRect(
        currentX - CURRENT_SIZE / 2 - 5,
        previewY - CURRENT_SIZE / 2 - 5,
        CURRENT_SIZE + 10,
        CURRENT_SIZE + 10,
        CURRENT_SIZE * 0.36,
      )
      .stroke({ width: 4, color: theme.accent, alpha: 0.9, alignment: 0 });
    this.drawPrism(this.boardGraphic, nextX, previewY, NEXT_SIZE, state.next);

    this.nowLabel.position.set(currentX, PREVIEW_TOP - 8);
    this.nextLabel.position.set(nextX, PREVIEW_TOP - 8);
  }
}
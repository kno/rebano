import { Container, Graphics, Text } from 'pixi.js';
import type { GameEvent, Move } from '../../core/types';
import { BurstLayer } from '../../render/juice';
import { contains, LOGICAL_WIDTH, type Point, type Rect } from '../../render/layout';
import { drawPlate } from '../../render/skin';
import { shade, theme, tileColor } from '../../render/theme';
import type { MechanismView, ViewHost } from '../../render/types';
import { sendableBoxes, type AntsState } from './sim';

const HUD_BOTTOM = 200;
const BOARD_MAX_WIDTH = 680;
const BOARD_MAX_HEIGHT = 660;
const BOX_HEIGHT = 96;
const BOX_GAP = 12;
const ANT_LIFE_MS = 700;

interface Walker {
  /** Start and end of the trip, in logical coordinates. */
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  elapsed: number;
  color: number;
}

/** Screen projection of an ant colony level. */
export class AntsView implements MechanismView<AntsState> {
  readonly container = new Container();

  private readonly boardGraphic = new Graphics();
  private readonly boxGraphic = new Graphics();
  private readonly antGraphic = new Graphics();
  private readonly bursts = new BurstLayer();
  private readonly boxLabels = new Map<number, Text>();
  private readonly nestLabel: Text;
  private readonly walkers: Walker[] = [];
  private elapsedMs = 0;

  private state: AntsState | null = null;
  private cellSize = 18;
  private gridLeft = 0;
  private gridTop = HUD_BOTTOM;
  private boxRects: Rect[] = [];
  private nestRect: Rect = { x: 0, y: 0, width: 0, height: 0 };

  constructor(private readonly host: ViewHost) {
    this.nestLabel = new Text({
      text: '',
      style: {
        fontFamily: theme.font,
        fontSize: 24,
        fontWeight: '800',
        fill: theme.ink,
        padding: theme.textPadding,
      },
    });
    this.nestLabel.anchor.set(0.5, 0);

    this.container.addChild(
      this.bursts.container,
      this.boardGraphic,
      this.boxGraphic,
      this.antGraphic,
      this.nestLabel,
    );
    for (const child of this.container.children) {
      child.eventMode = 'none';
    }
  }

  sync(state: AntsState, events: readonly GameEvent[]): void {
    const firstDraw = this.state === null;
    this.state = state;
    this.computeGeometry(state);
    if (firstDraw) {
      this.nestLabel.position.set(LOGICAL_WIDTH / 2, this.nestRect.y + 12);
    }
    this.redraw();

    for (const event of events) {
      if (event.type !== 'pixel-carried') {
        continue;
      }
      const row = Number(event.row);
      const column = Number(event.column);
      const color = tileColor[String(event.color) as keyof typeof tileColor] ?? theme.ink;
      const startX = this.gridLeft + column * this.cellSize + this.cellSize / 2;
      const startY = this.gridTop + row * this.cellSize + this.cellSize / 2;

      this.walkers.push({
        fromX: startX,
        fromY: startY,
        toX: this.gridLeft - 14,
        toY: this.gridTop + state.rows * this.cellSize - this.cellSize / 2,
        elapsed: 0,
        color,
      });
      this.bursts.spawn(this.gridLeft - 14, startY, color, 3);
    }
  }

  tick(dtMs: number): void {
    this.bursts.update(dtMs);
    this.elapsedMs += dtMs;

    for (let index = this.walkers.length - 1; index >= 0; index -= 1) {
      const walker = this.walkers[index]!;
      walker.elapsed += dtMs;
      if (walker.elapsed >= ANT_LIFE_MS) {
        this.walkers.splice(index, 1);
      }
    }
    this.drawWalkers();
  }

  handlePointer(point: Point): void {
    const state = this.state;
    if (!state) {
      return;
    }

    for (let index = 0; index < this.boxRects.length; index += 1) {
      if (!contains(this.boxRects[index]!, point)) {
        continue;
      }
      if (!sendableBoxes(state).includes(index)) {
        this.host.shake(5);
        return;
      }
      const move: Move = { kind: 'send-squad', box: index };
      this.host.play(move);
      return;
    }
  }

  private computeGeometry(state: AntsState): void {
    this.cellSize = Math.min(BOARD_MAX_WIDTH / state.columns, BOARD_MAX_HEIGHT / state.rows);
    this.gridLeft = (LOGICAL_WIDTH - state.columns * this.cellSize) / 2;
    this.gridTop = HUD_BOTTOM + (BOARD_MAX_HEIGHT - state.rows * this.cellSize) / 2;

    const totalWidth = LOGICAL_WIDTH - 72;
    const boxWidth = (totalWidth - BOX_GAP * (state.boxes.length - 1)) / state.boxes.length;
    const originX = (LOGICAL_WIDTH - totalWidth) / 2;
    const originY = this.gridTop + state.rows * this.cellSize + 46;

    this.boxRects = state.boxes.map((_, index) => ({
      x: originX + index * (boxWidth + BOX_GAP),
      y: originY,
      width: boxWidth,
      height: BOX_HEIGHT,
    }));

    this.nestRect = {
      x: originX,
      y: originY + BOX_HEIGHT + 26,
      width: totalWidth,
      height: 46,
    };
  }

  private redraw(): void {
    this.boardGraphic.clear();
    this.boxGraphic.clear();

    const state = this.state;
    if (!state) {
      return;
    }

    this.drawPicture(state);
    this.drawHole(state);
    this.drawBoxes(state);
    this.drawNest(state);
  }

  private drawPicture(state: AntsState): void {
    const size = this.cellSize;

    for (let row = 0; row < state.rows; row += 1) {
      for (let column = 0; column < state.columns; column += 1) {
        const cell = state.grid[row]![column];
        if (cell === null || cell === undefined) {
          continue;
        }

        const x = this.gridLeft + column * size;
        const y = this.gridTop + row * size;

        // Full colour everywhere: dimming the unreachable part would smear the
        // picture. The reach is marked with a line instead.
        this.boardGraphic
          .rect(x, y, Math.ceil(size), Math.ceil(size))
          .fill(tileColor[cell]);
      }
    }

    const reachTop = this.gridTop + Math.max(0, state.rows - state.reach) * size;
    this.boardGraphic
      .rect(this.gridLeft - 6, reachTop, state.columns * size + 12, 2)
      .fill({ color: theme.accent, alpha: 0.35 });
  }

  private drawHole(state: AntsState): void {
    const size = this.cellSize;
    const y = this.gridTop + (state.rows - 1) * size;

    this.boardGraphic
      .roundRect(this.gridLeft - 26, y - size * 0.5, 22, size * 1.5, 8)
      .fill({ color: 0x05040a, alpha: 0.95 })
      .moveTo(this.gridLeft - 34, y + size * 0.25 - 9)
      .lineTo(this.gridLeft - 18, y + size * 0.25)
      .lineTo(this.gridLeft - 34, y + size * 0.25 + 9)
      .fill(theme.accent);
  }

  private drawBoxes(state: AntsState): void {
    state.boxes.forEach((box, index) => {
      const rect = this.boxRects[index]!;
      const color = tileColor[box.color];
      const usable = sendableBoxes(state).includes(index);

      drawPlate(this.boxGraphic, rect, 18, {
        fill: box.ants > 0 ? shade(color, 0.34) : theme.panel,
        alpha: 0.95,
        edge: box.ants > 0 ? shade(color, 1.15) : theme.panelEdge,
        shadow: 0.7,
      });

      this.boxGraphic
        .roundRect(rect.x + 9, rect.y + 9, rect.width - 18, 16, 8)
        .fill(usable || box.ants > 0 ? color : shade(color, 0.45));

      const label = this.boxLabels.get(index) ?? this.createBoxLabel(index);
      label.text = box.ants > 0 ? `${box.ants}` : usable ? `+${state.squadSize}` : '0';
      label.style.fill = box.ants > 0 ? theme.ink : theme.inkMuted;
      label.alpha = usable || box.ants > 0 ? 1 : 0.6;
      label.position.set(rect.x + rect.width / 2, rect.y + 34);
    });
  }

  private drawNest(state: AntsState): void {
    const rect = this.nestRect;
    drawPlate(this.boxGraphic, rect, 14, { fill: theme.panel, alpha: 0.9, shadow: 0.5 });
    this.nestLabel.text =
      state.reserve > 0 ? `NEST · ${state.reserve} ANTS LEFT` : 'NEST · EMPTY';
    this.nestLabel.style.fill = state.reserve > 0 ? theme.ink : theme.danger;
    this.nestLabel.position.set(LOGICAL_WIDTH / 2, rect.y + 11);
  }

  /** Ants seen walking a pixel to the hole: three dots and a wiggle. */
  private drawWalkers(): void {
    this.antGraphic.clear();
    const state = this.state;
    if (!state) {
      return;
    }

    // Ambient colony: a few ants always patrolling the nest, so the screen is
    // never still and the nest reads as a nest.
    if (state.reserve > 0) {
      const rect = this.nestRect;
      const count = Math.min(6, 2 + Math.floor(state.reserve / 60));
      for (let index = 0; index < count; index += 1) {
        const phase = this.elapsedMs / 900 + index * 1.7;
        const x = rect.x + 24 + ((Math.sin(phase) * 0.5 + 0.5) * (rect.width - 48));
        const y = rect.y + rect.height - 12 + Math.cos(phase * 1.6) * 4;
        this.antGraphic.circle(x, y, 3.6).fill({ color: 0x3b3358, alpha: 0.95 });
        this.antGraphic.circle(x + 4, y, 2.4).fill({ color: 0x3b3358, alpha: 0.9 });
        this.antGraphic.circle(x - 4, y, 2.4).fill({ color: 0x3b3358, alpha: 0.9 });
      }
    }

    for (const walker of this.walkers) {
      const t = Math.min(1, walker.elapsed / ANT_LIFE_MS);
      const eased = t * t * (3 - 2 * t);
      const x = walker.fromX + (walker.toX - walker.fromX) * eased;
      const baseY = walker.fromY + (walker.toY - walker.fromY) * eased;
      const y = baseY + Math.sin(t * Math.PI * 6) * 2.5;

      this.antGraphic.circle(x, y, 3.4).fill({ color: 0x120e1c, alpha: 0.95 });
      this.antGraphic.circle(x + 4, y, 2.3).fill({ color: 0x120e1c, alpha: 0.85 });
      this.antGraphic.circle(x - 4, y, 2.3).fill({ color: 0x120e1c, alpha: 0.85 });
      this.antGraphic.circle(x + 4.5, y - 2.4, 1.6).fill({ color: walker.color, alpha: 0.95 });
    }
  }

  private createBoxLabel(index: number): Text {
    const label = new Text({
      text: '',
      style: {
        fontFamily: theme.font,
        fontSize: 26,
        fontWeight: '800',
        fill: theme.ink,
        padding: theme.textPadding,
      },
    });
    label.anchor.set(0.5, 0);
    this.boxLabels.set(index, label);
    this.container.addChild(label);
    return label;
  }

  destroy(): void {
    this.boxLabels.clear();
    this.walkers.length = 0;
    this.bursts.destroy();
    this.container.destroy({ children: true });
  }
}

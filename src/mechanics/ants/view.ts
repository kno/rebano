import { Container, Graphics, Text } from 'pixi.js';
import type { GameEvent, Move } from '../../core/types';
import { BurstLayer } from '../../render/juice';
import { contains, LOGICAL_WIDTH, type Point, type Rect } from '../../render/layout';
import { drawPlate } from '../../render/skin';
import { shade, theme, tileColor } from '../../render/theme';
import type { MechanismView, ViewHost } from '../../render/types';
import { antsInReserve, usableBoxes, type AntsState } from './sim';

const HUD_BOTTOM = 200;
const BOARD_MAX_WIDTH = 680;
const BOARD_MAX_HEIGHT = 600;
const BOX_HEIGHT = 78;
const BOX_STACK = 18;
const BOX_GAP = 12;
const WALK_MS = 760;

interface Walker {
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  elapsed: number;
  color: number;
  carrying: boolean;
}

/** Screen projection of an ant colony level. */
export class AntsView implements MechanismView<AntsState> {
  readonly container = new Container();

  private readonly boardGraphic = new Graphics();
  private readonly boxGraphic = new Graphics();
  private readonly antGraphic = new Graphics();
  private readonly bursts = new BurstLayer();
  private readonly boxLabels = new Map<number, Text>();
  private readonly pendingLabels = new Map<number, Text>();
  private readonly nestLabel: Text;
  private readonly walkers: Walker[] = [];

  private state: AntsState | null = null;
  private cellSize = 16;
  private gridLeft = 0;
  private gridTop = HUD_BOTTOM;
  private boxRects: Rect[] = [];
  private elapsedMs = 0;

  constructor(private readonly host: ViewHost) {
    this.nestLabel = new Text({
      text: '',
      style: {
        fontFamily: theme.font,
        fontSize: 22,
        fontWeight: '800',
        fill: theme.inkMuted,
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
    const first = this.state === null;
    this.state = state;
    this.computeGeometry(state);
    if (first) {
      this.nestLabel.position.set(LOGICAL_WIDTH / 2, this.boxRects[0]!.y + BOX_HEIGHT + 96);
    }
    this.redraw();

    for (const event of events) {
      if (event.type === 'box-opened') {
        this.spawnFromBox(Number(event.box), Number(event.count));
      }
      if (event.type === 'pixel-carried') {
        this.spawnCarry(Number(event.row), Number(event.column), String(event.color));
      }
    }
  }

  tick(dtMs: number): void {
    this.bursts.update(dtMs);
    this.elapsedMs += dtMs;

    for (let index = this.walkers.length - 1; index >= 0; index -= 1) {
      const walker = this.walkers[index]!;
      walker.elapsed += dtMs;
      if (walker.elapsed >= WALK_MS) {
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
      if (!usableBoxes(state).includes(index)) {
        this.host.shake(5);
        return;
      }
      const move: Move = { kind: 'open-box', box: index };
      this.host.play(move);
      return;
    }
  }

  /** Ants pouring out of the box towards the picture. */
  private spawnFromBox(boxIndex: number, count: number): void {
    const rect = this.boxRects[boxIndex];
    const state = this.state;
    if (!rect || !state) {
      return;
    }

    const box = state.boxes[boxIndex];
    const color = tileColor[box?.color ?? 'sky'] ?? theme.ink;
    const ants = Math.min(14, Math.max(4, Math.round(count / 3)));

    for (let index = 0; index < ants; index += 1) {
      const spread = (index / Math.max(1, ants - 1) - 0.5) * rect.width * 0.7;
      this.walkers.push({
        fromX: rect.x + rect.width / 2 + spread,
        fromY: rect.y + 8,
        toX: this.gridLeft + Math.random() * state.columns * this.cellSize,
        toY: this.gridTop + Math.random() * 0.5 * state.rows * this.cellSize,
        elapsed: Math.random() * 220,
        color,
        carrying: false,
      });
    }
  }

  /** Ants carrying a pixel from the picture to the hole. */
  private spawnCarry(row: number, column: number, colorName: string): void {
    const state = this.state;
    if (!state) {
      return;
    }

    const startX = this.gridLeft + column * this.cellSize + this.cellSize / 2;
    const startY = this.gridTop + row * this.cellSize + this.cellSize / 2;
    const color = tileColor[colorName as keyof typeof tileColor] ?? theme.ink;

    this.walkers.push({
      fromX: startX,
      fromY: startY,
      toX: this.gridLeft - 18,
      toY: this.gridTop + state.rows * this.cellSize - this.cellSize / 2,
      elapsed: 0,
      color,
      carrying: true,
    });
    this.bursts.spawn(this.gridLeft - 18, startY, color, 3);
  }

  private computeGeometry(state: AntsState): void {
    this.cellSize = Math.min(BOARD_MAX_WIDTH / state.columns, BOARD_MAX_HEIGHT / state.rows);
    this.gridLeft = (LOGICAL_WIDTH - state.columns * this.cellSize) / 2;
    this.gridTop = HUD_BOTTOM + (BOARD_MAX_HEIGHT - state.rows * this.cellSize) / 2;

    const totalWidth = LOGICAL_WIDTH - 72;
    const boxWidth = (totalWidth - BOX_GAP * (state.boxes.length - 1)) / state.boxes.length;
    const originX = (LOGICAL_WIDTH - totalWidth) / 2;
    const originY = this.gridTop + state.rows * this.cellSize + 64;

    this.boxRects = state.boxes.map((_, index) => ({
      x: originX + index * (boxWidth + BOX_GAP),
      y: originY,
      width: boxWidth,
      height: BOX_HEIGHT,
    }));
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
    this.drawBoxStacks(state);
  }

  private drawPicture(state: AntsState): void {
    const size = this.cellSize;

    for (let row = 0; row < state.rows; row += 1) {
      for (let column = 0; column < state.columns; column += 1) {
        const cell = state.grid[row]![column];
        if (cell === null || cell === undefined) {
          continue;
        }

        this.boardGraphic
          .rect(this.gridLeft + column * size, this.gridTop + row * size, Math.ceil(size), Math.ceil(size))
          .fill(tileColor[cell]);
      }
    }
  }

  private drawHole(state: AntsState): void {
    const size = this.cellSize;
    const y = this.gridTop + (state.rows - 1) * size;

    this.boardGraphic
      .roundRect(this.gridLeft - 26, y - size * 0.6, 22, size * 1.6, 8)
      .fill({ color: 0x05040a, alpha: 0.95 })
      .moveTo(this.gridLeft - 34, y + size * 0.2 - 8)
      .lineTo(this.gridLeft - 18, y + size * 0.2)
      .lineTo(this.gridLeft - 34, y + size * 0.2 + 8)
      .fill(theme.accent);
  }

  /**
   * Stacks of boxes: only the top one of each colour is usable, and the ones
   * below show underneath it, waiting to be pushed up.
   */
  private drawBoxStacks(state: AntsState): void {
    const usable = usableBoxes(state);

    state.boxes.forEach((box, index) => {
      const rect = this.boxRects[index]!;
      const color = tileColor[box.color];
      const top = box.pending[0] ?? 0;
      const open = usable.includes(index) && top > 0;

      // The boxes below the top one only show their backs: no numbers, because
      // they cannot be used yet and a second figure would just be noise.
      const visible = Math.min(3, box.pending.length);
      for (let depth = visible - 1; depth >= 1; depth -= 1) {
        const y = rect.y + depth * BOX_STACK;
        drawPlate(
          this.boxGraphic,
          { x: rect.x + depth * 3, y, width: rect.width - depth * 6, height: BOX_HEIGHT },
          16,
          { fill: theme.panel, alpha: 0.9, edge: theme.panelEdge, shadow: 0.3 },
        );
        this.boxGraphic
          .roundRect(rect.x + 8 + depth * 3, y + 8, rect.width - 16 - depth * 6, 8, 4)
          .fill(shade(color, 0.5));
      }

      drawPlate(
        this.boxGraphic,
        { x: rect.x, y: rect.y, width: rect.width, height: BOX_HEIGHT },
        16,
        {
          fill: shade(color, 0.42),
          alpha: 0.98,
          edge: shade(color, 1.15),
          shadow: 0.8,
        },
      );
      this.boxGraphic
        .roundRect(rect.x + 8, rect.y + 8, rect.width - 16, 12, 6)
        .fill(color);

      const label = this.boxLabel(index);
      label.text = String(top);
      label.style.fill = theme.ink;
      label.alpha = 1;
      label.position.set(rect.x + rect.width / 2, rect.y + 24);
      label.visible = true;

      const working = this.boxLabel(index + 200);
      working.text = box.ants > 0 ? `🐜${box.ants}` : '';
      working.alpha = 0.9;
      working.position.set(rect.x + rect.width / 2, rect.y + 62);
      working.visible = box.ants > 0;

      if (!open) {
        this.boxGraphic
          .roundRect(rect.x, rect.y, rect.width, BOX_HEIGHT, 16)
          .fill({ color: theme.background, alpha: 0.45 });
      }
    });

    this.nestLabel.text = `ANTS IN BOXES · ${antsInReserve(state)}`;
    this.nestLabel.position.set(LOGICAL_WIDTH / 2, this.boxRects[0]!.y + BOX_HEIGHT + 96);
  }

  private drawWalkers(): void {
    this.antGraphic.clear();
    const state = this.state;
    if (!state) {
      return;
    }

    for (const walker of this.walkers) {
      const t = Math.min(1, walker.elapsed / WALK_MS);
      const eased = t * t * (3 - 2 * t);
      const x = walker.fromX + (walker.toX - walker.fromX) * eased;
      const baseY = walker.fromY + (walker.toY - walker.fromY) * eased;
      const y = baseY + Math.sin(t * Math.PI * 7) * 2.4;
      const fade = walker.carrying ? 1 : 1 - t * 0.55;

      this.antGraphic.circle(x, y, 3.6).fill({ color: 0x120e1c, alpha: 0.95 * fade });
      this.antGraphic.circle(x + 3.8, y, 2.4).fill({ color: 0x120e1c, alpha: 0.85 * fade });
      this.antGraphic.circle(x - 3.8, y, 2.4).fill({ color: 0x120e1c, alpha: 0.85 * fade });
      this.antGraphic.circle(x + 4.2, y - 2.6, 1.8).fill({ color: walker.color, alpha: fade });
    }
  }

  private boxLabel(key: number): Text {
    const existing = this.boxLabels.get(key);
    if (existing) {
      return existing;
    }

    const label = new Text({
      text: '',
      style: {
        fontFamily: theme.font,
        fontSize: 24,
        fontWeight: '800',
        fill: theme.ink,
        padding: theme.textPadding,
      },
    });
    label.anchor.set(0.5, 0);
    this.boxLabels.set(key, label);
    this.container.addChild(label);
    this.pendingLabels.set(key, label);
    return label;
  }

  destroy(): void {
    this.boxLabels.clear();
    this.pendingLabels.clear();
    this.walkers.length = 0;
    this.bursts.destroy();
    this.container.destroy({ children: true });
  }
}

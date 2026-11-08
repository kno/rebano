import { Container, Graphics, Text } from 'pixi.js';
import type { GameEvent, Move } from '../../core/types';
import { BurstLayer } from '../../render/juice';
import { contains, LOGICAL_WIDTH, type Point, type Rect } from '../../render/layout';
import { drawPlate, mix } from '../../render/skin';
import { shade, theme, tileColor } from '../../render/theme';
import type { MechanismView, ViewHost } from '../../render/types';
import { openableBoxes, type AntsState } from './sim';

const HUD_BOTTOM = 200;
const BOARD_MAX_WIDTH = 680;
const BOARD_MAX_HEIGHT = 700;
const BOX_HEIGHT = 104;
const BOX_GAP = 14;

/** Screen projection of an ant colony level. */
export class AntsView implements MechanismView<AntsState> {
  readonly container = new Container();

  private readonly boardGraphic = new Graphics();
  private readonly boxGraphic = new Graphics();
  private readonly bursts = new BurstLayer();
  private readonly boxLabels = new Map<number, Text>();

  private state: AntsState | null = null;
  private cellSize = 30;
  private gridLeft = 0;
  private gridTop = HUD_BOTTOM;
  private boxRects: Rect[] = [];

  constructor(private readonly host: ViewHost) {
    this.container.addChild(this.bursts.container, this.boardGraphic, this.boxGraphic);
    for (const child of this.container.children) {
      child.eventMode = 'none';
    }
  }

  sync(state: AntsState, events: readonly GameEvent[]): void {
    this.state = state;
    this.computeGeometry(state);
    this.redraw();

    for (const event of events) {
      if (event.type !== 'pixel-carried') {
        continue;
      }
      const row = Number(event.row);
      const column = Number(event.column);
      const color = tileColor[String(event.color) as keyof typeof tileColor] ?? theme.ink;
      this.bursts.spawn(
        this.gridLeft + column * this.cellSize + this.cellSize / 2,
        this.gridTop + row * this.cellSize + this.cellSize / 2,
        color,
        7,
      );
      this.bursts.spawn(this.holeAnchor().x, this.holeAnchor().y, color, 4);
    }
  }

  tick(dtMs: number): void {
    this.bursts.update(dtMs);
  }

  handlePointer(point: Point): void {
    const state = this.state;
    if (!state) {
      return;
    }

    for (let index = 0; index < this.boxRects.length; index += 1) {
      const rect = this.boxRects[index]!;
      if (!contains(rect, point)) {
        continue;
      }

      const box = state.boxes[index];
      if (!box || box.open) {
        return;
      }
      if (!openableBoxes(state).includes(index)) {
        this.host.shake(5);
        return;
      }

      const move: Move = { kind: 'open-box', box: index };
      this.host.play(move);
      return;
    }
  }

  private holeAnchor(): Point {
    return { x: this.gridLeft - 6, y: this.gridTop + this.state!.rows * this.cellSize - this.cellSize / 2 };
  }

  private computeGeometry(state: AntsState): void {
    this.cellSize = Math.min(
      BOARD_MAX_WIDTH / state.columns,
      BOARD_MAX_HEIGHT / state.rows,
    );
    this.gridLeft = (LOGICAL_WIDTH - state.columns * this.cellSize) / 2;
    this.gridTop = HUD_BOTTOM + (BOARD_MAX_HEIGHT - state.rows * this.cellSize) / 2;

    const rowWidth = state.boxes.length * ((LOGICAL_WIDTH - 80) / state.boxes.length) - BOX_GAP;
    const boxWidth = (rowWidth - BOX_GAP * (state.boxes.length - 1)) / state.boxes.length;
    const originX = (LOGICAL_WIDTH - rowWidth) / 2;
    const originY = this.gridTop + state.rows * this.cellSize + 54;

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
    this.drawBoxes(state);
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
        const fill = tileColor[cell];
        const reachable = row >= state.rows - state.reach;

        this.boardGraphic
          .rect(x + 0.5, y + 0.5, size - 1, size - 1)
          .fill(mix(shade(fill, 0.82), fill, reachable ? 0.9 : 0.55))
          .rect(x + 1, y + 1, size - 2, Math.max(2, size * 0.22))
          .fill({ color: 0xffffff, alpha: reachable ? 0.24 : 0.1 });
      }
    }
  }

  private drawHole(state: AntsState): void {
    const size = this.cellSize;
    const y = this.gridTop + (state.rows - 1) * size;
    const anchor = this.holeAnchor();

    // The side hole the ants carry the pixels to.
    this.boardGraphic
      .roundRect(this.gridLeft - 22, y + 2, 26, size - 4, 8)
      .fill({ color: 0x05040a, alpha: 0.95 });
    this.boardGraphic
      .moveTo(anchor.x - 26, anchor.y - 10)
      .lineTo(anchor.x - 8, anchor.y)
      .lineTo(anchor.x - 26, anchor.y + 10)
      .fill(theme.accent);
  }

  private drawBoxes(state: AntsState): void {
    const openable = openableBoxes(state);

    state.boxes.forEach((box, index) => {
      const rect = this.boxRects[index]!;
      const color = tileColor[box.color];
      const usable = openable.includes(index);

      drawPlate(this.boxGraphic, rect, 20, {
        fill: box.open ? shade(color, 0.42) : theme.panel,
        alpha: 0.95,
        edge: box.open ? shade(color, 1.2) : theme.panelEdge,
        shadow: 0.8,
      });

      // A stripe of the box colour, so the colour reads at a glance.
      this.boxGraphic
        .roundRect(rect.x + 10, rect.y + 10, rect.width - 20, 20, 10)
        .fill(usable || box.open ? color : shade(color, 0.45));

      const label = this.boxLabels.get(index) ?? this.createBoxLabel(index);
      label.text = box.open ? `${box.ants}` : `OPEN · ${box.ants}`;
      label.style.fill = box.open ? theme.ink : usable ? theme.ink : theme.inkMuted;
      label.alpha = usable || box.open ? 1 : 0.55;
      label.position.set(rect.x + 14, rect.y + 44);
    });
  }

  private createBoxLabel(index: number): Text {
    const label = new Text({
      text: '',
      style: { fontFamily: theme.font, fontSize: 24, fontWeight: '800', fill: theme.ink },
    });
    this.boxLabels.set(index, label);
    this.container.addChild(label);
    return label;
  }

  destroy(): void {
    this.boxLabels.clear();
    this.bursts.destroy();
    this.container.destroy({ children: true });
  }
}

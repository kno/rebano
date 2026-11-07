import { Container, Graphics, Text } from 'pixi.js';
import type { GameEvent, Move } from '../../core/types';
import { BurstLayer } from '../../render/juice';
import { contains, type Point, type Rect } from '../../render/layout';
import { LOGICAL_WIDTH } from '../../render/layout';
import { shade, theme, tileColor } from '../../render/theme';
import type { MechanismView, ViewHost } from '../../render/types';
import type { BlastState } from './sim';

const BOARD_TOP = 220;
const DOCK_Y = 768;
const BOARD_BOTTOM = DOCK_Y - 28;
const RACK_TOP = 848;
const RACK_COLUMNS = 5;
const RACK_TILE = 84;
const RACK_GAP = 12;
const TILE_GAP = 10;

interface HitTarget {
  readonly kind: 'shooter' | 'pad';
  readonly index: number;
  readonly rect: Rect;
}

/** Screen projection of a blast level. Owns no rules: it reads state, draws, asks. */
export class BlastView implements MechanismView<BlastState> {
  readonly container = new Container();

  private readonly dockGraphic = new Graphics();
  private readonly boardGraphic = new Graphics();
  private readonly rackGraphic = new Graphics();
  private readonly bursts = new BurstLayer();
  private readonly chargeTexts = new Map<number, Text>();

  private state: BlastState | null = null;
  private selected: number | null = null;
  private hits: HitTarget[] = [];
  /** Top of the column tracks, fixed from the level's opening stack height. */
  private trackTop = BOARD_TOP;

  constructor(private readonly host: ViewHost) {
    this.container.addChild(this.bursts.container, this.dockGraphic, this.boardGraphic, this.rackGraphic);
    this.dockGraphic.eventMode = 'none';
    this.boardGraphic.eventMode = 'none';
    this.rackGraphic.eventMode = 'none';
    this.bursts.container.eventMode = 'none';
  }

  private get tileSize(): number {
    const columns = this.state?.columns ?? 5;
    return Math.min(LOGICAL_WIDTH / columns - 18, 118);
  }

  private get volumeWidth(): number {
    return this.tileSize + TILE_GAP;
  }

  sync(state: BlastState, events: readonly GameEvent[]): void {
    if (this.state === null) {
      const tallest = Math.max(1, ...state.columnTiles.map((tiles) => tiles.length));
      this.trackTop = BOARD_BOTTOM - tallest * this.volumeWidth;
    }
    this.state = state;
    this.redraw();
    for (const event of events) {
      if (event.type !== 'tiles-cleared') {
        continue;
      }
      const column = Number(event.column);
      const count = Number(event.count);
      const color = tileColor[String(event.color) as keyof typeof tileColor] ?? theme.ink;
      this.bursts.spawn(this.columnCenterX(column), BOARD_BOTTOM - this.tileSize / 2, color, 16);
      for (let index = 0; index < count; index += 1) {
        this.bursts.spawn(
          this.columnCenterX(column),
          BOARD_BOTTOM - index * this.volumeWidth - this.tileSize / 2,
          color,
          6,
        );
      }
      this.host.shake(4 + count * 1.5);
    }
  }

  tick(dtMs: number): void {
    this.bursts.update(dtMs);
  }

  handlePointer(point: Point): void {
    for (const target of this.hits) {
      if (!contains(target.rect, point)) {
        continue;
      }

      if (target.kind === 'shooter') {
        if (!this.state?.shooters[target.index]) {
          return;
        }
        this.selected = this.selected === target.index ? null : target.index;
        this.redraw();
        return;
      }

      if (this.selected !== null) {
        const move: Move = { kind: 'fire', shooterIndex: this.selected, column: target.index };
        this.selected = null;
        this.host.play(move);
      }
      return;
    }
  }

  private columnCenterX(column: number): number {
    const columnWidth = LOGICAL_WIDTH / (this.state?.columns ?? 5);
    return columnWidth * column + columnWidth / 2;
  }

  private redraw(): void {
    this.hits = [];
    this.dockGraphic.clear();
    this.boardGraphic.clear();
    this.rackGraphic.clear();

    const state = this.state;
    if (!state) {
      return;
    }

    this.drawBoard(state);
    this.drawDock(state);
    this.drawRack(state);
  }

  private drawBoard(state: BlastState): void {
    const columnWidth = LOGICAL_WIDTH / state.columns;
    const size = this.tileSize;

    for (let column = 0; column < state.columns; column += 1) {
      const tiles = state.columnTiles[column]!;
      const centerX = columnWidth * column + columnWidth / 2;

      this.boardGraphic
        .roundRect(centerX - size / 2, this.trackTop, size, BOARD_BOTTOM - this.trackTop, size / 4)
        .fill({ color: theme.panel, alpha: 0.32 });

      tiles.forEach((color, stackIndex) => {
        const y = BOARD_BOTTOM - size - stackIndex * this.volumeWidth;
        const fill = tileColor[color];
        this.boardGraphic
          .roundRect(centerX - size / 2, y + 6, size, size, 22)
          .fill({ color: shade(fill, 0.55), alpha: 0.9 })
          .roundRect(centerX - size / 2, y, size, size, 22)
          .fill(fill)
          .roundRect(centerX - size / 2 + 10, y + 9, size - 20, size * 0.26, 12)
          .fill({ color: 0xffffff, alpha: 0.22 });
      });
    }
  }

  private drawDock(state: BlastState): void {
    const columnWidth = LOGICAL_WIDTH / state.columns;
    const padWidth = columnWidth - 36;
    const armed = this.selected !== null;

    for (let column = 0; column < state.columns; column += 1) {
      const centerX = columnWidth * column + columnWidth / 2;
      const rect: Rect = { x: centerX - padWidth / 2, y: DOCK_Y, width: padWidth, height: 20 };

      this.dockGraphic.roundRect(rect.x, rect.y, rect.width, rect.height, 10).fill({
        color: armed ? theme.accent : theme.panelEdge,
        alpha: armed ? 0.95 : 0.8,
      });

      this.hits.push({ kind: 'pad', index: column, rect });
    }
  }

  private drawRack(state: BlastState): void {
    const total = state.shooters.length;
    const rows = Math.max(1, Math.ceil(total / RACK_COLUMNS));
    const rackBottom = 1230;
    const rowHeight = Math.min(RACK_TILE + RACK_GAP, (rackBottom - RACK_TOP) / rows);
    const size = Math.max(44, rowHeight - RACK_GAP);
    const rackWidth = RACK_COLUMNS * size + (RACK_COLUMNS - 1) * RACK_GAP;
    const originX = (LOGICAL_WIDTH - rackWidth) / 2;
    // Anchored to the bottom so a short rack never floats mid-screen.
    const originY = rackBottom - rows * rowHeight;

    for (let index = 0; index < total; index += 1) {
      const shooter = state.shooters[index];
      const column = index % RACK_COLUMNS;
      const row = Math.floor(index / RACK_COLUMNS);
      const x = originX + column * (size + RACK_GAP);
      const y = originY + row * rowHeight;
      const label = this.chargeTexts.get(index) ?? this.createChargeText(index, size);

      if (!shooter) {
        label.visible = false;
        continue;
      }

      const fill = tileColor[shooter.color];
      const selected = this.selected === index;

      this.rackGraphic
        .roundRect(x, y + 5, size, size, 18)
        .fill({ color: shade(fill, 0.5), alpha: 0.85 })
        .roundRect(x, y, size, size, 18)
        .fill(fill);

      if (selected) {
        this.rackGraphic
          .roundRect(x - 5, y - 5, size + 10, size + 10, 22)
          .stroke({ width: 4, color: 0xffffff, alignment: 1 });
      }

      label.visible = true;
      label.text = String(shooter.charges);
      label.position.set(x + size / 2, y + size / 2);
      label.scale.set(size / RACK_TILE);

      this.hits.push({
        kind: 'shooter',
        index,
        rect: { x, y, width: size, height: size },
      });
    }
  }

  private createChargeText(index: number, size: number): Text {
    const label = new Text({
      text: '',
      style: {
        fontFamily: theme.font,
        fontSize: 34,
        fontWeight: '800',
        fill: 0x1a1428,
      },
    });
    label.anchor.set(0.5);
    label.scale.set(size / RACK_TILE);
    this.chargeTexts.set(index, label);
    this.container.addChild(label);
    return label;
  }

  destroy(): void {
    this.chargeTexts.clear();
    this.bursts.destroy();
    this.container.destroy({ children: true });
  }
}

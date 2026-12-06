import { Container, Graphics } from 'pixi.js';
import type { GameEvent, Move } from '../../core/types';
import { HintBar } from '../../render/hint';
import { BurstLayer } from '../../render/juice';
import { contains, type Point, type Rect } from '../../render/layout';
import { LOGICAL_WIDTH } from '../../render/layout';
import { drawPlate, drawToken } from '../../render/skin';
import { shade, theme, tileColor } from '../../render/theme';
import type { MechanismView, ViewHost } from '../../render/types';
import type { BlastState } from './sim';
import { findLaunchTarget } from './sim';

const BOARD_TOP = 220;
const DOCK_Y = 768;
const BOARD_BOTTOM = DOCK_Y - 28;
const RACK_TOP = 848;
const HINT_Y = 798;
const RACK_COLUMNS = 5;
const RACK_TILE = 84;
const RACK_GAP = 12;
/** Vertical offset between the stacked pieces that show a shooter's charges. */
const STACK_OFFSET = 7;
const TILE_GAP = 10;

interface HitTarget {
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
  private readonly hint = new HintBar();

  private state: BlastState | null = null;
  private hits: HitTarget[] = [];
  /** Top of the column tracks, fixed from the level's opening stack height. */
  private trackTop = BOARD_TOP;

  constructor(private readonly host: ViewHost) {
    this.container.addChild(
      this.bursts.container,
      this.dockGraphic,
      this.boardGraphic,
      this.rackGraphic,
      this.hint.container,
    );
    this.dockGraphic.eventMode = 'none';
    this.boardGraphic.eventMode = 'none';
    this.rackGraphic.eventMode = 'none';
    this.bursts.container.eventMode = 'none';
    this.hint.place(HINT_Y);
    this.hint.set('Tap a shooter — it aims at the column it clears best');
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
    const state = this.state;
    if (!state) {
      return;
    }

    for (const target of this.hits) {
      if (!contains(target.rect, point)) {
        continue;
      }

      // One tap is the whole move: the shooter aims itself at the column where
      // it breaks the most tiles. A shooter with no target is not spent, and
      // the shake plus a red flash at the tap tell the player why nothing
      // happened — the same illegal-action feedback every mechanic shares.
      if (findLaunchTarget(state, target.index) === null) {
        this.host.shake(6);
        this.bursts.spawn(point.x, point.y, theme.danger, 8);
        return;
      }

      const move: Move = { kind: 'launch', shooterIndex: target.index };
      this.host.play(move);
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
        drawToken(
          this.boardGraphic,
          { x: centerX - size / 2, y, width: size, height: size },
          22,
          tileColor[color],
        );
      });
    }
  }

  private drawDock(state: BlastState): void {
    const columnWidth = LOGICAL_WIDTH / state.columns;
    const padWidth = columnWidth - 36;

    for (let column = 0; column < state.columns; column += 1) {
      const centerX = columnWidth * column + columnWidth / 2;
      drawPlate(
        this.dockGraphic,
        { x: centerX - padWidth / 2, y: DOCK_Y, width: padWidth, height: 18 },
        9,
        { fill: theme.panelEdge, alpha: 0.85, shadow: 0 },
      );
    }
  }

  private drawRack(state: BlastState): void {
    const total = state.shooters.length;
    const rows = Math.max(1, Math.ceil(total / RACK_COLUMNS));
    const rackBottom = 1230;
    const rowHeight = Math.min(
      RACK_TILE + RACK_GAP + STACK_OFFSET * 2,
      (rackBottom - RACK_TOP) / rows,
    );
    const size = Math.max(40, rowHeight - RACK_GAP - STACK_OFFSET * 2);
    // Anchored to the bottom so a short rack never floats mid-screen.
    const originY = rackBottom - rows * rowHeight;

    for (let index = 0; index < total; index += 1) {
      const shooter = state.shooters[index];
      const column = index % RACK_COLUMNS;
      const row = Math.floor(index / RACK_COLUMNS);
      // Centre each row on its own, so a short last row does not hang left.
      const inRow = Math.min(RACK_COLUMNS, total - row * RACK_COLUMNS);
      const rowWidth = inRow * size + (inRow - 1) * RACK_GAP;
      const x = (LOGICAL_WIDTH - rowWidth) / 2 + column * (size + RACK_GAP);
      const y = originY + row * rowHeight + STACK_OFFSET * 2;

      if (!shooter) {
        continue;
      }

      // The charge count is drawn, not written: one, two or three stacked
      // pieces. The front piece is the one the player taps.
      const color = tileColor[shooter.color];
      const layers = Math.min(3, Math.max(1, shooter.charges));
      const layerHeight = size - (layers - 1) * STACK_OFFSET;

      for (let depth = 0; depth < layers; depth += 1) {
        drawToken(
          this.rackGraphic,
          { x, y: y + depth * STACK_OFFSET, width: size, height: layerHeight },
          18,
          shade(color, 1 - (layers - 1 - depth) * 0.09),
          { shadow: depth === layers - 1 },
        );
      }

      this.hits.push({
        index,
        rect: { x, y, width: size, height: size },
      });
    }
  }

  destroy(): void {
    this.bursts.destroy();
    this.container.destroy({ children: true });
  }
}

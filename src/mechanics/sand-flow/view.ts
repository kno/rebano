import { Container, Graphics, Text } from 'pixi.js';
import type { GameEvent, Move } from '../../core/types';
import { BurstLayer } from '../../render/juice';
import { contains, LOGICAL_WIDTH, type Point, type Rect } from '../../render/layout';
import { drawToken, mix } from '../../render/skin';
import { shade, theme, tileColor } from '../../render/theme';
import type { MechanismView, ViewHost } from '../../render/types';
import type { SandFlowState } from './sim';

const HUD_BOTTOM = 200;
const GRID_WIDTH = 640;
const GRID_HEIGHT = 620;
const ROCK_COLOR = 0x3a3450;
const COLLECTOR_HEIGHT = 54;

/** Screen projection of a sand flow level: dig with a finger, gravity does the rest. */
export class SandFlowView implements MechanismView<SandFlowState> {
  readonly container = new Container();

  private readonly collectorGraphic = new Graphics();
  private readonly gridGraphic = new Graphics();
  private readonly bursts = new BurstLayer();
  private readonly labels = new Map<string, Text>();
  private readonly digsText: Text;

  private state: SandFlowState | null = null;
  private cellSize = 60;
  private gridOriginX = 0;
  private gridOriginY = HUD_BOTTOM;
  private collectorY = 0;
  private barRects = new Map<string, Rect>();

  constructor(private readonly host: ViewHost) {
    this.digsText = new Text({
      text: '',
      style: { fontFamily: theme.font, fontSize: 32, fontWeight: '800', fill: theme.ink },
    });
    this.digsText.anchor.set(0.5, 0);

    this.container.addChild(
      this.bursts.container,
      this.gridGraphic,
      this.collectorGraphic,
      this.digsText,
    );
    for (const child of this.container.children) {
      child.eventMode = 'none';
    }
  }

  sync(state: SandFlowState, events: readonly GameEvent[]): void {
    this.state = state;
    this.computeGeometry(state);
    this.redraw();

    for (const event of events) {
      if (event.type !== 'grain-collected') {
        continue;
      }
      const color = String(event.color);
      const bar = this.barRects.get(color);
      if (bar) {
        this.bursts.spawn(bar.x + bar.width / 2, bar.y + bar.height / 2, tileColor[color as keyof typeof tileColor] ?? theme.ink, 10);
      }
    }
  }

  tick(dtMs: number): void {
    this.bursts.update(dtMs);
  }

  handlePointer(point: Point): void {
    this.digAt(point);
  }

  handleDrag(point: Point): void {
    this.digAt(point);
  }

  private digAt(point: Point): void {
    const state = this.state;
    if (!state) {
      return;
    }

    if (state.digsUsed >= state.digBudget) {
      this.host.shake(6);
      return;
    }

    const column = Math.floor((point.x - this.gridOriginX) / this.cellSize);
    const row = Math.floor((point.y - this.gridOriginY) / this.cellSize);
    if (column < 0 || column >= state.columns || row < 0 || row >= state.rows) {
      return;
    }

    const cell = state.grid[row]![column] ?? null;
    // Bedrock is not diggable, so a drag over it must not even try.
    if (cell !== 'rock') {
      return;
    }

    const move: Move = { kind: 'dig', column, row };
    this.host.play(move);
  }

  private computeGeometry(state: SandFlowState): void {
    this.cellSize = Math.min(GRID_WIDTH / state.columns, GRID_HEIGHT / state.rows);
    this.gridOriginX = (LOGICAL_WIDTH - this.cellSize * state.columns) / 2;
    this.gridOriginY = HUD_BOTTOM + (GRID_HEIGHT - this.cellSize * state.rows) / 2;
    this.collectorY = this.gridOriginY + this.cellSize * state.rows + 56;
  }

  private redraw(): void {
    this.gridGraphic.clear();
    this.collectorGraphic.clear();

    const state = this.state;
    if (!state) {
      return;
    }

    this.drawGrid(state);
    this.drawCollector(state);
  }

  private drawGrid(state: SandFlowState): void {
    const size = this.cellSize;
    const padding = Math.max(1, size * 0.06);

    for (let row = 0; row < state.rows; row += 1) {
      for (let column = 0; column < state.columns; column += 1) {
        const cell = state.grid[row]![column] ?? null;
        if (cell === null) {
          continue;
        }

        const x = this.gridOriginX + column * size + padding;
        const y = this.gridOriginY + row * size + padding;
        const side = size - padding * 2;

        if (cell === 'rock' || cell === 'bedrock') {
          const solid = cell === 'bedrock';
          drawToken(
            this.gridGraphic,
            { x, y, width: side, height: side },
            side * 0.22,
            solid ? 0x565070 : ROCK_COLOR,
            { shadow: false, gloss: 0.45 },
          );
          if (solid) {
            // Bedrock cannot be dug: mark it so the player never wastes a dig.
            this.gridGraphic
              .moveTo(x + side * 0.3, y + side * 0.3)
              .lineTo(x + side * 0.7, y + side * 0.7)
              .moveTo(x + side * 0.7, y + side * 0.3)
              .lineTo(x + side * 0.3, y + side * 0.7)
              .stroke({ width: 3, color: 0x3a3450, alpha: 0.9 });
          }
          continue;
        }

        if (cell === null) {
          continue;
        }

        const fill = tileColor[cell];
        this.gridGraphic
          .circle(x + side / 2, y + side * 0.58, side * 0.46)
          .fill({ color: 0x04030a, alpha: 0.3 })
          .circle(x + side / 2, y + side / 2, side * 0.46)
          .fill(mix(shade(fill, 0.78), fill, 0.6))
          .circle(x + side / 2, y + side * 0.46, side * 0.4)
          .fill(fill)
          .circle(x + side * 0.36, y + side * 0.34, side * 0.13)
          .fill({ color: 0xffffff, alpha: 0.42 });
      }
    }
  }

  private drawCollector(state: SandFlowState): void {
    const colors = Object.keys(state.targets);
    this.barRects = new Map();
    this.drawDigs(state);

    if (colors.length === 0) {
      return;
    }

    const gap = 14;
    const barWidth = (GRID_WIDTH - gap * (colors.length - 1)) / colors.length;
    const originX = (LOGICAL_WIDTH - GRID_WIDTH) / 2;

    colors.forEach((color, index) => {
      const rect: Rect = {
        x: originX + index * (barWidth + gap),
        y: this.collectorY,
        width: barWidth,
        height: COLLECTOR_HEIGHT,
      };
      this.barRects.set(color, rect);

      const target = state.targets[color] ?? 0;
      const done = state.collected[color] ?? 0;
      const ratio = target === 0 ? 0 : Math.min(1, done / target);
      const fill = tileColor[color as keyof typeof tileColor] ?? theme.ink;

      this.collectorGraphic
        .roundRect(rect.x, rect.y, rect.width, rect.height, 16)
        .fill({ color: theme.panel, alpha: 0.9 })
        // A faint wash of the bar's own colour, so the collector reads at a glance.
        .roundRect(rect.x, rect.y, rect.width, rect.height, 16)
        .fill({ color: fill, alpha: 0.18 })
        .roundRect(rect.x, rect.y, rect.width, rect.height, 16)
        .stroke({ width: 2, color: theme.panelEdge, alignment: 1 });

      if (ratio > 0) {
        this.collectorGraphic
          .roundRect(rect.x, rect.y, Math.max(12, rect.width * ratio), rect.height, 16)
          .fill(fill);
      }

      const label = this.labels.get(color) ?? this.createLabel(color);
      label.text = `${done}/${target}`;
      label.position.set(rect.x + rect.width / 2, rect.y + rect.height / 2);
    });
  }

  /** The dig budget is the level's real currency, so it has to be on screen. */
  private drawDigs(state: SandFlowState): void {
    const left = state.digBudget - state.digsUsed;
    this.digsText.text = `DIGS ${left} / ${state.digBudget}`;
    this.digsText.style.fill = left <= 0 ? theme.danger : theme.ink;
    this.digsText.position.set(LOGICAL_WIDTH / 2, this.collectorY + COLLECTOR_HEIGHT + 26);
  }

  private createLabel(color: string): Text {
    const label = new Text({
      text: '',
      style: { fontFamily: theme.font, fontSize: 24, fontWeight: '800', fill: theme.ink },
    });
    label.anchor.set(0.5);
    label.name = `collector-${color}`;
    this.labels.set(color, label);
    this.container.addChild(label);
    return label;
  }

  destroy(): void {
    this.labels.clear();
    this.bursts.destroy();
    this.container.destroy({ children: true });
  }
}
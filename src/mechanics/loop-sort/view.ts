import { Container, Graphics, Text } from 'pixi.js';
import type { GameEvent, Move } from '../../core/types';
import { BurstLayer } from '../../render/juice';
import { contains, LOGICAL_WIDTH, type Point, type Rect } from '../../render/layout';
import { shade, theme, tileColor } from '../../render/theme';
import type { MechanismView, ViewHost } from '../../render/types';
import { entryIndex, type LoopSortState } from './sim';

const MAX_TUBES_PER_ROW = 4;
const TUBE_WIDTH = 104;
const TUBE_GAP = 26;
const LAYER_HEIGHT = 34;
const CONVEYOR_TILE = 84;
const CONVEYOR_GAP = 14;
const HUD_BOTTOM = 200;
const BOTTOM_MARGIN = 80;

interface Geometry {
  readonly tubesTop: number;
  readonly tubeHeight: number;
  readonly columns: number;
  readonly conveyorY: number;
  readonly hintY: number;
}

/** Fewer columns per row when there are many tubes, so no row is left lopsided. */
function columnsFor(count: number): number {
  if (count <= MAX_TUBES_PER_ROW) {
    return Math.max(1, count);
  }
  return Math.min(MAX_TUBES_PER_ROW, Math.ceil(count / 2));
}

/** Screen projection of a loop sort level. */
export class LoopSortView implements MechanismView<LoopSortState> {
  readonly container = new Container();

  private readonly conveyorProgress = new Graphics();
  private readonly conveyorGraphic = new Graphics();
  private readonly tubesGraphic = new Graphics();
  private readonly hintText = new Text({
    text: '',
    style: { fontFamily: theme.font, fontSize: 22, fontWeight: '600', fill: theme.inkMuted },
  });
  private readonly bursts = new BurstLayer();

  private state: LoopSortState | null = null;
  private hits: { readonly rect: Rect; readonly tube: number }[] = [];
  private geo: Geometry = {
    tubesTop: 300,
    tubeHeight: 120,
    columns: 4,
    conveyorY: 600,
    hintY: 720,
  };

  constructor(private readonly host: ViewHost) {
    this.hintText.anchor.set(0.5, 0);
    this.hintText.position.set(LOGICAL_WIDTH / 2, this.geo.hintY);
    this.container.addChild(
      this.bursts.container,
      this.tubesGraphic,
      this.conveyorGraphic,
      this.conveyorProgress,
      this.hintText,
    );
    for (const child of this.container.children) {
      child.eventMode = 'none';
    }
  }

  sync(state: LoopSortState, events: readonly GameEvent[]): void {
    this.state = state;
    this.geo = this.computeGeometry(state);
    this.hintText.position.set(LOGICAL_WIDTH / 2, this.geo.hintY);
    this.redraw();

    for (const event of events) {
      if (event.type === 'tube-complete') {
        const tube = Number(event.tube);
        const anchor = this.tubeAnchor(tube);
        this.bursts.spawn(anchor.x, anchor.y, theme.success, 18);
        this.host.shake(5);
      }
      if (event.type === 'layer-dropped') {
        this.host.shake(3);
      }
    }
  }

  tick(_dtMs: number): void {
    this.bursts.update(_dtMs);
    this.drawConveyorProgress();
  }

  handlePointer(point: Point): void {
    for (const target of this.hits) {
      if (contains(target.rect, point)) {
        const move: Move = { kind: 'tap-tube', tube: target.tube };
        this.host.play(move);
        return;
      }
    }
  }

  /** The whole block is centred between the HUD and the bottom edge. */
  private computeGeometry(state: LoopSortState): Geometry {
    const columns = columnsFor(state.tubes.length);
    const rows = Math.ceil(state.tubes.length / columns);
    const tubeHeight = state.capacity * LAYER_HEIGHT + 18;
    const tubesHeight = rows * tubeHeight + (rows - 1) * 34;
    const groupHeight = tubesHeight + 80 + CONVEYOR_TILE + 90;
    const top = Math.max(HUD_BOTTOM + 20, (HUD_BOTTOM + 1280 - BOTTOM_MARGIN - groupHeight) / 2);

    return {
      tubesTop: top,
      tubeHeight,
      columns,
      conveyorY: top + tubesHeight + 80,
      hintY: top + tubesHeight + 80 + CONVEYOR_TILE + 34,
    };
  }

  private tubeRect(index: number): Rect {
    const columns = this.geo.columns;
    const rowWidth = columns * TUBE_WIDTH + (columns - 1) * TUBE_GAP;
    const originX = (LOGICAL_WIDTH - rowWidth) / 2;
    const column = index % columns;
    const row = Math.floor(index / columns);

    return {
      x: originX + column * (TUBE_WIDTH + TUBE_GAP),
      y: this.geo.tubesTop + row * (this.geo.tubeHeight + 34),
      width: TUBE_WIDTH,
      height: this.geo.tubeHeight,
    };
  }

  private tubeAnchor(index: number): Point {
    const rect = this.tubeRect(index);
    return { x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 };
  }

  private conveyorRect(): Rect[] {
    const state = this.state;
    const slots = state?.slots ?? 3;
    const width = slots * CONVEYOR_TILE + (slots - 1) * CONVEYOR_GAP;
    const originX = (LOGICAL_WIDTH - width) / 2;
    const rects: Rect[] = [];
    for (let slot = 0; slot < slots; slot += 1) {
      rects.push({
        x: originX + slot * (CONVEYOR_TILE + CONVEYOR_GAP),
        y: this.geo.conveyorY,
        width: CONVEYOR_TILE,
        height: CONVEYOR_TILE,
      });
    }
    return rects;
  }

  private redraw(): void {
    this.tubesGraphic.clear();
    this.conveyorGraphic.clear();
    this.hits = [];

    const state = this.state;
    if (!state) {
      return;
    }

    this.drawTubes(state);
    this.drawConveyor(state);
    this.drawHint(state);
    this.drawConveyorProgress();
  }

  private drawTubes(state: LoopSortState): void {
    state.tubes.forEach((tube, index) => {
      const rect = this.tubeRect(index);
      this.hits.push({ rect, tube: index });

      this.tubesGraphic
        .roundRect(rect.x, rect.y, rect.width, rect.height, 26)
        .fill({ color: theme.panel, alpha: 0.85 })
        .roundRect(rect.x, rect.y, rect.width, rect.height, 26)
        .stroke({ width: 3, color: theme.panelEdge, alignment: 1 });

      tube.forEach((layer, layerIndex) => {
        const fill = tileColor[layer];
        const y = rect.y + rect.height - 9 - (layerIndex + 1) * LAYER_HEIGHT;
        this.tubesGraphic
          .roundRect(rect.x + 9, y + 3, rect.width - 18, LAYER_HEIGHT - 2, 12)
          .fill({ color: shade(fill, 0.55), alpha: 0.85 })
          .roundRect(rect.x + 9, y, rect.width - 18, LAYER_HEIGHT - 2, 12)
          .fill(fill);
      });
    });
  }

  private drawConveyor(state: LoopSortState): void {
    const rects = this.conveyorRect();

    rects.forEach((rect, slot) => {
      const isCursor = slot === state.cursor;
      const isEntry = slot === entryIndex(state);

      this.conveyorGraphic
        .roundRect(rect.x, rect.y, rect.width, rect.height, 20)
        .fill({ color: theme.panel, alpha: 0.9 });

      if (isCursor) {
        this.conveyorGraphic
          .roundRect(rect.x - 4, rect.y - 4, rect.width + 8, rect.height + 8, 24)
          .stroke({ width: 4, color: theme.accent, alignment: 1 });
        // Drop-point marker.
        this.conveyorGraphic
          .moveTo(rect.x + rect.width / 2 - 14, rect.y + rect.height + 12)
          .lineTo(rect.x + rect.width / 2 + 14, rect.y + rect.height + 12)
          .lineTo(rect.x + rect.width / 2, rect.y + rect.height + 2)
          .fill(theme.accent);
      } else if (isEntry) {
        this.conveyorGraphic
          .roundRect(rect.x + 2, rect.y + 2, rect.width - 4, rect.height - 4, 18)
          .stroke({ width: 2, color: theme.panelEdge, alignment: 1 });
      }

      const item = state.conveyor[slot];
      if (item) {
        const fill = tileColor[item];
        this.conveyorGraphic
          .roundRect(rect.x + 8, rect.y + 11, rect.width - 16, rect.height - 16, 16)
          .fill({ color: shade(fill, 0.55), alpha: 0.9 })
          .roundRect(rect.x + 8, rect.y + 8, rect.width - 16, rect.height - 16, 16)
          .fill(fill);
      }
    });
  }

  private drawHint(state: LoopSortState): void {
    const held = state.conveyor[state.cursor] ?? null;
    this.hintText.text = held
      ? 'Tap a tube with room and the same colour to release it'
      : 'Tap a tube to send its top layer onto the conveyor';
  }

  /** The conveyor keeps moving on its own, so its next step needs a clock. */
  private drawConveyorProgress(): void {
    const state = this.state;
    this.conveyorProgress.clear();
    if (!state) {
      return;
    }
    const rects = this.conveyorRect();
    const first = rects[0];
    const last = rects[rects.length - 1];
    if (!first || !last) {
      return;
    }
    const width = last.x + last.width - first.x;
    const ratio = Math.max(0, Math.min(1, state.elapsedMs / state.stepMs));

    this.conveyorProgress
      .roundRect(first.x, this.geo.conveyorY - 24, width, 8, 4)
      .fill({ color: theme.panel, alpha: 0.9 })
      .roundRect(first.x, this.geo.conveyorY - 24, Math.max(8, width * ratio), 8, 4)
      .fill({ color: theme.accent, alpha: 0.9 });
  }

  destroy(): void {
    this.bursts.destroy();
    this.container.destroy({ children: true });
  }
}

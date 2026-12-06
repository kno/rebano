import { Container, Graphics } from 'pixi.js';
import type { GameEvent, Move } from '../../core/types';
import { HintBar } from '../../render/hint';
import { BurstLayer } from '../../render/juice';
import { contains, LOGICAL_WIDTH, type Point, type Rect } from '../../render/layout';
import { Tween, easing, motion } from '../../render/motion';
import { drawPlate, drawToken } from '../../render/skin';
import { theme, tileColor } from '../../render/theme';
import type { MechanismView, ViewHost } from '../../render/types';
import { poursFrom, type TubeSortState } from './sim';

const TUBE_WIDTH = 104;
const TUBE_GAP = 26;
const LAYER_HEIGHT = 34;
const ROW_GAP = 34;
const HUD_BOTTOM = 200;
const BOTTOM_MARGIN = 90;
const MAX_PER_ROW = 4;

interface Geometry {
  readonly tubesTop: number;
  readonly tubeHeight: number;
  readonly columns: number;
}

/** Fewer tubes per row when there are many, so no row is left lopsided. */
function columnsFor(count: number): number {
  if (count <= MAX_PER_ROW) {
    return Math.max(1, count);
  }
  return Math.min(MAX_PER_ROW, Math.ceil(count / 2));
}

/** Screen projection of a tube sort level: tap a tube, tap another, it pours. */
export class TubeSortView implements MechanismView<TubeSortState> {
  readonly container = new Container();

  private readonly tubesGraphic = new Graphics();
  private readonly bursts = new BurstLayer();
  private readonly hint = new HintBar();

  private state: TubeSortState | null = null;
  private selected: number | null = null;
  /** 0..1: how far the selected tube has risen, eased by the tween. */
  private lift = 0;
  private liftTween: Tween | null = null;
  private hits: { readonly rect: Rect; readonly tube: number }[] = [];
  private geo: Geometry = { tubesTop: 400, tubeHeight: 160, columns: 4 };

  constructor(private readonly host: ViewHost) {
    this.container.addChild(this.bursts.container, this.tubesGraphic, this.hint.container);
    for (const child of this.container.children) {
      child.eventMode = 'none';
    }
  }

  sync(state: TubeSortState, events: readonly GameEvent[]): void {
    this.state = state;
    this.geo = this.computeGeometry(state);
    this.hint.place(this.geo.tubesTop + this.blockHeight() + 44);
    this.redraw();

    for (const event of events) {
      if (event.type === 'tube-complete') {
        const anchor = this.tubeRect(Number(event.tube));
        this.bursts.spawn(anchor.x + anchor.width / 2, anchor.y + anchor.height / 2, theme.success, 18);
        this.host.shake(5);
      } else if (event.type === 'pour') {
        this.host.shake(2);
      }
    }
  }

  tick(dtMs: number): void {
    this.bursts.update(dtMs);
    this.liftTween?.update(dtMs);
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

      if (this.selected === null) {
        this.selected = target.tube;
        this.startLift();
        return;
      }

      if (this.selected === target.tube) {
        this.clearLift();
        this.selected = null;
        this.redraw();
        return;
      }

      const legal = poursFrom(state, this.selected).some((option) => option.to === target.tube);
      if (legal) {
        const move: Move = { kind: 'pour', from: this.selected, to: target.tube };
        this.clearLift();
        this.selected = null;
        this.host.play(move);
        return;
      }

      // Not a legal destination: the shared illegal-action feedback first
      // (shake plus a red flash where the finger landed), then the tap is
      // treated as picking a different source.
      this.host.shake(4);
      this.bursts.spawn(point.x, point.y, theme.danger, 8);
      this.selected = target.tube;
      this.startLift();
      return;
    }
  }

  /** The selected tube rises with easing instead of snapping up. */
  private startLift(): void {
    this.lift = 0;
    this.liftTween = new Tween({
      duration: motion.fast,
      easing: easing.out,
      onUpdate: (v) => {
        this.lift = v;
        this.redraw();
      },
      onComplete: () => {
        this.liftTween = null;
      },
    });
  }

  private clearLift(): void {
    this.liftTween = null;
    this.lift = 0;
  }

  private blockHeight(): number {
    const rows = Math.ceil((this.state?.tubes.length ?? 1) / this.geo.columns);
    return rows * this.geo.tubeHeight + (rows - 1) * ROW_GAP;
  }

  private computeGeometry(state: TubeSortState): Geometry {
    const columns = columnsFor(state.tubes.length);
    const tubeHeight = state.capacity * LAYER_HEIGHT + 18;
    const rows = Math.ceil(state.tubes.length / columns);
    const blockHeight = rows * tubeHeight + (rows - 1) * ROW_GAP;
    const available = 1280 - BOTTOM_MARGIN - HUD_BOTTOM;
    const top = Math.max(HUD_BOTTOM + 24, HUD_BOTTOM + (available - blockHeight) / 2);

    return { tubesTop: top, tubeHeight, columns };
  }

  private tubeRect(index: number): Rect {
    const columns = this.geo.columns;
    const rowWidth = columns * TUBE_WIDTH + (columns - 1) * TUBE_GAP;
    const originX = (LOGICAL_WIDTH - rowWidth) / 2;
    const column = index % columns;
    const row = Math.floor(index / columns);

    return {
      x: originX + column * (TUBE_WIDTH + TUBE_GAP),
      y: this.geo.tubesTop + row * (this.geo.tubeHeight + ROW_GAP),
      width: TUBE_WIDTH,
      height: this.geo.tubeHeight,
    };
  }

  private redraw(): void {
    this.tubesGraphic.clear();
    this.hits = [];

    const state = this.state;
    if (!state) {
      return;
    }

    state.tubes.forEach((tube, index) => {
      const rect = this.tubeRect(index);
      const isSelected = this.selected === index;
      // The lifted tube eases upward; the hit area stays where it was.
      const lift = isSelected ? 6 * this.lift : 0;
      this.hits.push({ rect, tube: index });

      drawPlate(this.tubesGraphic, { ...rect, y: rect.y - lift }, 26, {
        alpha: 0.9,
        edge: isSelected ? theme.accent : theme.panelEdge,
      });
      if (isSelected) {
        this.tubesGraphic
          .roundRect(rect.x, rect.y - lift, rect.width, rect.height, 26)
          .stroke({ width: 5, color: theme.accent, alignment: 1 });
      }

      tube.forEach((layer, layerIndex) => {
        const y = rect.y - lift + rect.height - 9 - (layerIndex + 1) * LAYER_HEIGHT;
        drawToken(
          this.tubesGraphic,
          { x: rect.x + 9, y, width: rect.width - 18, height: LAYER_HEIGHT - 2 },
          12,
          tileColor[layer],
          { shadow: false, gloss: 0.8 },
        );
      });

      // A lifted tube reads better with its layers nudged up.
      if (isSelected && tube.length > 0) {
        this.tubesGraphic
          .roundRect(rect.x + 9, rect.y - lift + 6, rect.width - 18, 8, 4)
          .fill({ color: theme.accent, alpha: 0.9 * this.lift });
      }
    });

    this.hint.set(
      this.selected === null ? 'Tap a tube, then tap where to pour' : 'Now tap the destination tube',
    );
  }

  destroy(): void {
    this.bursts.destroy();
    this.container.destroy({ children: true });
  }
}

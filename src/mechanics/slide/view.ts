import { Container, Graphics } from 'pixi.js';
import type { GameEvent, Move } from '../../core/types';
import { HintBar } from '../../render/hint';
import { BurstLayer } from '../../render/juice';
import { contains, LOGICAL_HEIGHT, LOGICAL_WIDTH, type Point, type Rect } from '../../render/layout';
import { drawPlate, drawToken } from '../../render/skin';
import { theme, tileColor } from '../../render/theme';
import type { MechanismView, ViewHost } from '../../render/types';
import { pieceAt, type SlideDir, type SlideState } from './sim';

/**
 * Screen projection of a prism slide level: tap a prism, it slides along its
 * axis until something stops it. Pure presentation: the view maps a tap to a
 * cell and asks the host to play the move; the simulation decides everything.
 */

const MARGIN = 40;
const HUD_BOTTOM = 200;
const BOTTOM_MARGIN = 90;
const BOARD_PAD = 26;

/** One hue per direction, so an arrow reads by its colour alone. */
const DIR_COLOR: Record<SlideDir, number> = {
  left: tileColor.sky,
  right: tileColor.teal,
  up: tileColor.violet,
  down: tileColor.amber,
};

interface Geometry {
  readonly board: Rect;
  readonly cell: number;
}

function computeGeometry(state: SlideState): Geometry {
  const availableWidth = LOGICAL_WIDTH - MARGIN * 2;
  const availableHeight = LOGICAL_HEIGHT - HUD_BOTTOM - BOTTOM_MARGIN;
  const cell = Math.max(
    8,
    Math.floor(Math.min(availableWidth / state.width, availableHeight / state.height)),
  );
  const boardWidth = state.width * cell + BOARD_PAD * 2;
  const boardHeight = state.height * cell + BOARD_PAD * 2;

  return {
    board: {
      x: (LOGICAL_WIDTH - boardWidth) / 2,
      y: HUD_BOTTOM + (availableHeight - boardHeight) / 2,
      width: boardWidth,
      height: boardHeight,
    },
    cell,
  };
}

export class SlideView implements MechanismView<SlideState> {
  readonly container = new Container();

  private readonly boardGraphic = new Graphics();
  private readonly bursts = new BurstLayer();
  private readonly hint = new HintBar();

  private state: SlideState | null = null;
  private geo: Geometry = { board: { x: 0, y: 0, width: 0, height: 0 }, cell: 40 };

  constructor(private readonly host: ViewHost) {
    this.container.addChild(this.bursts.container, this.boardGraphic, this.hint.container);
    for (const child of this.container.children) {
      child.eventMode = 'none';
    }
  }

  sync(state: SlideState, events: readonly GameEvent[]): void {
    this.state = state;
    this.geo = computeGeometry(state);
    this.hint.place(this.geo.board.y + this.geo.board.height + 36);
    this.redraw();

    for (const event of events) {
      if (event.type === 'exited') {
        const center = this.cellCenter(Number(event.row), Number(event.column));
        this.bursts.spawn(center.x, center.y, theme.accent, 16);
        this.host.shake(4);
      } else if (event.type === 'slid') {
        this.host.shake(2);
      } else if (event.type === 'solved') {
        const center = this.cellCenter(0, 0);
        this.bursts.spawn(center.x, center.y, theme.success, 24);
        this.host.shake(6);
      } else if (event.type === 'stuck') {
        const center = this.cellCenter(0, 0);
        this.bursts.spawn(center.x, center.y, theme.danger, 14);
        this.host.shake(5);
      }
    }
  }

  tick(dtMs: number): void {
    this.bursts.update(dtMs);
  }

  /**
   * A tap becomes a slide move for whatever prism sits on that cell. Whether
   * the prism is frozen is the simulation's call, never this view's.
   */
  handlePointer(point: Point): void {
    const state = this.state;
    if (!state) {
      return;
    }

    const { board, cell } = this.geo;
    if (!contains(board, point)) {
      return;
    }

    const column = Math.floor((point.x - board.x - BOARD_PAD) / cell);
    const row = Math.floor((point.y - board.y - BOARD_PAD) / cell);
    if (row < 0 || row >= state.height || column < 0 || column >= state.width) {
      return;
    }
    if (pieceAt(state, row, column) === null) {
      return;
    }

    const move: Move = { kind: 'slide', row, column };
    this.host.play(move);
  }

  private cellCenter(row: number, column: number): Point {
    return {
      x: this.geo.board.x + BOARD_PAD + column * this.geo.cell + this.geo.cell / 2,
      y: this.geo.board.y + BOARD_PAD + row * this.geo.cell + this.geo.cell / 2,
    };
  }

  private cellRect(row: number, column: number): Rect {
    return {
      x: this.geo.board.x + BOARD_PAD + column * this.geo.cell,
      y: this.geo.board.y + BOARD_PAD + row * this.geo.cell,
      width: this.geo.cell,
      height: this.geo.cell,
    };
  }

  private redraw(): void {
    this.boardGraphic.clear();

    const state = this.state;
    if (!state) {
      return;
    }

    drawPlate(this.boardGraphic, this.geo.board, 30, { glass: true });

    // Quiet cell grid, so the board reads as lanes the prisms travel along.
    for (let row = 0; row < state.height; row += 1) {
      for (let column = 0; column < state.width; column += 1) {
        const cellRect = this.cellRect(row, column);
        this.boardGraphic
          .roundRect(cellRect.x, cellRect.y, cellRect.width, cellRect.height, 4)
          .stroke({ width: 1, color: theme.panelEdge, alpha: 0.6 });
      }
    }

    state.pieces.forEach((piece) => {
      const rect = this.cellRect(piece.row, piece.column);
      const inset = Math.round(this.geo.cell * 0.1);
      const token: Rect = {
        x: rect.x + inset,
        y: rect.y + inset,
        width: rect.width - inset * 2,
        height: rect.height - inset * 2,
      };
      const color = DIR_COLOR[piece.dir];

      drawToken(this.boardGraphic, token, Math.round(this.geo.cell * 0.22), color, {
        gloss: 0.9,
      });

      // Glow rim: a second, brighter outline just inside the token edge.
      this.boardGraphic
        .roundRect(token.x + 2, token.y + 2, token.width - 4, token.height - 4, Math.round(this.geo.cell * 0.18))
        .stroke({ width: 2, color: 0xffffff, alpha: 0.35 });

      this.drawArrow(token, piece.dir);
    });

    this.hint.set('Tap a prism — it slides until something stops it');
  }

  /** A small triangle on the token, pointing where the prism will travel. */
  private drawArrow(token: Rect, dir: SlideDir): void {
    const cx = token.x + token.width / 2;
    const cy = token.y + token.height / 2;
    const unit: Record<SlideDir, [number, number]> = {
      left: [-1, 0],
      right: [1, 0],
      up: [0, -1],
      down: [0, 1],
    };
    const [ux, uy] = unit[dir];
    const size = Math.min(token.width, token.height) * 0.22;
    const ox = cx + ux * size * 0.35;
    const oy = cy + uy * size * 0.35;

    // Perpendicular offsets give the arrowhead its base.
    const px = -uy;
    const py = ux;
    const tipX = ox + ux * size;
    const tipY = oy + uy * size;
    const baseX = ox - ux * size * 0.6;
    const baseY = oy - uy * size * 0.6;

    this.boardGraphic
      .poly([
        tipX,
        tipY,
        baseX + px * size * 0.7,
        baseY + py * size * 0.7,
        baseX - px * size * 0.7,
        baseY - py * size * 0.7,
      ])
      .fill({ color: theme.shadow, alpha: 0.85 });
    this.boardGraphic
      .poly([
        tipX,
        tipY,
        baseX + px * size * 0.55,
        baseY + py * size * 0.55,
        baseX - px * size * 0.55,
        baseY - py * size * 0.55,
      ])
      .fill({ color: theme.ink, alpha: 0.9 });
  }

  destroy(): void {
    this.bursts.destroy();
    this.container.destroy({ children: true });
  }
}
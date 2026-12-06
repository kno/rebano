import { Container, Graphics, Text } from 'pixi.js';
import type { GameEvent, Move } from '../../core/types';
import { HintBar } from '../../render/hint';
import { BurstLayer } from '../../render/juice';
import { contains, LOGICAL_WIDTH, type Point, type Rect } from '../../render/layout';
import { drawPlate } from '../../render/skin';
import { shade, theme, tileColor } from '../../render/theme';
import type { MechanismView, ViewHost } from '../../render/types';
import { antsInBoxes, antsOfColor, usableStacks, type AntsState } from './sim';

const HUD_BOTTOM = 200;
const BOARD_MAX_WIDTH = 680;
const BOARD_MAX_HEIGHT = 540;
const BOX_HEIGHT = 62;
const BOX_GAP = 8;
const BOX_STEP = BOX_HEIGHT + BOX_GAP;
const VISIBLE_BOXES = 4;

interface Cell {
  readonly row: number;
  readonly column: number;
}

interface Walker {
  /** Screen-space waypoints: out of the box, to the pixel, then to the hole. */
  readonly points: { x: number; y: number }[];
  elapsed: number;
  readonly duration: number;
  readonly color: number;
}

/** Screen projection of an ant colony level. */
export class AntsView implements MechanismView<AntsState> {
  readonly container = new Container();

  private readonly boardGraphic = new Graphics();
  private readonly boxGraphic = new Graphics();
  private readonly antGraphic = new Graphics();
  private readonly bursts = new BurstLayer();
  private readonly hint = new HintBar();
  private readonly boxLabels = new Map<number, Text>();
  private readonly workerLabels = new Map<number, Text>();
  private readonly footer: Text;
  private readonly walkers: Walker[] = [];

  private state: AntsState | null = null;
  private cellSize = 15;
  private gridLeft = 0;
  private gridTop = HUD_BOTTOM;
  private stackRects: Rect[] = [];

  constructor(private readonly host: ViewHost) {
    this.footer = new Text({
      text: '',
      style: {
        fontFamily: theme.font,
        fontSize: theme.type.xs,
        fontWeight: '800',
        fill: theme.inkMuted,
        padding: theme.textPadding,
      },
    });
    this.footer.anchor.set(0.5, 0);

    this.container.addChild(
      this.bursts.container,
      this.boardGraphic,
      this.boxGraphic,
      this.antGraphic,
      this.footer,
      this.hint.container,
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
      this.footer.position.set(LOGICAL_WIDTH / 2, this.stackRects[0]!.y + VISIBLE_BOXES * BOX_STEP + 18);
    }
    this.hint.place(this.stackRects[0]!.y - 30);
    this.hint.set('Tap a crate to release its motes');
    this.redraw();

    for (const event of events) {
      if (event.type === 'box-opened') {
        this.spawnFromBox(Number(event.stack), String(event.color), Number(event.ants));
      }
      if (event.type === 'pixel-carried') {
        this.spawnCarry(Number(event.row), Number(event.column), String(event.color));
      }
    }
  }

  tick(dtMs: number): void {
    this.bursts.update(dtMs);

    for (let index = this.walkers.length - 1; index >= 0; index -= 1) {
      const walker = this.walkers[index]!;
      walker.elapsed += dtMs;
      if (walker.elapsed >= walker.duration) {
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

    for (let index = 0; index < this.stackRects.length; index += 1) {
      if (!contains(this.stackRects[index]!, point)) {
        continue;
      }
      if (!usableStacks(state).includes(index)) {
        // The shared illegal-action feedback: shake plus a red flash where
        // the finger landed.
        this.host.shake(5);
        this.bursts.spawn(point.x, point.y, theme.danger, 8);
        return;
      }
      const move: Move = { kind: 'open-box', stack: index };
      this.host.play(move);
      return;
    }
  }

  /** Ants pouring out of a freshly opened box, walking to the picture. */
  private spawnFromBox(stackIndex: number, colorName: string, count: number): void {
    const state = this.state;
    const rect = this.stackRects[stackIndex];
    if (!state || !rect) {
      return;
    }

    const color = tileColor[colorName as keyof typeof tileColor] ?? theme.ink;
    const mouthX = rect.x + rect.width / 2;
    const mouthY = rect.y + BOX_HEIGHT / 2;
    const shown = Math.min(10, Math.max(3, count));

    for (let index = 0; index < shown; index += 1) {
      const targetRow = state.rows - 1 - (index % 3);
      const targetColumn = Math.floor(((index + 0.5) / shown) * state.columns);
      const path = this.walk(
        { row: state.rows - 1, column: Math.round(((mouthX - this.gridLeft) / this.cellSize)) },
        { row: Math.max(0, targetRow), column: Math.min(state.columns - 1, targetColumn) },
      );

      this.walkers.push({
        points: [{ x: mouthX, y: mouthY }, ...path],
        elapsed: -index * 40,
        duration: 380 + path.length * 14,
        color,
      });
    }
  }

  /** An ant carrying a pixel from the picture to the hole. */
  private spawnCarry(row: number, column: number, colorName: string): void {
    const state = this.state;
    if (!state) {
      return;
    }

    const color = tileColor[colorName as keyof typeof tileColor] ?? theme.ink;
    const hole: Cell = { row: state.rows - 1, column: 0 };
    const path = this.walk({ row, column }, hole);
    const start = this.cellCentre({ row, column });

    this.walkers.push({
      points: [start, ...path],
      elapsed: -120,
      duration: 320 + path.length * 16,
      color,
    });
    this.bursts.spawn(this.cellCentre(hole).x - 18, this.cellCentre(hole).y, color, 4);
  }

  private cellCentre(cell: Cell): { x: number; y: number } {
    return {
      x: this.gridLeft + cell.column * this.cellSize + this.cellSize / 2,
      y: this.gridTop + cell.row * this.cellSize + this.cellSize / 2,
    };
  }

  /**
   * Breadth-first walk over free cells: ants cannot go through pixels, so the
   * route has to go around the picture instead of straight through it.
   */
  private walk(from: Cell, to: Cell): { x: number; y: number }[] {
    const state = this.state;
    if (!state) {
      return [];
    }

    const key = (cell: Cell): number => cell.row * state.columns + cell.column;
    const blocked = (row: number, column: number): boolean => {
      if (row < 0 || row >= state.rows || column < 0 || column >= state.columns) {
        return true;
      }
      return (state.grid[row]![column] ?? null) !== null;
    };

    // The pixel itself is occupied, so aim for a free neighbour of it.
    const goals = new Set<number>();
    for (const [row, column] of [
      [to.row - 1, to.column],
      [to.row + 1, to.column],
      [to.row, to.column - 1],
      [to.row, to.column + 1],
    ] as const) {
      if (!blocked(row, column)) {
        goals.add(row * state.columns + column);
      }
    }

    const start: Cell = blocked(from.row, from.column)
      ? { row: Math.min(state.rows - 1, from.row + 1), column: from.column }
      : from;

    const previous = new Map<number, number>();
    const queue: Cell[] = [start];
    previous.set(key(start), -1);
    let found: number | null = goals.has(key(start)) ? key(start) : null;

    while (queue.length > 0 && found === null) {
      const current = queue.shift()!;
      for (const [row, column] of [
        [current.row - 1, current.column],
        [current.row + 1, current.column],
        [current.row, current.column - 1],
        [current.row, current.column + 1],
      ] as const) {
        if (blocked(row, column)) {
          continue;
        }
        const next = row * state.columns + column;
        if (previous.has(next)) {
          continue;
        }
        previous.set(next, key(current));
        if (goals.has(next)) {
          found = next;
          break;
        }
        queue.push({ row, column });
      }
    }

    if (found === null) {
      return [this.cellCentre(start), this.cellCentre(to)];
    }

    const route: { x: number; y: number }[] = [];
    let cursor = found;
    while (cursor >= 0) {
      route.push(this.cellCentre({ row: Math.floor(cursor / state.columns), column: cursor % state.columns }));
      const parent = previous.get(cursor);
      if (parent === undefined || parent < 0) {
        break;
      }
      cursor = parent;
    }
    route.reverse();
    route.push(this.cellCentre(to));
    return route;
  }

  private computeGeometry(state: AntsState): void {
    this.cellSize = Math.min(BOARD_MAX_WIDTH / state.columns, BOARD_MAX_HEIGHT / state.rows);
    this.gridLeft = (LOGICAL_WIDTH - state.columns * this.cellSize) / 2;
    this.gridTop = HUD_BOTTOM + (BOARD_MAX_HEIGHT - state.rows * this.cellSize) / 2;

    const count = Math.max(1, state.stacks.length);
    const totalWidth = Math.min(600, LOGICAL_WIDTH - 120);
    const stackWidth = (totalWidth - BOX_GAP * (count - 1) * 4) / count;
    const originX = (LOGICAL_WIDTH - totalWidth) / 2;
    const originY = this.gridTop + state.rows * this.cellSize + 36;

    this.stackRects = state.stacks.map((_, index) => ({
      x: originX + index * (stackWidth + BOX_GAP * 4),
      y: originY,
      width: stackWidth,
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
    this.drawStacks(state);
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
          .rect(
            this.gridLeft + column * size,
            this.gridTop + row * size,
            Math.ceil(size),
            Math.ceil(size),
          )
          .fill(tileColor[cell]);
      }
    }
  }

  private drawHole(state: AntsState): void {
    const size = this.cellSize;
    const y = this.gridTop + (state.rows - 1) * size;

    this.boardGraphic
      .roundRect(this.gridLeft - 24, y - size * 0.6, 20, size * 1.6, 8)
      .fill({ color: theme.shadow, alpha: 0.95 })
      .moveTo(this.gridLeft - 32, y + size * 0.2 - 7)
      .lineTo(this.gridLeft - 18, y + size * 0.2)
      .lineTo(this.gridLeft - 32, y + size * 0.2 + 7)
      .fill(theme.accent);
  }

  /**
   * Vertical stacks: each box sits on top of the next in real space, never
   * behind it. Opening one makes it disappear and the rest climb up.
   */
  private drawStacks(state: AntsState): void {
    const usable = usableStacks(state);

    state.stacks.forEach((stack, stackIndex) => {
      const rect = this.stackRects[stackIndex]!;
      const visible = Math.min(VISIBLE_BOXES, stack.boxes.length);
      const open = usable.includes(stackIndex);

      for (let depth = visible - 1; depth >= 0; depth -= 1) {
        const box = stack.boxes[depth]!;
        const color = tileColor[box.color];
        const isOpen = depth === 0;
        const y = rect.y + depth * BOX_STEP;

        drawPlate(
          this.boxGraphic,
          { x: rect.x, y, width: rect.width, height: BOX_HEIGHT },
          14,
          {
            fill: isOpen ? shade(color, 0.42) : theme.panel,
            alpha: isOpen ? 0.98 : 0.8,
            edge: isOpen ? shade(color, 1.15) : theme.panelEdge,
            shadow: isOpen ? 0.7 : 0.2,
          },
        );

        this.boxGraphic
          .roundRect(rect.x + 7, y + 7, rect.width - 14, 10, 5)
          .fill(isOpen ? color : shade(color, 0.5));

        const label = this.boxLabel(stackIndex * 10 + depth);
        label.text = String(box.ants);
        label.style.fill = isOpen ? theme.ink : theme.inkMuted;
        label.alpha = isOpen ? 1 : 0.75;
        label.position.set(rect.x + rect.width / 2, y + 22);
        label.visible = true;
      }

      if (!open) {
        this.boxGraphic
          .roundRect(rect.x, rect.y, rect.width, BOX_HEIGHT, 14)
          .fill({ color: theme.background, alpha: 0.5 });
      }

      const working = this.workerLabel(stackIndex);
      const top = stack.boxes[0];
      const ants = top ? antsOfColor(state, top.color) : 0;
      working.text = ants > 0 ? `motes ${ants}` : '';
      working.position.set(rect.x + rect.width / 2, rect.y + VISIBLE_BOXES * BOX_STEP + 2);
      working.visible = ants > 0;
    });

    this.footer.text = `MOTES AWAITING · ${antsInBoxes(state)}`;
    this.footer.position.set(
      LOGICAL_WIDTH / 2,
      this.stackRects[0]!.y + VISIBLE_BOXES * BOX_STEP + 30,
    );
  }

  private drawWalkers(): void {
    this.antGraphic.clear();

    for (const walker of this.walkers) {
      if (walker.elapsed < 0) {
        continue;
      }
      const t = Math.min(1, walker.elapsed / walker.duration);
      const points = walker.points;
      if (points.length === 0) {
        continue;
      }

      const legs = points.length - 1;
      const travelled = t * legs;
      const leg = Math.min(legs - 1, Math.floor(travelled));
      const within = travelled - leg;
      const from = points[leg]!;
      const to = points[leg + 1]!;
      const x = from.x + (to.x - from.x) * within;
      const y = from.y + (to.y - from.y) * within + Math.sin(t * Math.PI * 8) * 2.2;

      this.antGraphic.circle(x, y, 3.4).fill({ color: theme.creature, alpha: 0.95 });
      this.antGraphic.circle(x + 3.6, y, 2.3).fill({ color: theme.creature, alpha: 0.85 });
      this.antGraphic.circle(x - 3.6, y, 2.3).fill({ color: theme.creature, alpha: 0.85 });
      // The carried mote glows: a soft halo behind the bright tip.
      this.antGraphic.circle(x + 4, y - 2.4, 6.5).fill({ color: walker.color, alpha: 0.16 });
      this.antGraphic.circle(x + 4, y - 2.4, 1.7).fill({ color: walker.color, alpha: 0.95 });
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
        fontSize: theme.type.sm,
        fontWeight: '800',
        fill: theme.ink,
        padding: theme.textPadding,
      },
    });
    label.anchor.set(0.5, 0);
    this.boxLabels.set(key, label);
    this.container.addChild(label);
    return label;
  }

  private workerLabel(key: number): Text {
    const existing = this.workerLabels.get(key);
    if (existing) {
      return existing;
    }

    const label = new Text({
      text: '',
      style: {
        fontFamily: theme.font,
        fontSize: theme.type.xs,
        fontWeight: '700',
        fill: theme.inkMuted,
        padding: theme.textPadding,
      },
    });
    label.anchor.set(0.5, 0);
    this.workerLabels.set(key, label);
    this.container.addChild(label);
    return label;
  }

  destroy(): void {
    this.boxLabels.clear();
    this.workerLabels.clear();
    this.walkers.length = 0;
    this.bursts.destroy();
    this.container.destroy({ children: true });
  }
}

import { Container, Graphics, Text } from 'pixi.js';
import type { Progress } from '../core/types';
import { LOGICAL_WIDTH, contains, type Point, type Rect } from './layout';
import { Tween, easing, motion } from './motion';
import { drawButton } from './skin';
import { theme } from './theme';

const BAR_WIDTH = 520;
const BAR_HEIGHT = 14;
const MENU_BUTTON: Rect = { x: 628, y: 40, width: 52, height: 52 };

/** Level number, active mechanic, cleared progress and a way back to the menu. */
export class Hud {
  readonly container = new Container();

  private readonly bar = new Graphics();
  private readonly menuArt = new Graphics();
  private readonly levelLabel: Text;
  private readonly mechanicLabel: Text;
  private readonly progressLabel: Text;

  /** Where the bar is heading, where it currently is, and the two tweens. */
  private targetRatio = 0;
  private displayRatio = 0;
  private ratioTween: Tween | null = null;
  private pulseTween: Tween | null = null;

  constructor() {
    this.levelLabel = this.makeText(theme.type.md, theme.inkMuted, '800');
    this.levelLabel.anchor.set(0, 0.5);
    this.levelLabel.position.set((LOGICAL_WIDTH - BAR_WIDTH) / 2, 74);

    this.mechanicLabel = this.makeText(theme.type.xl, theme.ink, '800');
    this.mechanicLabel.anchor.set(0, 0.5);
    this.mechanicLabel.position.set((LOGICAL_WIDTH - BAR_WIDTH) / 2, 120);

    this.progressLabel = this.makeText(theme.type.sm, theme.inkMuted, '700');
    this.progressLabel.anchor.set(1, 0.5);
    this.progressLabel.position.set((LOGICAL_WIDTH - BAR_WIDTH) / 2 + BAR_WIDTH, 74);

    this.container.addChild(
      this.bar,
      this.menuArt,
      this.levelLabel,
      this.mechanicLabel,
      this.progressLabel,
    );

    this.drawMenuButton();
  }

  private makeText(size: number, fill: number, weight: '600' | '700' | '800' | '900'): Text {
    return new Text({
      text: '',
      style: {
        fontFamily: theme.font,
        fontSize: size,
        fontWeight: weight,
        fill,
        padding: theme.textPadding,
      },
    });
  }

  private drawMenuButton(): void {
    drawButton(this.menuArt, MENU_BUTTON, 14, theme.panel);
    for (let line = 0; line < 3; line += 1) {
      const y = MENU_BUTTON.y + 16 + line * 10;
      this.menuArt
        .roundRect(MENU_BUTTON.x + 14, y, 24, 4, 2)
        .fill({ color: theme.inkMuted, alpha: 0.95 });
    }
  }

  hitMenu(point: Point): boolean {
    return contains(MENU_BUTTON, point);
  }

  update(dtMs: number): void {
    this.ratioTween?.update(dtMs);
    this.pulseTween?.update(dtMs);
  }

  sync(levelNumber: number, mechanicTitle: string, progress: Progress): void {
    this.levelLabel.text = `LEVEL ${levelNumber}`;
    this.mechanicLabel.text = mechanicTitle.toUpperCase();
    this.progressLabel.text = `${progress.done} / ${progress.total}`;

    const ratio = progress.total === 0 ? 0 : Math.min(1, progress.done / progress.total);
    if (ratio === this.targetRatio) {
      return;
    }
    this.targetRatio = ratio;

    const from = this.displayRatio;
    this.ratioTween = new Tween({
      duration: motion.medium,
      easing: easing.out,
      onUpdate: (v) => {
        this.displayRatio = from + (ratio - from) * v;
        this.drawBar();
      },
      onComplete: () => {
        this.ratioTween = null;
        if (this.targetRatio >= 1) {
          this.startPulse();
        }
      },
    });
  }

  /** One overshoot pop on the counter when the level completes. */
  private startPulse(): void {
    if (this.pulseTween) {
      return;
    }
    this.pulseTween = new Tween({
      duration: motion.medium,
      easing: easing.out,
      onUpdate: (v) => {
        this.progressLabel.scale.set(1 + 0.18 * Math.sin(Math.PI * v));
      },
      onComplete: () => {
        this.pulseTween = null;
        this.progressLabel.scale.set(1);
      },
    });
  }

  private drawBar(): void {
    const x = (LOGICAL_WIDTH - BAR_WIDTH) / 2;
    const y = 160;

    this.bar.clear();
    this.bar
      .roundRect(x, y, BAR_WIDTH, BAR_HEIGHT, BAR_HEIGHT / 2)
      .fill({ color: theme.panel, alpha: 0.9 });
    if (this.displayRatio > 0) {
      this.bar
        .roundRect(
          x,
          y,
          Math.max(BAR_HEIGHT, BAR_WIDTH * this.displayRatio),
          BAR_HEIGHT,
          BAR_HEIGHT / 2,
        )
        .fill(theme.accent);
    }
  }

  destroy(): void {
    this.container.destroy({ children: true });
  }
}

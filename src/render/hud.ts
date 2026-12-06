import { Container, Graphics, Text } from 'pixi.js';
import type { Progress } from '../core/types';
import { LOGICAL_WIDTH, contains, type Point, type Rect } from './layout';
import { Tween, easing, motion } from './motion';
import { drawButton } from './skin';
import { theme } from './theme';

const BAR_WIDTH = 520;
const BAR_HEIGHT = 14;
const MENU_BUTTON: Rect = { x: 628, y: 40, width: 52, height: 52 };
const MUTE_BUTTON: Rect = { x: 560, y: 40, width: 52, height: 52 };

/** Level number, active mechanic, cleared progress and a way back to the menu. */
export class Hud {
  readonly container = new Container();

  private readonly bar = new Graphics();
  private readonly menuArt = new Graphics();
  private readonly muteArt = new Graphics();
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
      this.muteArt,
      this.levelLabel,
      this.mechanicLabel,
      this.progressLabel,
    );

    this.drawMenuButton();
    this.drawMuteButton(false);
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

  hitMute(point: Point): boolean {
    return contains(MUTE_BUTTON, point);
  }

  setMuted(muted: boolean): void {
    this.drawMuteButton(muted);
  }

  private drawMuteButton(muted: boolean): void {
    this.muteArt.clear();
    drawButton(this.muteArt, MUTE_BUTTON, 14, theme.panel);

    const { x, y } = MUTE_BUTTON;
    // Speaker body and cone.
    this.muteArt.roundRect(x + 12, y + 21, 7, 10, 2).fill({ color: theme.inkMuted, alpha: 0.95 });
    this.muteArt
      .moveTo(x + 19, y + 21)
      .lineTo(x + 29, y + 13)
      .lineTo(x + 29, y + 39)
      .lineTo(x + 19, y + 31)
      .closePath()
      .fill({ color: theme.inkMuted, alpha: 0.95 });

    if (muted) {
      // A cross where the waves would be: silent, at a glance.
      this.muteArt
        .moveTo(x + 34, y + 20)
        .lineTo(x + 44, y + 32)
        .moveTo(x + 44, y + 20)
        .lineTo(x + 34, y + 32)
        .stroke({ width: 3, color: theme.danger });
      return;
    }

    // Two sound waves; each arc starts with a moveTo so the path does not
    // draw a line across the button.
    for (const radius of [7, 12]) {
      this.muteArt
        .moveTo(x + 29 + radius * Math.cos(-0.9), y + 26 + radius * Math.sin(-0.9))
        .arc(x + 29, y + 26, radius, -0.9, 0.9)
        .stroke({ width: 3, color: theme.inkMuted });
    }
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

    // A pop left over from a finished level must not animate the counter of
    // the new one.
    if (ratio < 1 && this.pulseTween) {
      this.pulseTween = null;
      this.progressLabel.scale.set(1);
    }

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

import { Container, Graphics, Text } from 'pixi.js';
import type { Progress } from '../core/types';
import { LOGICAL_WIDTH } from './layout';
import { theme } from './theme';

const BAR_WIDTH = 520;
const BAR_HEIGHT = 14;

/** Level number, active mechanic and cleared-tile progress. */
export class Hud {
  readonly container = new Container();

  private readonly bar = new Graphics();
  private readonly levelLabel: Text;
  private readonly mechanicLabel: Text;
  private readonly progressLabel: Text;

  constructor() {
    this.levelLabel = this.makeText(26, theme.inkMuted, '800');
    this.levelLabel.anchor.set(0, 0.5);
    this.levelLabel.position.set((LOGICAL_WIDTH - BAR_WIDTH) / 2, 74);

    this.mechanicLabel = this.makeText(40, theme.ink, '800');
    this.mechanicLabel.anchor.set(0, 0.5);
    this.mechanicLabel.position.set((LOGICAL_WIDTH - BAR_WIDTH) / 2, 120);

    this.progressLabel = this.makeText(24, theme.inkMuted, '700');
    this.progressLabel.anchor.set(1, 0.5);
    this.progressLabel.position.set((LOGICAL_WIDTH - BAR_WIDTH) / 2 + BAR_WIDTH, 74);

    this.container.addChild(
      this.bar,
      this.levelLabel,
      this.mechanicLabel,
      this.progressLabel,
    );
  }

  private makeText(size: number, fill: number, weight: '600' | '700' | '800' | '900'): Text {
    return new Text({
      text: '',
      style: { fontFamily: theme.font, fontSize: size, fontWeight: weight, fill },
    });
  }

  update(levelNumber: number, mechanicTitle: string, progress: Progress): void {
    this.levelLabel.text = `LEVEL ${levelNumber}`;
    this.mechanicLabel.text = mechanicTitle.toUpperCase();
    this.progressLabel.text = `${progress.done} / ${progress.total}`;

    const ratio = progress.total === 0 ? 0 : Math.min(1, progress.done / progress.total);
    const x = (LOGICAL_WIDTH - BAR_WIDTH) / 2;
    const y = 160;

    this.bar.clear();
    this.bar.roundRect(x, y, BAR_WIDTH, BAR_HEIGHT, BAR_HEIGHT / 2).fill({ color: theme.panel, alpha: 0.9 });
    if (ratio > 0) {
      this.bar
        .roundRect(x, y, Math.max(BAR_HEIGHT, BAR_WIDTH * ratio), BAR_HEIGHT, BAR_HEIGHT / 2)
        .fill(theme.accent);
    }
  }

  destroy(): void {
    this.container.destroy({ children: true });
  }
}

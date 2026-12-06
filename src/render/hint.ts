import { Container, Text } from 'pixi.js';
import { LOGICAL_WIDTH } from './layout';
import { theme } from './theme';

/**
 * The one instruction line every mechanic shares, so all three explain
 * themselves the same way. Pure presentation: views decide what it says.
 */
export class HintBar {
  readonly container = new Container();

  private readonly text = new Text({
    text: '',
    style: {
      fontFamily: theme.font,
      fontSize: theme.type.sm,
      fontWeight: '600',
      fill: theme.inkMuted,
      padding: theme.textPadding,
    },
  });

  constructor() {
    this.text.anchor.set(0.5, 0);
    this.container.addChild(this.text);
    this.container.eventMode = 'none';
  }

  /** Moves the bar to a y line, centred on the logical stage. */
  place(y: number): void {
    this.text.position.set(LOGICAL_WIDTH / 2, y);
  }

  set(message: string): void {
    if (this.text.text !== message) {
      this.text.text = message;
    }
  }
}
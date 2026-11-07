import { Container, Graphics, Text } from 'pixi.js';
import { LOGICAL_HEIGHT, LOGICAL_WIDTH } from './layout';
import { theme } from './theme';

/** End-of-level panel. Presentation only: the game decides what happens next. */
export class StatusOverlay {
  readonly container = new Container();
  private readonly title: Text;
  private readonly subtitle: Text;
  private readonly hint: Text;

  constructor() {
    const backdrop = new Graphics()
      .rect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT)
      .fill({ color: 0x08060f, alpha: 0.72 });

    const panel = new Graphics()
      .roundRect(80, 430, LOGICAL_WIDTH - 160, 380, 40)
      .fill(theme.panel)
      .roundRect(80, 430, LOGICAL_WIDTH - 160, 380, 40)
      .stroke({ width: 3, color: theme.panelEdge, alignment: 1 });

    this.title = new Text({
      text: '',
      style: { fontFamily: theme.font, fontSize: 56, fontWeight: '900', fill: theme.ink },
    });
    this.title.anchor.set(0.5);
    this.title.position.set(LOGICAL_WIDTH / 2, 520);

    this.subtitle = new Text({
      text: '',
      style: { fontFamily: theme.font, fontSize: 28, fontWeight: '600', fill: theme.inkMuted },
    });
    this.subtitle.anchor.set(0.5);
    this.subtitle.position.set(LOGICAL_WIDTH / 2, 610);

    this.hint = new Text({
      text: 'TAP TO CONTINUE',
      style: { fontFamily: theme.font, fontSize: 30, fontWeight: '800', fill: theme.accent },
    });
    this.hint.anchor.set(0.5);
    this.hint.position.set(LOGICAL_WIDTH / 2, 730);

    this.container.addChild(backdrop, panel, this.title, this.subtitle, this.hint);
    this.container.visible = false;
  }

  get isOpen(): boolean {
    return this.container.visible;
  }

  show(kind: 'won' | 'lost', subtitle: string): void {
    this.title.text = kind === 'won' ? 'CLEARED' : 'OUT OF SHOTS';
    this.title.style.fill = kind === 'won' ? theme.success : theme.danger;
    this.subtitle.text = subtitle;
    this.hint.text = kind === 'won' ? 'TAP FOR NEXT LEVEL' : 'TAP TO RETRY';
    this.container.visible = true;
  }

  hide(): void {
    this.container.visible = false;
  }

  destroy(): void {
    this.container.destroy({ children: true });
  }
}

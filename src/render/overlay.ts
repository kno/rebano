import { Container, Graphics, Text } from 'pixi.js';
import { LOGICAL_HEIGHT, LOGICAL_WIDTH, contains, type Point, type Rect } from './layout';
import { drawButton } from './skin';
import { theme } from './theme';

export type OverlayAction = 'next' | 'menu';

const PANEL: Rect = { x: 70, y: 420, width: LOGICAL_WIDTH - 140, height: 400 };
const NEXT_BUTTON: Rect = { x: 104, y: 700, width: 244, height: 92 };
const MENU_BUTTON: Rect = { x: 372, y: 700, width: 244, height: 92 };

/** End-of-level panel with two honest choices: go on, or go back. */
export class StatusOverlay {
  readonly container = new Container();
  private readonly art = new Graphics();
  private readonly title: Text;
  private readonly subtitle: Text;
  private readonly nextLabel: Text;
  private readonly menuLabel: Text;

  constructor() {
    const backdrop = new Graphics()
      .rect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT)
      .fill({ color: 0x08060f, alpha: 0.78 });

    this.title = new Text({
      text: '',
      style: {
        fontFamily: theme.font,
        fontSize: 60,
        fontWeight: '900',
        fill: theme.ink,
        padding: theme.textPadding,
      },
    });
    this.title.anchor.set(0.5);
    this.title.position.set(LOGICAL_WIDTH / 2, PANEL.y + 96);

    this.subtitle = new Text({
      text: '',
      style: {
        fontFamily: theme.font,
        fontSize: 28,
        fontWeight: '600',
        fill: theme.inkMuted,
        padding: theme.textPadding,
      },
    });
    this.subtitle.anchor.set(0.5);
    this.subtitle.position.set(LOGICAL_WIDTH / 2, PANEL.y + 168);

    this.nextLabel = this.makeButtonLabel(0xf9f7ff);
    this.menuLabel = this.makeButtonLabel(theme.ink);

    this.container.addChild(
      backdrop,
      this.art,
      this.title,
      this.subtitle,
      this.nextLabel,
      this.menuLabel,
    );
    this.container.visible = false;
  }

  private makeButtonLabel(fill: number): Text {
    const label = new Text({
      text: '',
      style: { fontFamily: theme.font, fontSize: 32, fontWeight: '900', fill, padding: theme.textPadding },
    });
    label.anchor.set(0.5);
    return label;
  }

  get isOpen(): boolean {
    return this.container.visible;
  }

  show(kind: 'won' | 'lost', subtitle: string): void {
    this.title.text = kind === 'won' ? 'CLEARED' : 'STUCK';
    this.title.style.fill = kind === 'won' ? theme.success : theme.danger;
    this.subtitle.text = subtitle;

    this.art.clear();
    this.art
      .roundRect(PANEL.x, PANEL.y, PANEL.width, PANEL.height, 44)
      .fill({ color: theme.panel, alpha: 1 })
      .roundRect(PANEL.x, PANEL.y, PANEL.width, PANEL.height, 44)
      .stroke({ width: 3, color: theme.panelEdge, alignment: 1 });

    drawButton(this.art, NEXT_BUTTON, 28, kind === 'won' ? theme.accent : theme.danger);
    this.art
      .roundRect(MENU_BUTTON.x, MENU_BUTTON.y, MENU_BUTTON.width, MENU_BUTTON.height, 28)
      .fill({ color: theme.panelEdge, alpha: 0.9 });

    this.nextLabel.text = kind === 'won' ? 'NEXT' : 'RETRY';
    this.nextLabel.position.set(NEXT_BUTTON.x + NEXT_BUTTON.width / 2, NEXT_BUTTON.y + 46);
    this.menuLabel.text = 'MENU';
    this.menuLabel.position.set(MENU_BUTTON.x + MENU_BUTTON.width / 2, MENU_BUTTON.y + 46);

    this.container.visible = true;
  }

  handlePointer(point: Point): OverlayAction | null {
    if (!this.container.visible) {
      return null;
    }
    if (contains(NEXT_BUTTON, point)) {
      return 'next';
    }
    if (contains(MENU_BUTTON, point)) {
      return 'menu';
    }
    return null;
  }

  hide(): void {
    this.container.visible = false;
  }

  destroy(): void {
    this.container.destroy({ children: true });
  }
}

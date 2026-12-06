import { Container, Graphics, Text } from 'pixi.js';
import { LOGICAL_HEIGHT, LOGICAL_WIDTH, contains, type Point, type Rect } from './layout';
import { Tween, easing, motion } from './motion';
import { drawButton, drawGlow, drawLitEdges, drawPlate } from './skin';
import { theme } from './theme';

export type OverlayAction = 'next' | 'menu';

const PANEL: Rect = { x: 70, y: 420, width: LOGICAL_WIDTH - 140, height: 400 };
const NEXT_BUTTON: Rect = { x: 104, y: 700, width: 244, height: 92 };
const MENU_BUTTON: Rect = { x: 372, y: 700, width: 244, height: 92 };

/** End-of-level panel with two honest choices: go on, or go back. */
export class StatusOverlay {
  readonly container = new Container();
  private readonly panel = new Container();
  private readonly art = new Graphics();
  private readonly title: Text;
  private readonly subtitle: Text;
  private readonly nextLabel: Text;
  private readonly menuLabel: Text;
  private enterTween: Tween | null = null;
  /** True on the game-completion panel: only one way out, back to the menu. */
  private final = false;

  constructor() {
    const backdrop = new Graphics()
      .rect(0, 0, LOGICAL_WIDTH, LOGICAL_HEIGHT)
      .fill({ color: theme.scrim, alpha: 0.78 });

    this.title = new Text({
      text: '',
      style: {
        fontFamily: theme.font,
        fontSize: theme.type.display,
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
        fontSize: theme.type.md,
        fontWeight: '600',
        fill: theme.inkMuted,
        padding: theme.textPadding,
      },
    });
    this.subtitle.anchor.set(0.5);
    this.subtitle.position.set(LOGICAL_WIDTH / 2, PANEL.y + 168);

    this.nextLabel = this.makeButtonLabel(theme.inkBright);
    this.menuLabel = this.makeButtonLabel(theme.ink);

    // The dimmer stays put; only the panel scales in, so no gap ever shows
    // at the screen edges mid-animation.
    this.panel.addChild(this.art, this.title, this.subtitle, this.nextLabel, this.menuLabel);
    this.container.addChild(backdrop, this.panel);

    const pivotY = PANEL.y + PANEL.height / 2;
    this.panel.pivot.set(LOGICAL_WIDTH / 2, pivotY);
    this.panel.position.set(LOGICAL_WIDTH / 2, pivotY);
    this.container.visible = false;
  }

  update(dtMs: number): void {
    this.enterTween?.update(dtMs);
  }

  private makeButtonLabel(fill: number): Text {
    const label = new Text({
      text: '',
      style: { fontFamily: theme.font, fontSize: theme.type.lg, fontWeight: '900', fill, padding: theme.textPadding },
    });
    label.anchor.set(0.5);
    return label;
  }

  get isOpen(): boolean {
    return this.container.visible;
  }

  show(kind: 'won' | 'lost', title: string, subtitle: string, final = false): void {
    this.final = final;
    this.title.text = title;
    this.title.style.fill = kind === 'won' ? theme.success : theme.danger;
    this.subtitle.text = subtitle;

    this.art.clear();
    drawPlate(this.art, PANEL, 44, { glass: true, shadow: 1.2 });
    // A soft bloom behind the title in the outcome colour, then a brighter rim
    // pass on top so the panel catches the key light like the boards do.
    drawGlow(
      this.art,
      LOGICAL_WIDTH / 2,
      PANEL.y + 96,
      190,
      kind === 'won' ? theme.success : theme.danger,
      0.45,
    );
    drawLitEdges(this.art, PANEL, 44, 0.5);

    drawButton(this.art, NEXT_BUTTON, 28, kind === 'won' ? theme.accent : theme.danger);
    if (!final) {
      drawButton(this.art, MENU_BUTTON, 28, theme.panel);
    }

    this.nextLabel.text = final ? 'MENU' : kind === 'won' ? 'NEXT' : 'RETRY';
    this.nextLabel.position.set(NEXT_BUTTON.x + NEXT_BUTTON.width / 2, NEXT_BUTTON.y + 46);
    this.menuLabel.text = 'MENU';
    this.menuLabel.visible = !final;
    this.menuLabel.position.set(MENU_BUTTON.x + MENU_BUTTON.width / 2, MENU_BUTTON.y + 46);
    this.container.visible = true;
    this.container.alpha = 0;
    this.panel.scale.set(0.94);
    this.enterTween = new Tween({
      duration: motion.entrance,
      easing: easing.out,
      onUpdate: (v) => {
        this.container.alpha = v;
        this.panel.scale.set(0.94 + 0.06 * v);
      },
      onComplete: () => {
        this.enterTween = null;
        this.container.alpha = 1;
        this.panel.scale.set(1);
      },
    });
  }

  handlePointer(point: Point): OverlayAction | null {
    if (!this.container.visible) {
      return null;
    }
    if (contains(NEXT_BUTTON, point)) {
      return 'next';
    }
    if (!this.final && contains(MENU_BUTTON, point)) {
      return 'menu';
    }
    return null;
  }

  hide(): void {
    this.container.visible = false;
    this.enterTween = null;
    this.container.alpha = 1;
    this.panel.scale.set(1);
    this.final = false;
  }

  destroy(): void {
    this.container.destroy({ children: true });
  }
}

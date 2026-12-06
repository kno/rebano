import { Container, Graphics, Text } from 'pixi.js';
import { contains, LOGICAL_WIDTH, type Point, type Rect } from './layout';
import { Tween, easing, motion } from './motion';
import { drawButton, drawPlate, drawToken } from './skin';
import { theme } from './theme';

interface Chip {
  readonly rect: Rect;
  readonly index: number;
  readonly unlocked: boolean;
}

const CHIP = 92;
const CHIP_GAP = 16;
const CHIPS_PER_ROW = 4;

/** Title screen: the game needs a door, not just a level. */
export class MenuScreen {
  readonly container = new Container();

  private readonly art = new Graphics();
  private chips: Chip[] = [];
  private shown = false;
  private enterTween: Tween | null = null;

  constructor(private readonly onPlay: (index: number) => void) {
    this.container.addChild(this.art);
    this.container.visible = false;
  }

  get isOpen(): boolean {
    return this.shown;
  }

  show(unlocked: number, tints: readonly number[]): void {
    this.shown = true;
    this.container.visible = true;
    this.rebuild(unlocked, tints);

    // Scale around the title block so the screen grows into place.
    this.container.pivot.set(LOGICAL_WIDTH / 2, 560);
    this.container.position.set(LOGICAL_WIDTH / 2, 560);
    this.enterTween = new Tween({
      duration: motion.entrance,
      easing: easing.out,
      onUpdate: (v) => {
        this.container.alpha = v;
        this.container.scale.set(0.96 + 0.04 * v);
      },
      onComplete: () => {
        this.enterTween = null;
        this.container.alpha = 1;
        this.container.scale.set(1);
      },
    });
  }

  update(dtMs: number): void {
    this.enterTween?.update(dtMs);
  }

  hide(): void {
    this.shown = false;
    this.container.visible = false;
    this.enterTween = null;
    this.container.alpha = 1;
    this.container.scale.set(1);
  }

  handlePointer(point: Point): void {
    for (const chip of this.chips) {
      if (chip.unlocked && contains(chip.rect, point)) {
        this.onPlay(chip.index);
        return;
      }
    }
  }

  private clear(): void {
    for (const child of [...this.container.children]) {
      if (child !== this.art) {
        this.container.removeChild(child);
        child.destroy({ children: true });
      }
    }
    this.art.clear();
    this.chips = [];
  }

  private label(
    text: string,
    size: number,
    fill: number,
    weight: '600' | '700' | '800' | '900',
  ): Text {
    const label = new Text({
      text,
      style: {
        fontFamily: theme.font,
        fontSize: size,
        fontWeight: weight,
        fill,
        padding: theme.textPadding,
      },
    });
    label.anchor.set(0.5);
    return label;
  }

  private rebuild(unlocked: number, tints: readonly number[]): void {
    this.clear();

    const title = this.label('PRISM SHIFT', theme.type.hero, theme.ink, '900');
    title.position.set(LOGICAL_WIDTH / 2, 236);
    title.style.letterSpacing = -2;

    const shadowTitle = this.label('PRISM SHIFT', theme.type.hero, theme.shadow, '900');
    shadowTitle.position.set(LOGICAL_WIDTH / 2 + 4, 242);
    shadowTitle.style.letterSpacing = -2;
    shadowTitle.alpha = 0.55;

    const tagline = this.label('One beam. Three ways to bend it.', theme.type.lg, theme.inkMuted, '600');
    tagline.position.set(LOGICAL_WIDTH / 2, 318);

    this.container.addChild(shadowTitle, title, tagline);

    const playRect: Rect = { x: 150, y: 430, width: 420, height: 132 };
    drawButton(this.art, playRect, 38, theme.accent);

    const playLabel = this.label('PLAY', theme.type.xxl, theme.onAccent, '900');
    playLabel.position.set(LOGICAL_WIDTH / 2, playRect.y + playRect.height / 2);
    this.container.addChild(playLabel);

    const nextLevel = Math.min(unlocked, Math.max(0, tints.length - 1));
    const playHint = this.label(`LEVEL ${nextLevel + 1}`, theme.type.sm, theme.inkMuted, '800');
    playHint.position.set(LOGICAL_WIDTH / 2, playRect.y + playRect.height + 34);
    this.container.addChild(playHint);

    this.chips = [];
    const rows = Math.ceil(tints.length / CHIPS_PER_ROW);
    const gridWidth = CHIPS_PER_ROW * CHIP + (CHIPS_PER_ROW - 1) * CHIP_GAP;
    const originX = (LOGICAL_WIDTH - gridWidth) / 2;
    const originY = 700 - ((rows - 1) * (CHIP + CHIP_GAP)) / 2;

    tints.forEach((tint, index) => {
      const row = Math.floor(index / CHIPS_PER_ROW);
      const column = index % CHIPS_PER_ROW;
      const rect: Rect = {
        x: originX + column * (CHIP + CHIP_GAP),
        y: originY + row * (CHIP + CHIP_GAP),
        width: CHIP,
        height: CHIP,
      };
      const open = index <= unlocked;
      const centreX = rect.x + CHIP / 2;
      const centreY = rect.y + CHIP / 2;
      this.chips.push({ rect, index, unlocked: open });

      if (open) {
        // Inset a little so the bevel never spills onto the neighbouring chip.
        drawToken(
          this.art,
          { x: rect.x + 3, y: rect.y + 3, width: CHIP - 6, height: CHIP - 6 },
          22,
          tint,
          { gloss: index === nextLevel ? 1 : 0.55 },
        );

        const digits = String(index + 1).length;
        const number = this.label(
          String(index + 1),
          digits > 1 ? theme.type.lg : theme.type.xl,
          theme.tileInk,
          '900',
        );
        number.position.set(centreX, centreY);
        this.container.addChild(number);
        return;
      }

      drawPlate(this.art, rect, 24, { fill: theme.lockedPlate, alpha: 0.9, shadow: 0.6 });

      // A padlock alone: a number underneath would just clutter it.
      this.art.roundRect(centreX - 13, centreY - 3, 26, 22, 6).fill(theme.lockedGlyph);
      // moveTo starts a fresh subpath: without it the arc joins the previous
      // shape and draws a long line across the screen.
      this.art
        .moveTo(centreX - 9, centreY - 3)
        .arc(centreX, centreY - 3, 9, Math.PI, 0)
        .stroke({ width: 4, color: theme.lockedGlyph });
      this.art
        .circle(centreX, centreY + 8, 3)
        .fill(theme.lockedKeyhole);
    });

    const footer = this.label('Tap an unlocked level', theme.type.sm, theme.inkMuted, '600');
    footer.position.set(LOGICAL_WIDTH / 2, originY + rows * (CHIP + CHIP_GAP) + 26);
    this.container.addChild(footer);
  }
}

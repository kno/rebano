import { Container, Graphics, Text } from 'pixi.js';
import { contains, LOGICAL_WIDTH, type Point, type Rect } from './layout';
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
  }

  hide(): void {
    this.shown = false;
    this.container.visible = false;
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
      style: { fontFamily: theme.font, fontSize: size, fontWeight: weight, fill },
    });
    label.anchor.set(0.5);
    return label;
  }

  private rebuild(unlocked: number, tints: readonly number[]): void {
    this.clear();

    const title = this.label('PRISM SHIFT', 88, theme.ink, '900');
    title.position.set(LOGICAL_WIDTH / 2, 236);
    title.style.letterSpacing = -2;

    const shadowTitle = this.label('PRISM SHIFT', 88, 0x05040a, '900');
    shadowTitle.position.set(LOGICAL_WIDTH / 2 + 4, 242);
    shadowTitle.style.letterSpacing = -2;
    shadowTitle.alpha = 0.55;

    const tagline = this.label('One finger. Three rules.', 30, theme.inkMuted, '600');
    tagline.position.set(LOGICAL_WIDTH / 2, 318);

    this.container.addChild(shadowTitle, title, tagline);

    const playRect: Rect = { x: 150, y: 430, width: 420, height: 132 };
    drawButton(this.art, playRect, 38, theme.accent);

    const playLabel = this.label('PLAY', 54, 0xffffff, '900');
    playLabel.position.set(LOGICAL_WIDTH / 2, playRect.y + playRect.height / 2);
    this.container.addChild(playLabel);

    const nextLevel = Math.min(unlocked, Math.max(0, tints.length - 1));
    const playHint = this.label(`LEVEL ${nextLevel + 1}`, 22, theme.inkMuted, '800');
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
      this.chips.push({ rect, index, unlocked: open });

      if (open) {
        drawToken(this.art, rect, 24, tint, { gloss: index === nextLevel ? 1 : 0.55 });
      } else {
        drawPlate(this.art, rect, 24, { fill: 0x221e33, alpha: 0.9, shadow: 0.6 });
      }

      const number = this.label(String(index + 1), 40, open ? 0x1a1428 : 0x5b5478, '900');
      number.position.set(rect.x + CHIP / 2, rect.y + CHIP / 2);
      this.container.addChild(number);

      if (!open) {
        // A simple padlock reads faster than grey text.
        this.art
          .roundRect(rect.x + CHIP / 2 - 12, rect.y + CHIP / 2 - 4, 24, 20, 5)
          .fill(0x5b5478)
          .moveTo(rect.x + CHIP / 2 - 8, rect.y + CHIP / 2 - 4)
          .lineTo(rect.x + CHIP / 2 - 8, rect.y + CHIP / 2 - 14)
          .lineTo(rect.x + CHIP / 2 + 8, rect.y + CHIP / 2 - 14)
          .lineTo(rect.x + CHIP / 2 + 8, rect.y + CHIP / 2 - 4)
          .stroke({ width: 4, color: 0x5b5478 });
      }
    });

    const footer = this.label('Tap any level you have unlocked', 22, theme.inkMuted, '600');
    footer.position.set(LOGICAL_WIDTH / 2, originY + rows * (CHIP + CHIP_GAP) + 26);
    this.container.addChild(footer);
  }
}

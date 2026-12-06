import type { Graphics } from 'pixi.js';
import type { Rect } from './layout';
import { shade, theme } from './theme';

/**
 * The visual vocabulary of the game: one place that knows how a piece, a panel
 * and a button are built, so every mechanic looks like it belongs to the same
 * toy set.
 *
 * Depth without filters: a stacked drop shadow underneath, a vertical ramp of
 * flat bands inside the shape, and a rounded stroke on top to close the corners
 * and give the edge a bevel.
 */

export function mix(from: number, to: number, amount: number): number {
  const t = Math.max(0, Math.min(1, amount));
  const red = Math.round(((from >> 16) & 0xff) * (1 - t) + ((to >> 16) & 0xff) * t);
  const green = Math.round(((from >> 8) & 0xff) * (1 - t) + ((to >> 8) & 0xff) * t);
  const blue = Math.round((from & 0xff) * (1 - t) + (to & 0xff) * t);
  return (red << 16) | (green << 8) | blue;
}

/** Soft shadow built from a few offset rounded rects; no filter passes needed. */
export function drawShadow(
  graphics: Graphics,
  rect: Rect,
  radius: number,
  strength = 1,
): void {
  for (let layer = 3; layer >= 1; layer -= 1) {
    const spread = layer * 2;
    graphics
      .roundRect(
        rect.x - spread,
        rect.y - spread + 5 * strength,
        rect.width + spread * 2,
        rect.height + spread * 2,
        radius + spread,
      )
      .fill({ color: 0x04030a, alpha: 0.045 * strength * (4 - layer) });
  }
}

/**
 * A soft emitted glow built from stacked translucent discs: the core stacks up
 * to near-full alpha, the rim falls off smoothly. No filter pass, so it behaves
 * like the rest of the vocabulary on any device.
 */
export function drawGlow(
  graphics: Graphics,
  x: number,
  y: number,
  radius: number,
  color: number,
  alpha = 1,
): void {
  const layers = 6;
  for (let layer = layers; layer >= 1; layer -= 1) {
    const t = layer / layers;
    graphics.circle(x, y, radius * t).fill({
      color,
      alpha: alpha * (0.3 * (1 - t) * (1 - t) + 0.02),
    });
  }
}

/**
 * The lit-from-above signature: a bright rim line along the top inside edge
 * and a cool fill line along the bottom. Applied to plates, buttons and tokens
 * so every solid in the game catches the same key light.
 */
export function drawLitEdges(
  graphics: Graphics,
  rect: Rect,
  radius: number,
  rimAlpha = 0.28,
): void {
  const inset = Math.min(radius, rect.width / 2, rect.height / 2);
  graphics
    .moveTo(rect.x + inset, rect.y + 1.5)
    .lineTo(rect.x + rect.width - inset, rect.y + 1.5)
    .stroke({ width: 2, color: theme.rimLight, alpha: rimAlpha });
  graphics
    .moveTo(rect.x + inset, rect.y + rect.height - 1.5)
    .lineTo(rect.x + rect.width - inset, rect.y + rect.height - 1.5)
    .stroke({ width: 2, color: theme.fillLight, alpha: 0.35 });
}

export interface TokenOptions {
  /** 0..1: how much light sits on the top face. */
  readonly gloss?: number;
  readonly shadow?: boolean;
}

/** A game piece: rounded body, vertical light ramp, bevel and a soft shadow. */
export function drawToken(
  graphics: Graphics,
  rect: Rect,
  radius: number,
  color: number,
  options: TokenOptions = {},
): void {
  const gloss = options.gloss ?? 1;

  if (options.shadow !== false) {
    drawShadow(graphics, rect, radius, 1);
  }

  const inset = Math.max(3, rect.width * 0.06);
  const inner: Rect = {
    x: rect.x + inset,
    y: rect.y + inset,
    width: rect.width - inset * 2,
    height: rect.height - inset * 2,
  };

  graphics.roundRect(rect.x, rect.y, rect.width, rect.height, radius).fill(shade(color, 0.82));

  const bands = 4;
  for (let band = 0; band < bands; band += 1) {
    const amount = band / (bands - 1);
    graphics
      .rect(inner.x, inner.y + (inner.height / bands) * band, inner.width, inner.height / bands + 1)
      .fill(mix(shade(color, 1.16), shade(color, 0.86), amount));
  }

  if (gloss > 0) {
    graphics
      .roundRect(inner.x, inner.y, inner.width, inner.height * 0.3, radius * 0.6)
      .fill({ color: 0xffffff, alpha: 0.16 * gloss });
    // Specular: one small bright dot on the top-left face sells the gloss.
    graphics
      .circle(rect.x + rect.width * 0.32, rect.y + rect.height * 0.26, Math.max(2, rect.width * 0.055))
      .fill({ color: 0xffffff, alpha: 0.35 * gloss });
  }

  // The bevel is drawn inside the rect: a stroke outside would grow past the
  // token and overlap whatever sits next to it.
  const edge = Math.max(2, rect.width * 0.045);
  graphics
    .roundRect(
      rect.x + edge / 2,
      rect.y + edge / 2,
      rect.width - edge,
      rect.height - edge,
      Math.max(2, radius - edge / 2),
    )
    .stroke({ width: edge, color: shade(color, 1.32), alignment: 0 });
}

export interface PlateOptions {
  readonly fill?: number;
  readonly alpha?: number;
  readonly edge?: number;
  readonly shadow?: number;
  /** Glass: a clearer body, a brighter rim and a stronger top sheen. */
  readonly glass?: boolean;
}

/** A surface: board, tray or card. Quieter than a token, still lifted off the page. */
export function drawPlate(
  graphics: Graphics,
  rect: Rect,
  radius: number,
  options: PlateOptions = {},
): void {
  const glass = options.glass ?? false;
  const fill = options.fill ?? theme.panel;
  const alpha = options.alpha ?? (glass ? 0.55 : 0.92);
  const strength = options.shadow ?? 1;

  if (strength > 0) {
    drawShadow(graphics, rect, radius, strength);
  }

  graphics.roundRect(rect.x, rect.y, rect.width, rect.height, radius).fill({ color: fill, alpha });
  graphics
    .roundRect(rect.x, rect.y, rect.width, rect.height, radius)
    .fill({ color: 0xffffff, alpha: glass ? 0.06 : 0.03 });
  if (glass) {
    graphics
      .roundRect(rect.x, rect.y, rect.width, rect.height * 0.45, radius)
      .fill({ color: 0xffffff, alpha: 0.08 });
  }
  graphics
    .roundRect(rect.x, rect.y, rect.width, rect.height, radius)
    .stroke({
      width: 2,
      color: options.edge ?? (glass ? mix(theme.ink, theme.accent, 0.4) : theme.panelEdge),
      alignment: 1,
    });
  drawLitEdges(graphics, rect, radius, glass ? 0.4 : 0.22);
}

export interface ButtonOptions {
  /** Sinks the face a few pixels and shortens the shadow: the piece is held. */
  readonly pressed?: boolean;
  /** Desaturates toward the panel: present, but not actionable. */
  readonly disabled?: boolean;
}

/** A large tappable surface with a raised face. */
export function drawButton(
  graphics: Graphics,
  rect: Rect,
  radius: number,
  color: number,
  options: ButtonOptions = {},
): void {
  const pressed = options.pressed ?? false;
  const disabled = options.disabled ?? false;
  const sink = pressed ? 5 : 0;
  const body = disabled ? mix(color, theme.panel, 0.7) : color;
  const face: Rect = { ...rect, y: rect.y + sink };

  drawShadow(graphics, face, radius, pressed ? 0.8 : 1.6);
  graphics
    .roundRect(face.x, face.y + 6, face.width, face.height, radius)
    .fill(shade(body, 0.55));
  graphics.roundRect(face.x, face.y, face.width, face.height, radius).fill(body);
  graphics
    .roundRect(face.x + 6, face.y + 6, face.width - 12, face.height * 0.42, radius * 0.7)
    .fill({ color: 0xffffff, alpha: disabled ? 0.08 : 0.2 });
  graphics
    .roundRect(face.x, face.y, face.width, face.height, radius)
    .stroke({ width: 3, color: shade(body, 1.35), alignment: 1 });
  drawLitEdges(graphics, face, radius, disabled ? 0.1 : 0.35);
}

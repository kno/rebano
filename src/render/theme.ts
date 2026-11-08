import type { TileColor } from '../core/types';

export const theme = {
  background: 0x14121f,
  panel: 0x1f1b30,
  panelEdge: 0x2e2846,
  ink: 0xf4f1ff,
  inkMuted: 0x9a92b8,
  accent: 0x7c5cff,
  success: 0x66d9a2,
  danger: 0xff6b6b,
  // No "ui-rounded": it is a CSS keyword, not a family, and canvas font strings
  // that fail to parse are dropped, which is how text ends up measuring with a
  // different face than it renders with.
  font: '"SF Pro Rounded", "Segoe UI", system-ui, -apple-system, sans-serif',
  /** Padding keeps the last glyph inside the texture instead of clipping it. */
  textPadding: 8,
} as const;

export const tileColor: Record<TileColor, number> = {
  coral: 0xff6b6b,
  teal: 0x2ec4b6,
  amber: 0xffb703,
  violet: 0x9d6bff,
  lime: 0x8ac926,
  sky: 0x4cc9f0,
};

/** A darker sibling of each tile colour, used for depth and shadows. */
export function shade(color: number, amount = 0.72): number {
  const r = Math.max(0, Math.min(255, Math.round(((color >> 16) & 0xff) * amount)));
  const g = Math.max(0, Math.min(255, Math.round(((color >> 8) & 0xff) * amount)));
  const b = Math.max(0, Math.min(255, Math.round((color & 0xff) * amount)));
  return (r << 16) | (g << 8) | b;
}

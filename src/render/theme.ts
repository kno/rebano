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
  /** Text printed on a saturated button or chip. */
  onAccent: 0xffffff,
  /** Bright ink for labels on the accent button. */
  inkBright: 0xf9f7ff,
  /** Deepest ink: title shadows, holes, anything that reads as a void. */
  shadow: 0x05040a,
  /** Full-screen dimmer behind end-of-level panels. */
  scrim: 0x08060f,
  /** Locked-level chip: plate fill, glyph and keyhole. */
  lockedPlate: 0x221e33,
  lockedGlyph: 0x6b6488,
  lockedKeyhole: 0x2a2440,
  /** Dark number printed on a bright level chip. */
  tileInk: 0x1a1428,
  /** Ant bodies. */
  creature: 0x120e1c,
  /** Additive light: glow cores, halos and sheens read as emitted light. */
  glow: 0xffffff,
  /** Rim light: top edges catch the key light. */
  rimLight: 0xd9cdff,
  /** Fill light: bottom edges bounce the cool ambient back up. */
  fillLight: 0x463a75,
  // No "ui-rounded": it is a CSS keyword, not a family, and canvas font strings
  // that fail to parse are dropped, which is how text ends up measuring with a
  // different face than it renders with.
  font: '"SF Pro Rounded", "Segoe UI", system-ui, -apple-system, sans-serif',
  /** Padding keeps the last glyph inside the texture instead of clipping it. */
  textPadding: 8,
  /**
   * The one type scale. Every fontSize in the app comes from here, so a
   * change is one edit and no two screens drift apart.
   */
  type: {
    /** Tiny labels: counters, footers. */
    xs: 18,
    /** Hints, secondary captions. */
    sm: 22,
    /** Body and HUD values. */
    md: 26,
    /** Button labels, subtitles. */
    lg: 32,
    /** Section headings. */
    xl: 40,
    /** Primary call to action. */
    xxl: 54,
    /** End-of-level titles. */
    display: 60,
    /** The game's name. */
    hero: 88,
  },
} as const;

/**
 * The Lumen spectrum: one hue per colour, even chroma and value, ordered like
 * wavelengths so a board reads as light rather than as a bag of markers.
 */
export const tileColor: Record<TileColor, number> = {
  coral: 0xf43f5e,
  teal: 0x2dd4bf,
  amber: 0xfbbf24,
  violet: 0xa78bfa,
  lime: 0xa3e635,
  sky: 0x38bdf8,
};

/** A darker sibling of each tile colour, used for depth and shadows. */
export function shade(color: number, amount = 0.72): number {
  const r = Math.max(0, Math.min(255, Math.round(((color >> 16) & 0xff) * amount)));
  const g = Math.max(0, Math.min(255, Math.round(((color >> 8) & 0xff) * amount)));
  const b = Math.max(0, Math.min(255, Math.round((color & 0xff) * amount)));
  return (r << 16) | (g << 8) | b;
}

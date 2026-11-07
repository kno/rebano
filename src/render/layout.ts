/** The game is designed once, in a portrait box, and scaled to fit any screen. */
export const LOGICAL_WIDTH = 720;
export const LOGICAL_HEIGHT = 1280;

export interface Point {
  readonly x: number;
  readonly y: number;
}

export interface Layout {
  readonly scale: number;
  readonly offsetX: number;
  readonly offsetY: number;
}

export interface Rect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export function computeLayout(viewWidth: number, viewHeight: number): Layout {
  const scale = Math.min(viewWidth / LOGICAL_WIDTH, viewHeight / LOGICAL_HEIGHT);
  return {
    scale,
    offsetX: (viewWidth - LOGICAL_WIDTH * scale) / 2,
    offsetY: (viewHeight - LOGICAL_HEIGHT * scale) / 2,
  };
}

export function toLogical(layout: Layout, viewX: number, viewY: number): Point {
  return {
    x: (viewX - layout.offsetX) / layout.scale,
    y: (viewY - layout.offsetY) / layout.scale,
  };
}

export function contains(rect: Rect, point: Point): boolean {
  return (
    point.x >= rect.x &&
    point.x <= rect.x + rect.width &&
    point.y >= rect.y &&
    point.y <= rect.y + rect.height
  );
}

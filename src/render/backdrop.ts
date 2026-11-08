import { Sprite, Texture } from 'pixi.js';
import { LOGICAL_HEIGHT, LOGICAL_WIDTH } from './layout';

/**
 * The room the game is played in.
 *
 * Drawn once into an offscreen canvas at 2x so the grain stays crisp, then used
 * as a single sprite: a vertical wash, a few soft colour blooms, a faint grid and
 * a vignette. No image assets, so it ships in the bundle and scales to any
 * screen.
 */

type Blob = {
  readonly x: number;
  readonly y: number;
  readonly radius: number;
  readonly color: string;
  readonly alpha: number;
};

const BLOBS: readonly Blob[] = [
  { x: 0.18, y: 0.12, radius: 760, color: '#7c5cff', alpha: 0.34 },
  { x: 0.92, y: 0.3, radius: 620, color: '#2ec4b6', alpha: 0.16 },
  { x: 0.42, y: 0.94, radius: 820, color: '#ff6b6b', alpha: 0.12 },
  { x: 0.06, y: 0.62, radius: 520, color: '#4cc9f0', alpha: 0.1 },
];

function rgba(hex: string, alpha: number): string {
  const value = Number.parseInt(hex.slice(1), 16);
  const red = (value >> 16) & 0xff;
  const green = (value >> 8) & 0xff;
  const blue = value & 0xff;
  return `rgba(${red}, ${green}, ${blue}, ${alpha})`;
}

function createNoiseTile(size: number): HTMLCanvasElement {
  const tile = document.createElement('canvas');
  tile.width = size;
  tile.height = size;

  const context = tile.getContext('2d');
  if (!context) {
    return tile;
  }

  const image = context.createImageData(size, size);
  for (let index = 0; index < image.data.length; index += 4) {
    const value = 128 + (Math.random() - 0.5) * 255;
    image.data[index] = value;
    image.data[index + 1] = value;
    image.data[index + 2] = value;
    image.data[index + 3] = 255;
  }
  context.putImageData(image, 0, 0);
  return tile;
}

function paintBackdrop(scale: number): HTMLCanvasElement {
  const width = LOGICAL_WIDTH * scale;
  const height = LOGICAL_HEIGHT * scale;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;

  const context = canvas.getContext('2d');
  if (!context) {
    return canvas;
  }

  const wash = context.createLinearGradient(0, 0, 0, height);
  wash.addColorStop(0, '#1d1934');
  wash.addColorStop(0.5, '#15121f');
  wash.addColorStop(1, '#0b0912');
  context.fillStyle = wash;
  context.fillRect(0, 0, width, height);

  for (const blob of BLOBS) {
    const centreX = blob.x * width;
    const centreY = blob.y * height;
    const radius = blob.radius * scale;
    const bloom = context.createRadialGradient(centreX, centreY, 0, centreX, centreY, radius);
    bloom.addColorStop(0, rgba(blob.color, blob.alpha));
    bloom.addColorStop(1, rgba(blob.color, 0));
    context.fillStyle = bloom;
    context.fillRect(0, 0, width, height);
  }

  // A faint grid gives the empty space a sense of place rather than nothing.
  context.strokeStyle = 'rgba(255, 255, 255, 0.028)';
  context.lineWidth = 1;
  const step = 48 * scale;
  for (let x = step; x < width; x += step) {
    context.beginPath();
    context.moveTo(x, 0);
    context.lineTo(x, height);
    context.stroke();
  }
  for (let y = step; y < height; y += step) {
    context.beginPath();
    context.moveTo(0, y);
    context.lineTo(width, y);
    context.stroke();
  }

  const vignette = context.createRadialGradient(
    width / 2,
    height * 0.42,
    height * 0.18,
    width / 2,
    height * 0.5,
    height * 0.92,
  );
  vignette.addColorStop(0, 'rgba(0, 0, 0, 0)');
  vignette.addColorStop(1, 'rgba(0, 0, 0, 0.62)');
  context.fillStyle = vignette;
  context.fillRect(0, 0, width, height);

  const noise = createNoiseTile(160);
  const pattern = context.createPattern(noise, 'repeat');
  if (pattern) {
    context.globalAlpha = 0.05;
    context.globalCompositeOperation = 'overlay';
    context.fillStyle = pattern;
    context.fillRect(0, 0, width, height);
    context.globalAlpha = 1;
    context.globalCompositeOperation = 'source-over';
  }

  return canvas;
}

export function createBackdrop(): Sprite {
  const sprite = new Sprite(Texture.from(paintBackdrop(1)));
  sprite.width = LOGICAL_WIDTH;
  sprite.height = LOGICAL_HEIGHT;
  sprite.eventMode = 'none';
  return sprite;
}

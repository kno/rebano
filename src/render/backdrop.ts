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
  { x: 0.18, y: 0.12, radius: 760, color: '#7c5cff', alpha: 0.3 },
  { x: 0.92, y: 0.3, radius: 620, color: '#38bdf8', alpha: 0.2 },
  { x: 0.42, y: 0.94, radius: 820, color: '#a78bfa', alpha: 0.14 },
  { x: 0.06, y: 0.62, radius: 520, color: '#2dd4bf', alpha: 0.1 },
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

function paintRays(context: CanvasRenderingContext2D, width: number, height: number): void {
    const rays = [
        { x: 0.2, w: 0.1, alpha: 0.05, tilt: 0.16 },
        { x: 0.52, w: 0.17, alpha: 0.07, tilt: -0.1 },
        { x: 0.84, w: 0.08, alpha: 0.045, tilt: 0.2 },
    ];
    for (const ray of rays) {
        const topX = ray.x * width;
        const spread = ray.w * width;
        const gradient = context.createLinearGradient(0, 0, 0, height * 0.92);
        gradient.addColorStop(0, `rgba(217, 205, 255, ${ray.alpha})`);
        gradient.addColorStop(0.55, `rgba(217, 205, 255, ${ray.alpha * 0.45})`);
        gradient.addColorStop(1, 'rgba(217, 205, 255, 0)');
        context.fillStyle = gradient;
        context.beginPath();
        context.moveTo(topX - spread * 0.3, 0);
        context.lineTo(topX + spread * 0.3, 0);
        context.lineTo(topX + spread + ray.tilt * height, height * 0.92);
        context.lineTo(topX - spread + ray.tilt * height, height * 0.92);
        context.closePath();
        context.fill();
    }
}

function paintStars(context: CanvasRenderingContext2D, width: number, height: number): void {
    for (let index = 0; index < 70; index += 1) {
        const x = Math.random() * width;
        const y = Math.random() * height * 0.78;
        const radius = 0.4 + Math.random() * 1.5;
        context.fillStyle = `rgba(244, 241, 255, ${0.04 + Math.random() * 0.13})`;
        context.beginPath();
        context.arc(x, y, radius, 0, Math.PI * 2);
        context.fill();
    }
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
    wash.addColorStop(0, '#221c3d');
    wash.addColorStop(0.42, '#171326');
    wash.addColorStop(0.78, '#0e0b18');
    wash.addColorStop(1, '#070510');
    context.fillStyle = wash;
    context.fillRect(0, 0, width, height);

    paintRays(context, width, height);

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

    paintStars(context, width, height);

    // A faint grid gives the empty space a sense of place rather than nothing.
    context.strokeStyle = 'rgba(255, 255, 255, 0.022)';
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
        height * 0.16,
        width / 2,
        height * 0.5,
        height * 0.95,
    );
    vignette.addColorStop(0, 'rgba(0, 0, 0, 0)');
    vignette.addColorStop(0.7, 'rgba(0, 0, 0, 0.28)');
    vignette.addColorStop(1, 'rgba(0, 0, 0, 0.72)');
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

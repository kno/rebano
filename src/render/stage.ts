import { Application, Container, Sprite } from 'pixi.js';
import {
  LOGICAL_HEIGHT,
  LOGICAL_WIDTH,
  computeLayout,
  toLogical,
  type Layout,
  type Point,
} from './layout';
import { theme } from './theme';

type TickHandler = (dtMs: number) => void;
type PointerHandler = (point: Point) => void;
/**
 * Owns the PixiJS application, the scaled root and the pointer plumbing.
 *
 * Everything below the root is drawn in logical coordinates, so views never
 * need to know the real screen size or the device pixel ratio (S7).
 */
export class Stage {
  private background: Sprite | null = null;

  private readonly pointers = new Set<PointerHandler>();
  private readonly drags = new Set<PointerHandler>();
  private readonly ticks = new Set<TickHandler>();
  private shakeStrength = 0;

  private constructor(
    readonly app: Application,
    readonly root: Container,
    readonly world: Container,
  ) {}

  static async create(host: HTMLElement): Promise<Stage> {
    const app = new Application();
    await app.init({
      background: theme.background,
      antialias: true,
      resolution: window.devicePixelRatio || 1,
      autoDensity: true,
      powerPreference: 'high-performance',
      // WebGL first: embedded WebViews (Capacitor) still ship without WebGPU far
      // more often than desktop browsers do.
      preference: 'webgl',
      resizeTo: host,
    });

    host.appendChild(app.canvas);
    app.canvas.style.touchAction = 'none';

    // The canvas is laid out by CSS; Pixi only owns the drawing buffer.
    app.canvas.style.width = '100%';
    app.canvas.style.height = '100%';

    const root = new Container();
    const world = new Container();
    root.addChild(world);
    app.stage.addChild(root);

    const stage = new Stage(app, root, world);

    const toCanvasPoint = (event: PointerEvent): Point => {
      const rect = app.canvas.getBoundingClientRect();
      return toLogical(stage.layout, event.clientX - rect.left, event.clientY - rect.top);
    };

    host.addEventListener('pointerdown', (event) => {
      const point = toCanvasPoint(event);
      event.preventDefault();
      for (const handler of stage.pointers) {
        handler(point);
      }
    });

    host.addEventListener('pointermove', (event) => {
      if (stage.drags.size === 0 || event.pressure === 0) {
        return;
      }
      if (event.buttons === 0 && event.pointerType === 'mouse') {
        return;
      }
      for (const handler of stage.drags) {
        handler(toCanvasPoint(event));
      }
    });
    app.ticker.add((ticker) => {
      // Recomputed every frame on purpose: mobile browsers resize the canvas when
      // the URL bar collapses, and at init time the measured size can still be
      // the stale drawing-buffer size.
      stage.applyLayout();
      stage.fitBackground();
      stage.updateShake(ticker.deltaMS);
      for (const handler of stage.ticks) {
        handler(ticker.deltaMS);
      }
    });

    const onResize = (): void => stage.applyLayout();
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);
    if (typeof ResizeObserver !== 'undefined') {
      new ResizeObserver(onResize).observe(host);
    }

    return stage;
  }

  private viewLayout: Layout = computeLayout(LOGICAL_WIDTH, LOGICAL_HEIGHT);

  get layout(): Layout {
    return this.viewLayout;
  }

  private applyLayout(): void {
    const canvas = this.app.canvas;
    const width = canvas.clientWidth || this.app.screen.width || LOGICAL_WIDTH;
    const height = canvas.clientHeight || this.app.screen.height || LOGICAL_HEIGHT;
    const next = computeLayout(width, height);
    if (next.scale === this.viewLayout.scale) {
      return;
    }
    this.viewLayout = next;
    this.root.scale.set(next.scale);
  }

  /** Painted behind everything and stretched to the real screen, so no letterbox shows. */
  setBackground(sprite: Sprite): void {
    this.background?.destroy();
    this.background = sprite;
    this.app.stage.addChildAt(sprite, 0);
    this.fitBackground();
  }

  private fitBackground(): void {
    if (!this.background) {
      return;
    }
    this.background.width = this.app.screen.width;
    this.background.height = this.app.screen.height;
  }

  addLayer(layer: Container): void {
    this.world.addChild(layer);
  }

  removeLayer(layer: Container): void {
    this.world.removeChild(layer);
    layer.destroy({ children: true });
  }

  onPointer(handler: PointerHandler): () => void {
    this.pointers.add(handler);
    return () => this.pointers.delete(handler);
  }

  onTick(handler: TickHandler): () => void {
    this.ticks.add(handler);
    return () => this.ticks.delete(handler);
  }

  /** Fires while a pointer is held down and moving: needed by paint-like mechanics. */
  onDrag(handler: PointerHandler): () => void {
    this.drags.add(handler);
    return () => this.drags.delete(handler);
  }

  shake(strength = 6): void {
    this.shakeStrength = Math.max(this.shakeStrength, strength);
  }

  private updateShake(dtMs: number): void {
    const decay = Math.max(0, 1 - dtMs / 260);
    this.shakeStrength *= decay;
    const offsetX = (Math.random() - 0.5) * this.shakeStrength;
    const offsetY = (Math.random() - 0.5) * this.shakeStrength;
    this.root.position.set(this.viewLayout.offsetX + offsetX, this.viewLayout.offsetY + offsetY);
    this.root.scale.set(this.viewLayout.scale);
  }
}

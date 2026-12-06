/**
 * The motion vocabulary: shared easings, durations and a minimal tween.
 *
 * No dependencies and no scene graph: owners call `update(dtMs)` from their
 * own tick, so a tween is just data the view already owns and the renderer
 * stays in charge of when things move.
 */

export type Easing = (t: number) => number;

function clamp01(t: number): number {
  return Math.max(0, Math.min(1, t));
}

export const easing = {
  /** Fast start, soft landing: the default for anything entering. */
  out(t: number): number {
    const x = clamp01(t);
    return 1 - (1 - x) ** 3;
  },
  /** Slow start, fast exit: for anything leaving. */
  in(t: number): number {
    return clamp01(t) ** 3;
  },
  inOut(t: number): number {
    const x = clamp01(t);
    return x < 0.5 ? 4 * x ** 3 : 1 - ((-2 * x + 2) ** 3) / 2;
  },
  /** Overshoots slightly past the target, then settles: for pops. */
  back(t: number): number {
    const c1 = 1.70158;
    const c3 = c1 + 1;
    const x = clamp01(t);
    return 1 + c3 * (x - 1) ** 3 + c1 * (x - 1) ** 2;
  },
} satisfies Record<string, Easing>;

/** Shared durations in ms, so every transition feels like one game. */
export const motion = {
  /** Micro feedback: selection, presses. */
  fast: 120,
  /** Ordinary state changes: pours, bar fills. */
  medium: 240,
  /** Deliberate movement: level transitions, panels. */
  slow: 360,
  /** Screen entrances. */
  entrance: 300,
} as const;

export interface TweenOptions {
  /** Total duration in ms; 0 finishes on the first update. */
  readonly duration: number;
  readonly easing?: Easing;
  /** Called every update with the eased progress, 0..1. */
  readonly onUpdate: (eased: number) => void;
  readonly onComplete?: () => void;
}

/**
 * A one-shot numeric animation. `update` is safe to call after completion and
 * from any owner tick; it never schedules itself.
 */
export class Tween {
  private elapsed = 0;
  private finished = false;

  constructor(private readonly options: TweenOptions) {}

  get done(): boolean {
    return this.finished;
  }

  /** Restarts from 0 without allocating a new tween. */
  restart(): void {
    this.elapsed = 0;
    this.finished = false;
  }

  update(dtMs: number): void {
    if (this.finished) {
      return;
    }
    this.elapsed += dtMs;
    const progress =
      this.options.duration <= 0 ? 1 : clamp01(this.elapsed / this.options.duration);
    this.options.onUpdate((this.options.easing ?? easing.out)(progress));
    if (progress >= 1) {
      this.finished = true;
      this.options.onComplete?.();
    }
  }
}
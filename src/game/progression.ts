/**
 * The progression rule (S6), kept pure so it can be pinned by a test without a
 * renderer: what a finished level leads to, and what it unlocks.
 */

export type Outcome = 'won' | 'lost';

export interface Advance {
  /** Level to mount next. */
  readonly nextIndex: number;
  /** Highest level the player may start from now on. */
  readonly unlocked: number;
}

export function advanceAfter(
  currentIndex: number,
  outcome: Outcome,
  levelCount: number,
): Advance {
  if (levelCount <= 0) {
    return { nextIndex: 0, unlocked: 0 };
  }

  const current = Math.min(Math.max(0, Math.trunc(currentIndex)), levelCount - 1);

  if (outcome === 'lost') {
    return { nextIndex: current, unlocked: current };
  }

  // The last level wraps back to itself rather than running off the list.
  const next = Math.min(current + 1, levelCount - 1);
  return { nextIndex: next, unlocked: next };
}

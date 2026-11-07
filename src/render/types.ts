import type { Container } from 'pixi.js';
import type { GameEvent, Move } from '../core/types';

/** What a mechanic's renderer must expose. It draws and asks; it never decides. */
export interface MechanismView<S> {
  readonly container: Container;
  sync(state: S, events: readonly GameEvent[]): void;
  tick(dtMs: number): void;
  destroy(): void;
}

/** What a view is allowed to ask the game for. */
export interface ViewHost {
  play(move: Move): void;
  shake(strength?: number): void;
}

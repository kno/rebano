/**
 * The shared vocabulary of the game.
 *
 * Everything here is renderer-agnostic on purpose: the simulation must be
 * provable without a browser (see S9 in odd/tasks/v1-playable-core.md).
 */

export const TILE_COLORS = ['coral', 'teal', 'amber', 'violet', 'lime', 'sky'] as const;

export type TileColor = (typeof TILE_COLORS)[number];

export type LevelStatus = 'playing' | 'won' | 'lost';

/**
 * Presentation copy the mechanic owns: the noun for its counted thing and the
 * end-of-level titles. Words, never rules.
 */
export interface MechanicCopy {
  readonly unit: string;
  readonly wonTitle: string;
  readonly lostTitle: string;
}

export interface Progress {
  readonly done: number;
  readonly total: number;
}

/** Everything the game state and its events are allowed to be made of. */
export type JsonValue = string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue };

/** A serialisable projection of a mechanic's state, used by tests and saves. */
export type Snapshot = { readonly [key: string]: JsonValue };

/** Something the player should see, hear or feel. The renderer decides how. */
export type GameEvent = { readonly type: string } & Record<string, JsonValue>;

/** A single atomic player action. Each mechanic narrows `kind` further. */
export interface Move {
  readonly kind: string;
  readonly [key: string]: JsonValue;
}

export interface MoveResult {
  readonly accepted: boolean;
  readonly events: readonly GameEvent[];
  readonly reason?: string;
}

export type Rng = () => number;

/**
 * A mechanic is one playable rule set: it owns its own state, decides which
 * moves are legal, resolves them and reports when the level is over.
 *
 * The renderer never asks a mechanic to draw, and a mechanic never asks the
 * renderer to think.
 */
export interface Mechanic<S> {
  readonly id: string;
  readonly title: string;
  readonly copy: MechanicCopy;
  create(config: unknown, rng: Rng): S;
  /** Serializable structural copy, used by tests and save files. */
  snapshot(state: S): Snapshot;
  legalMoves(state: S): readonly Move[];
  act(state: S, move: Move): MoveResult;
  /** Only real-time mechanics implement this. */
  tick?(state: S, dtMs: number): readonly GameEvent[];
  status(state: S): LevelStatus;
  progress(state: S): Progress;
}

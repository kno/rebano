import type {
  GameEvent,
  LevelStatus,
  Mechanic,
  Move,
  MoveResult,
  Progress,
  Rng,
  Snapshot,
} from './types';

/** One playthrough of one level: a mechanic plus the state it owns. */
export class LevelSession<S> {
  private constructor(
    readonly mechanic: Mechanic<S>,
    readonly state: S,
  ) {}

  static start<S>(mechanic: Mechanic<S>, config: unknown, rng: Rng): LevelSession<S> {
    return new LevelSession(mechanic, mechanic.create(config, rng));
  }

  act(move: Move): MoveResult {
    return this.mechanic.act(this.state, move);
  }

  tick(dtMs: number): readonly GameEvent[] {
    return this.mechanic.tick?.(this.state, dtMs) ?? [];
  }

  get status(): LevelStatus {
    return this.mechanic.status(this.state);
  }

  get progress(): Progress {
    return this.mechanic.progress(this.state);
  }

  get snapshot(): Snapshot {
    return this.mechanic.snapshot(this.state);
  }
}

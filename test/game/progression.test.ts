import { describe, expect, it } from 'vitest';
import { advanceAfter } from '../../src/game/progression';

describe('level progression', () => {
  it('moves to the next level after a win and unlocks it', () => {
    expect(advanceAfter(1, 'won', 7)).toEqual({ nextIndex: 2, unlocked: 2 });
  });

  it('stays on the same level after a loss', () => {
    expect(advanceAfter(3, 'lost', 7)).toEqual({ nextIndex: 3, unlocked: 3 });
  });

  it('does not run past the last level', () => {
    expect(advanceAfter(6, 'won', 7)).toEqual({ nextIndex: 6, unlocked: 6 });
  });

  it('survives a level count of one and of zero', () => {
    expect(advanceAfter(0, 'won', 1)).toEqual({ nextIndex: 0, unlocked: 0 });
    expect(advanceAfter(4, 'won', 0)).toEqual({ nextIndex: 0, unlocked: 0 });
  });

  it('clamps a nonsense current index instead of producing one', () => {
    expect(advanceAfter(-5, 'lost', 3)).toEqual({ nextIndex: 0, unlocked: 0 });
    expect(advanceAfter(99, 'lost', 3)).toEqual({ nextIndex: 2, unlocked: 2 });
    expect(advanceAfter(1.7, 'lost', 3)).toEqual({ nextIndex: 1, unlocked: 1 });
  });
});

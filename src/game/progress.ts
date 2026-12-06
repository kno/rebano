const STORAGE_KEY = 'prism-shift:progress:v1';
const MUTED_KEY = 'prism-shift:muted:v1';

export interface Progress {
  /** Highest level index the player may start. */
  readonly unlocked: number;
}

const EMPTY: Progress = { unlocked: 0 };

export function loadProgress(): Progress {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return EMPTY;
    }
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) {
      return EMPTY;
    }
    const unlocked = (parsed as { unlocked?: unknown }).unlocked;
    return typeof unlocked === 'number' && Number.isInteger(unlocked) && unlocked >= 0
      ? { unlocked }
      : EMPTY;
  } catch {
    return EMPTY;
  }
}

export function saveProgress(progress: Progress): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(progress));
  } catch {
    // Private mode or a full quota: progress simply does not persist.
  }
}

export function loadMuted(): boolean {
  try {
    return window.localStorage.getItem(MUTED_KEY) === '1';
  } catch {
    return false;
  }
}

export function saveMuted(muted: boolean): void {
  try {
    if (muted) {
      window.localStorage.setItem(MUTED_KEY, '1');
    } else {
      window.localStorage.removeItem(MUTED_KEY);
    }
  } catch {
    // Private mode: the mute choice simply does not persist.
  }
}

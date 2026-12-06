/**
 * The game's voice: tiny WebAudio-synthesised cues, no audio files.
 *
 * The context is created lazily on the first tap (mobile autoplay rules) and
 * every cue is a few oscillator notes with a fast envelope. Pure
 * presentation: it never reads or writes game state.
 */

export type Cue = 'tap' | 'invalid' | 'complete' | 'win' | 'lose';

class Sound {
  private context: AudioContext | null = null;
  private muted = false;

  get isMuted(): boolean {
    return this.muted;
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
  }

  /** Call from a user gesture: creates or resumes the context. */
  unlock(): void {
    if (this.context) {
      if (this.context.state === 'suspended') {
        void this.context.resume();
      }
      return;
    }
    try {
      this.context = new AudioContext();
    } catch {
      this.context = null;
    }
  }

  play(cue: Cue): void {
    if (this.muted) {
      return;
    }
    const context = this.context;
    if (!context || context.state !== 'running') {
      return;
    }
    const now = context.currentTime;

    switch (cue) {
      case 'tap':
        this.note(context, now, 520, 0.07, 'triangle', 0.14);
        break;
      case 'invalid':
        this.note(context, now, 150, 0.14, 'sawtooth', 0.1, 90);
        break;
      case 'complete':
        this.note(context, now, 523, 0.1, 'sine', 0.16);
        this.note(context, now + 0.09, 784, 0.14, 'sine', 0.16);
        break;
      case 'win':
        [523, 659, 784, 1046].forEach((freq, index) => {
          this.note(context, now + index * 0.1, freq, 0.16, 'sine', 0.14);
        });
        break;
      case 'lose':
        this.note(context, now, 330, 0.14, 'sine', 0.14);
        this.note(context, now + 0.12, 247, 0.2, 'sine', 0.14);
        break;
    }
  }

  private note(
    context: AudioContext,
    at: number,
    frequency: number,
    duration: number,
    type: OscillatorType,
    gain: number,
    glideTo?: number,
  ): void {
    const oscillator = context.createOscillator();
    const volume = context.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, at);
    if (glideTo !== undefined) {
      oscillator.frequency.exponentialRampToValueAtTime(glideTo, at + duration);
    }
    volume.gain.setValueAtTime(0.0001, at);
    volume.gain.exponentialRampToValueAtTime(gain, at + 0.012);
    volume.gain.exponentialRampToValueAtTime(0.0001, at + duration);
    oscillator.connect(volume);
    volume.connect(context.destination);
    oscillator.start(at);
    oscillator.stop(at + duration + 0.02);
  }
}

/** The one sound engine the game shares. */
export const audio = new Sound();
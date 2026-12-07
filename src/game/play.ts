import { Container } from 'pixi.js';
import { mulberry32 } from '../core/rng';
import { LevelSession } from '../core/session';
import type { LevelStatus, Mechanic, MechanicCopy, Move, Progress } from '../core/types';
import { beamMechanic } from '../mechanics/beam/sim';
import { BeamView } from '../mechanics/beam/view';
import { cascadeMechanic } from '../mechanics/cascade/sim';
import { CascadeView } from '../mechanics/cascade/view';
import { slideMechanic } from '../mechanics/slide/sim';
import { SlideView } from '../mechanics/slide/view';
import { spectrumMechanic } from '../mechanics/spectrum/sim';
import { SpectrumView } from '../mechanics/spectrum/view';
import { createBackdrop } from '../render/backdrop';
import { BurstLayer } from '../render/juice';
import { Hud } from '../render/hud';
import { LOGICAL_WIDTH, type Point } from '../render/layout';
import { MenuScreen } from '../render/menu';
import { Tween, easing, motion } from '../render/motion';
import { StatusOverlay } from '../render/overlay';
import type { Stage } from '../render/stage';
import { theme, tileColor } from '../render/theme';
import type { MechanismView, ViewHost } from '../render/types';
import { LEVELS, type LevelSpec } from './levels';
import { advanceAfter } from './progression';
import { audio } from './audio';
import { loadMuted, loadProgress, saveMuted, saveProgress } from './progress';

/** A mounted level, stripped of its state type so the game loop stays generic. */
interface RunningLevel {
  play(move: Move): void;
  tick(dtMs: number): void;
  /** Presentation only: a finished level keeps animating, the sim stays frozen. */
  tickView(dtMs: number): void;
  pointer(point: Point): void;
  drag(point: Point): void;
  readonly status: LevelStatus;
  readonly progress: Progress;
  readonly title: string;
  readonly copy: MechanicCopy;
  destroy(): void;
}

/** One colour per mechanic, so a level chip says which game you are opening. */
const TINTS: Record<LevelSpec['mechanic'], number> = {
  beam: tileColor.sky,
  spectrum: tileColor.violet,
  cascade: tileColor.amber,
  slide: tileColor.teal,
};

interface PointerView<S> extends MechanismView<S> {
  handlePointer(point: Point): void;
  /** Paint-like mechanics need the pointer while it is held down and moving. */
  handleDrag?(point: Point): void;
}

function mountLevel<S>(
  parent: Container,
  mechanic: Mechanic<S>,
  createView: (host: ViewHost) => PointerView<S>,
  config: unknown,
  seed: number,
  onChange: () => void,
  shake: (strength?: number) => void,
): RunningLevel {
  const session = LevelSession.start(mechanic, config, mulberry32(seed));

  const host: ViewHost = {
    play(move) {
      const result = session.act(move);
      if (!result.accepted) {
        audio.play('invalid');
        return;
      }
      audio.play('tap');
      for (const event of result.events) {
        if (event.type === 'tiles-cleared' || event.type === 'tube-complete') {
          audio.play('complete');
        }
      }
      view.sync(session.state, result.events);
      onChange();
    },
    shake,
  };

  const view = createView(host);
  parent.addChild(view.container);
  view.sync(session.state, []);

  return {
    play: (move) => host.play(move),
    tick(dtMs) {
      view.tick(dtMs);
      const events = session.tick(dtMs);
      if (events.length > 0) {
        view.sync(session.state, events);
      }
    },
    /** Presentation only: lets a finished level's animations finish. */
    tickView(dtMs: number) {
      view.tick(dtMs);
    },
    pointer: (point) => view.handlePointer(point),
    drag: (point) => view.handleDrag?.(point),
    get status() {
      return session.status;
    },
    get progress() {
      return session.progress;
    },
    title: mechanic.title,
    copy: mechanic.copy,
    destroy() {
      parent.removeChild(view.container);
      view.destroy();
    },
  };
}

function mountSpec(
  parent: Container,
  spec: LevelSpec,
  shake: (strength?: number) => void,
  onChange: () => void,
): RunningLevel {
  switch (spec.mechanic) {
    case 'beam':
      return mountLevel(
        parent,
        beamMechanic,
        (host) => new BeamView(host),
        spec.options,
        spec.seed,
        onChange,
        shake,
      );
    case 'spectrum':
      return mountLevel(
        parent,
        spectrumMechanic,
        (host) => new SpectrumView(host),
        spec.options,
        spec.seed,
        onChange,
        shake,
      );
    case 'cascade':
      return mountLevel(
        parent,
        cascadeMechanic,
        (host) => new CascadeView(host),
        spec.options,
        spec.seed,
        onChange,
        shake,
      );
    case 'slide':
      return mountLevel(
        parent,
        slideMechanic,
        (host) => new SlideView(host),
        spec.options,
        spec.seed,
        onChange,
        shake,
      );
    default: {
      const unreachable: never = spec;
      throw new Error(`unknown mechanic: ${JSON.stringify(unreachable)}`);
    }
  }
}

/**
 * Drives the whole session: level rotation, HUD, end-of-level panel and saved
 * progress. It knows nothing about any individual mechanic.
 */
export class Play {
  private readonly levelLayer = new Container();
  private readonly hud = new Hud();
  private readonly overlay = new StatusOverlay();
  private readonly menu = new MenuScreen((index) => this.start(index));
  private readonly bursts = new BurstLayer();
  private readonly tints = LEVELS.map((spec) => TINTS[spec.mechanic]);

  private current: RunningLevel | null = null;
  private levelIndex = 0;
  private outcome: 'won' | 'lost' | null = null;
  private lastProgressKey = '';
  /** Bumped on every start/showMenu so stale transition tweens drop out. */
  private startToken = 0;
  private readonly tweens: Tween[] = [];
  private victory: { elapsed: number; total: number; stage: number } | null = null;
  /** True while a fade-out runs: the old level must not re-trigger victory. */
  private settling = false;

  constructor(private readonly stage: Stage) {
    stage.setBackground(createBackdrop());
    stage.addLayer(this.levelLayer);
    stage.addLayer(this.bursts.container);
    stage.addLayer(this.hud.container);
    stage.addLayer(this.overlay.container);
    stage.addLayer(this.menu.container);
    this.hud.container.visible = false;
    audio.setMuted(loadMuted());
    this.hud.setMuted(audio.isMuted);
    stage.onPointer((point) => this.handlePointer(point));
    stage.onDrag((point) => {
      if (!this.overlay.isOpen && this.current?.status === 'playing') {
        this.current.drag(point);
      }
    });
    stage.onTick((dtMs) => this.tick(dtMs));
  }

  /** The title screen: the game needs a door, not just a level. */
  showMenu(): void {
    this.startToken += 1;
    this.tweens.length = 0;
    this.settling = false;
    this.victory = null;
    this.levelLayer.alpha = 1;
    this.levelLayer.position.y = 0;
    this.current?.destroy();
    this.current = null;
    this.overlay.hide();
    this.outcome = null;
    this.hud.container.visible = false;
    this.menu.show(loadProgress().unlocked, this.tints);
  }

  start(index: number): void {
    const bounded = Math.max(0, Math.min(index, LEVELS.length - 1));
    const spec = LEVELS[bounded];
    if (!spec) {
      throw new Error('no levels configured');
    }

    this.startToken += 1;
    const token = this.startToken;
    // Stale fade/slide tweens from an interrupted transition must not fight
    // the new one for alpha and position.
    this.tweens.length = 0;
    this.menu.hide();
    this.overlay.hide();
    this.outcome = null;
    this.victory = null;
    this.levelIndex = bounded;
    this.lastProgressKey = '';
    this.hud.container.visible = true;

    const mount = (): void => {
      this.settling = false;
      this.current?.destroy();
      this.current = null;
      this.current = mountSpec(
        this.levelLayer,
        spec,
        (strength) => this.stage.shake(strength),
        () => this.refreshHud(),
      );
      // The new level slides up into place instead of appearing out of nowhere.
      this.levelLayer.alpha = 0;
      this.levelLayer.position.y = 36;
      this.tweens.push(
        new Tween({
          duration: motion.slow,
          easing: easing.out,
          onUpdate: (v) => {
            this.levelLayer.alpha = v;
            this.levelLayer.position.y = 36 * (1 - v);
          },
          onComplete: () => {
            this.levelLayer.alpha = 1;
            this.levelLayer.position.y = 0;
          },
        }),
      );
      this.refreshHud();
    };

    if (this.current) {
      // Fade the old level out first; the mount happens on completion. While
      // the fade runs, the old level is inert: it cannot re-trigger the
      // victory beat and stack a second level advance on the first.
      this.settling = true;
      this.tweens.push(
        new Tween({
          duration: motion.fast,
          easing: easing.in,
          onUpdate: (v) => {
            this.levelLayer.alpha = 1 - v;
          },
          onComplete: () => {
            if (token === this.startToken) {
              mount();
            }
          },
        }),
      );
    } else {
      mount();
    }
  }

  private refreshHud(): void {
    if (!this.current) {
      return;
    }
    const progress = this.current.progress;
    const key = `${this.levelIndex}:${progress.done}:${progress.total}`;
    if (key === this.lastProgressKey) {
      return;
    }
    this.lastProgressKey = key;
    this.hud.sync(this.levelIndex + 1, this.current.title, progress);
  }

  private tick(dtMs: number): void {
    this.bursts.update(dtMs);
    this.menu.update(dtMs);
    this.overlay.update(dtMs);
    this.hud.update(dtMs);
    for (let index = this.tweens.length - 1; index >= 0; index -= 1) {
      const tween = this.tweens[index]!;
      tween.update(dtMs);
      if (tween.done) {
        this.tweens.splice(index, 1);
      }
    }
    if (!this.settling) {
      this.updateVictory(dtMs);
    }

    const current = this.current;
    if (!current || this.overlay.isOpen || this.menu.isOpen) {
      return;
    }

    // A finished level is frozen: no simulation tick, no input, no HUD churn
    // while the victory beat and the transition play out. Presentation keeps
    // running, though: a victory move's travel/reveal animations must finish
    // instead of freezing mid-flight under the overlay.
    const status = current.status;
    if (status !== 'playing') {
      current.tickView(dtMs);
      if (!this.settling) {
        this.beginVictory(status);
      }
      return;
    }

    current.tick(dtMs);
    this.refreshHud();
  }

  /**
   * The level is over: hold the board for a beat with staggered light bursts,
   * then raise the panel. Winning gets the longer, louder beat.
   */
  private beginVictory(status: 'won' | 'lost'): void {
    if (this.victory) {
      return;
    }
    this.outcome = status;
    audio.play(status === 'won' ? 'win' : 'lose');
    this.victory = { elapsed: 0, total: status === 'won' ? 750 : 250, stage: 0 };
  }

  private static readonly VICTORY_SPOTS: readonly { x: number; y: number; color: number }[] = [
    { x: LOGICAL_WIDTH * 0.3, y: 500, color: theme.accent },
    { x: LOGICAL_WIDTH * 0.72, y: 440, color: theme.success },
    { x: LOGICAL_WIDTH * 0.5, y: 560, color: tileColor.amber },
  ];

  private updateVictory(dtMs: number): void {
    const victory = this.victory;
    if (!victory) {
      return;
    }
    victory.elapsed += dtMs;

    if (this.outcome === 'won') {
      const spots = Play.VICTORY_SPOTS;
      while (victory.stage < spots.length && victory.elapsed >= victory.stage * 160) {
        const spot = spots[victory.stage]!;
        this.bursts.spawn(spot.x, spot.y, spot.color, 14);
        victory.stage += 1;
      }
    }

    if (victory.elapsed < victory.total) {
      return;
    }
    this.victory = null;

    const current = this.current;
    if (!current) {
      return;
    }
    const status = this.outcome ?? 'lost';
    const progress = current.progress;
    const copy = current.copy;
    const isFinalWin = status === 'won' && this.levelIndex === LEVELS.length - 1;
    this.overlay.show(
      status,
      isFinalWin
        ? 'PRISM COMPLETE'
        : status === 'won'
          ? copy.wonTitle
          : copy.lostTitle,
      isFinalWin
        ? `All ${LEVELS.length} levels clear`
        : `${progress.done} / ${progress.total} ${copy.unit}`,
      isFinalWin,
    );
  }

  private handlePointer(point: Point): void {
    // Any tap is a valid gesture to create or resume the audio context.
    audio.unlock();

    if (this.menu.isOpen) {
      this.menu.handlePointer(point);
      return;
    }

    if (this.hud.hitMenu(point)) {
      this.showMenu();
      return;
    }

    if (this.hud.hitMute(point)) {
      const muted = !audio.isMuted;
      audio.setMuted(muted);
      saveMuted(muted);
      this.hud.setMuted(muted);
      return;
    }

    if (this.hud.hitMute(point)) {
      const muted = !audio.isMuted;
      audio.setMuted(muted);
      saveMuted(muted);
      this.hud.setMuted(muted);
      return;
    }

    if (this.overlay.isOpen) {
      const action = this.overlay.handlePointer(point);
      if (action === 'menu') {
        this.showMenu();
        return;
      }
      if (action === 'next') {
        const advance = advanceAfter(this.levelIndex, this.outcome ?? 'lost', LEVELS.length);
        saveProgress({ unlocked: advance.unlocked });
        if (this.outcome === 'won' && advance.nextIndex === this.levelIndex) {
          // The last level is clear: advanceAfter clamps to the same index,
          // and there is nothing after it but the menu.
          this.showMenu();
          return;
        }
        this.start(advance.nextIndex);
      }
      return;
    }

    // Taps only reach a live board: never a finished level during the
    // victory beat or a transition.
    if (this.current && this.current.status === 'playing') {
      this.current.pointer(point);
    }
    this.refreshHud();
  }
}

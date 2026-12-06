import { Container } from 'pixi.js';
import { mulberry32 } from '../core/rng';
import { LevelSession } from '../core/session';
import type { LevelStatus, Mechanic, MechanicCopy, Move, Progress } from '../core/types';
import { blastMechanic } from '../mechanics/blast/sim';
import { BlastView } from '../mechanics/blast/view';
import { tubeSortMechanic } from '../mechanics/tube-sort/sim';
import { TubeSortView } from '../mechanics/tube-sort/view';
import { antsMechanic } from '../mechanics/ants/sim';
import { AntsView } from '../mechanics/ants/view';
import { createBackdrop } from '../render/backdrop';
import { Hud } from '../render/hud';
import type { Point } from '../render/layout';
import { MenuScreen } from '../render/menu';
import { StatusOverlay } from '../render/overlay';
import type { Stage } from '../render/stage';
import { tileColor } from '../render/theme';
import type { MechanismView, ViewHost } from '../render/types';
import { LEVELS, type LevelSpec } from './levels';
import { advanceAfter } from './progression';
import { loadProgress, saveProgress } from './progress';

/** A mounted level, stripped of its state type so the game loop stays generic. */
interface RunningLevel {
  play(move: Move): void;
  tick(dtMs: number): void;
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
  blast: tileColor.coral,
  'tube-sort': tileColor.teal,
  ants: tileColor.amber,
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
        return;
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
    case 'blast':
      return mountLevel(
        parent,
        blastMechanic,
        (host) => new BlastView(host),
        spec.options,
        spec.seed,
        onChange,
        shake,
      );
    case 'tube-sort':
      return mountLevel(
        parent,
        tubeSortMechanic,
        (host) => new TubeSortView(host),
        spec.options,
        spec.seed,
        onChange,
        shake,
      );
    case 'ants':
      return mountLevel(
        parent,
        antsMechanic,
        (host) => new AntsView(host),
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
  private readonly tints = LEVELS.map((spec) => TINTS[spec.mechanic]);

  private current: RunningLevel | null = null;
  private levelIndex = 0;
  private outcome: 'won' | 'lost' | null = null;
  private lastProgressKey = '';

  constructor(private readonly stage: Stage) {
    stage.setBackground(createBackdrop());
    stage.addLayer(this.levelLayer);
    stage.addLayer(this.hud.container);
    stage.addLayer(this.overlay.container);
    stage.addLayer(this.menu.container);
    this.hud.container.visible = false;
    stage.onPointer((point) => this.handlePointer(point));
    stage.onDrag((point) => {
      if (!this.overlay.isOpen) {
        this.current?.drag(point);
      }
    });
    stage.onTick((dtMs) => this.tick(dtMs));
  }

  /** The title screen: the game needs a door, not just a level. */
  showMenu(): void {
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

    this.menu.hide();
    this.current?.destroy();
    this.current = null;
    this.overlay.hide();
    this.outcome = null;
    this.levelIndex = bounded;
    this.lastProgressKey = '';
    this.hud.container.visible = true;

    this.current = mountSpec(
      this.levelLayer,
      spec,
      (strength) => this.stage.shake(strength),
      () => this.refreshHud(),
    );
    this.refreshHud();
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
    this.hud.update(this.levelIndex + 1, this.current.title, progress);
  }

  private tick(dtMs: number): void {
    const current = this.current;
    if (!current || this.overlay.isOpen || this.menu.isOpen) {
      return;
    }

    current.tick(dtMs);
    this.refreshHud();

    const status = current.status;
    if (status === 'playing') {
      return;
    }

    this.outcome = status;
    const progress = current.progress;
    const copy = current.copy;
    this.overlay.show(
      status,
      status === 'won' ? copy.wonTitle : copy.lostTitle,
      `${progress.done} / ${progress.total} ${copy.unit}`,
    );
  }

  private handlePointer(point: Point): void {
    if (this.menu.isOpen) {
      this.menu.handlePointer(point);
      return;
    }

    if (this.hud.hitMenu(point)) {
      this.showMenu();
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
        this.start(advance.nextIndex);
      }
      return;
    }

    this.current?.pointer(point);
    this.refreshHud();
  }
}

import { Play } from './game/play';
import { loadProgress } from './game/progress';
import { Stage } from './render/stage';

const host = document.getElementById('stage');
if (!(host instanceof HTMLElement)) {
  throw new Error('missing #stage host element');
}

/** On a phone there is no console: surface a fatal error on screen instead. */
function showFatal(message: string): void {
  const banner = document.createElement('pre');
  banner.textContent = `Something broke:\n${message}`;
  banner.style.cssText =
    'position:fixed;inset:auto 16px 16px;margin:0;padding:16px;border-radius:12px;' +
    'background:#2a1020;color:#ffb4b4;font:13px/1.4 ui-monospace,monospace;white-space:pre-wrap;z-index:9';
  document.body.appendChild(banner);
}

window.addEventListener('error', (event) => showFatal(event.error?.message ?? event.message));
window.addEventListener('unhandledrejection', (event) =>
  showFatal(event.reason instanceof Error ? event.reason.message : String(event.reason)),
);

const stage = await Stage.create(host);
const play = new Play(stage);

// ?level=3 jumps straight to a level. Useful for testing a mechanic in
// isolation and for sharing a specific level.
const requested = new URLSearchParams(window.location.search).get('level');
const level = requested === null ? Number.NaN : Number(requested);

// An explicit level always wins, even level 1: the menu is the default entry.
if (Number.isInteger(level) && level > 0) {
  play.start(level - 1);
} else {
  void loadProgress;
  play.showMenu();
}

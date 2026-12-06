import { Play } from './game/play';
import { Stage } from './render/stage';

const host = document.getElementById('stage');
if (!(host instanceof HTMLElement)) {
  throw new Error('missing #stage host element');
}

/** On a phone there is no console: surface a fatal error on screen instead. */
function showFatal(message: string): void {
  const banner = document.createElement('div');
  banner.setAttribute('role', 'alert');

  const title = document.createElement('div');
  title.textContent = 'Something broke';
  title.style.cssText = 'font-weight:800;margin-bottom:6px;color:#f4f1ff;';

  const detail = document.createElement('div');
  detail.textContent = message;
  detail.style.cssText = 'color:#9a92b8;white-space:pre-wrap;';

  banner.append(title, detail);
  banner.style.cssText =
    'position:fixed;inset:auto 16px 16px;margin:0;padding:16px 18px;border-radius:16px;' +
    'background:#1f1b30;border:1px solid #2e2846;box-shadow:0 8px 24px rgba(4,3,10,0.5);' +
    'font:600 14px/1.5 "SF Pro Rounded","Segoe UI",system-ui,-apple-system,sans-serif;' +
    'max-width:560px;z-index:20';
  document.body.appendChild(banner);
}

window.addEventListener('error', (event) => showFatal(event.error?.message ?? event.message));
window.addEventListener('unhandledrejection', (event) =>
  showFatal(event.reason instanceof Error ? event.reason.message : String(event.reason)),
);

const stage = await Stage.create(host);
const play = new Play(stage);

// ?level=3 jumps straight to a level, but only in dev builds: shipping it
// would leak a debug affordance into the product.
if (import.meta.env.DEV) {
  const requested = new URLSearchParams(window.location.search).get('level');
  const level = requested === null ? Number.NaN : Number(requested);
  if (Number.isInteger(level) && level > 0) {
    play.start(level - 1);
  } else {
    play.showMenu();
  }
} else {
  play.showMenu();
}

// The splash stood in for the blank frame; fade it out once the game is live.
const splash = document.getElementById('splash');
if (splash instanceof HTMLElement) {
  splash.classList.add('splash-hidden');
  window.setTimeout(() => splash.remove(), 400);
}
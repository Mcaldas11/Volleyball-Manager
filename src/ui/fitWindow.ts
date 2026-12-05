/**
 * Lays the game out to what can actually be seen of the window.
 *
 * A browser reports its whole viewport as 100vh — but a window bigger than
 * the screen it is on (carried over from a bigger monitor, or left behind by
 * a change of resolution or scaling), or one reaching down under the
 * taskbar, shows less than that, and the bottom of every screen — the end of
 * the sidebar, a message's buttons — would be out of sight. `--app-h` is the
 * height that can be seen, kept up to date as the window moves and resizes;
 * the stylesheet lays everything out to it.
 */

import { fittingScale, setScale } from './preferences.ts';

/** The shorter side of a phone's screen, CSS px, at most: a small tablet's is 600 or more. */
export const PHONE_MAX = 540;

/** The narrowest the screens are laid out for: a touch screen narrower than this is drawn at it, shrunk to fit. */
export const TOUCH_LAYOUT_W = 1100;

/** A phone or a tablet: a touch screen, no mouse. */
function touchScreen(): boolean {
  return window.matchMedia?.('(pointer: coarse)').matches === true && window.matchMedia?.('(any-pointer: fine)').matches !== true;
}

/** Whether this is a phone (by its screen, not the window the page is drawn at), and held upright. */
function phoneScreen(): { phone: boolean; upright: boolean } {
  const s = window.screen;
  const phone = touchScreen() && Math.min(s.width, s.height) <= PHONE_MAX;
  return { phone, upright: phone && window.matchMedia?.('(orientation: portrait)').matches === true };
}

/**
 * On a touch screen narrower than the screens are laid out for, the page is drawn that wide and
 * the browser shrinks it to the screen: a phone on its side or a tablet held upright shows every
 * screen whole, as on a computer. A phone held upright is asked to turn (mobile.css), at its own width.
 */
function fitTouchViewport(): void {
  const meta = document.querySelector<HTMLMetaElement>('meta[name="viewport"]');
  if (meta === null) return;
  const s = window.screen;
  const landscape = window.matchMedia?.('(orientation: landscape)').matches === true;
  const across = landscape ? Math.max(s.width, s.height) : Math.min(s.width, s.height);
  const { phone, upright } = phoneScreen();
  const content = touchScreen() && !upright && across < TOUCH_LAYOUT_W
    ? `width=${TOUCH_LAYOUT_W}, viewport-fit=cover`
    : 'width=device-width, initial-scale=1.0, viewport-fit=cover';
  if (meta.content !== content) meta.content = content;
  document.documentElement.classList.toggle('phone', phone);
  document.documentElement.classList.toggle('phone-portrait', upright);
}

/** The window's visible height, CSS px. */
export function visibleHeight(): number {
  const de = document.documentElement;
  let h = Math.min(
    window.innerHeight,
    de.clientHeight > 0 ? de.clientHeight : Infinity,
    window.visualViewport?.height ?? Infinity,
  );
  // How much of the window hangs below the screen's usable bottom — the
  // taskbar, or the edge of the screen itself.
  const s = window.screen as Screen & { availTop?: number };
  // Full screen (the game's own button or F11), or a window covering the whole screen: nothing hides below it.
  const fullscreen = document.fullscreenElement !== null ||
    (window.screenY <= 0 && Math.abs(window.outerHeight - s.height) <= 2) ||
    window.innerHeight >= s.height - 2;
  if (!fullscreen && s.availHeight > 0 && window.outerHeight >= window.innerHeight * 0.5 && window.innerWidth > 0) {
    // Screen coordinates are in device-independent pixels; the page's, zoomed.
    const zoom = Math.max(0.25, Math.min(5, window.outerWidth / window.innerWidth));
    const below = window.screenY + window.outerHeight - ((s.availTop ?? 0) + s.availHeight);
    // A maximised window's frame hangs a few pixels off every edge — that hides nothing.
    if (below > 12) h -= below / zoom;
  }
  return Math.max(360, Math.round(h));
}

/** Keep `--app-h` on the document to the visible height, from now on. */
export function watchWindowFit(): void {
  let last = '';
  const fit = (): void => {
    // A phone: laid out for it held sideways (mobile.css), and asked to be turned when held upright.
    fitTouchViewport();
    // Drawn larger (see preferences.ts) — as far as the window has room — the page has that much
    // less height to fill.
    const seen = visibleHeight();
    const z = fittingScale(window.innerWidth, seen);
    const h = Math.round(seen / z);
    const key = `${h}:${z}:${window.innerWidth}`;
    if (key === last) return;
    last = key;
    setScale(z);
    document.documentElement.style.setProperty('--app-h', `${h}px`);
    // A short window: the sidebar trades its group titles for rules (styles.css).
    document.documentElement.classList.toggle('short-window', h <= 820);
  };
  fit();
  window.addEventListener('resize', fit);
  window.visualViewport?.addEventListener('resize', fit);
  // Into or out of full screen: at once, not when the next resize gets round to it.
  document.addEventListener('fullscreenchange', () => { fit(); requestAnimationFrame(fit); window.setTimeout(fit, 250); });
  // Moving a window to another screen, or the taskbar coming and going, fires no resize.
  window.setInterval(fit, 1500);
}

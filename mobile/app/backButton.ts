/*
 * The phone's Back button (MainActivity.java asks the page about it): it closes whatever is open,
 * as Escape does on the computer, or goes back a screen. Only with nothing left to go back to does
 * the game step aside, and even then it stays as it was, to come back to.
 */

import { game, watchAutoSave } from '../src/ui/state.ts';

/** What is open over the game, the last one first: Escape closes it, as on the computer. */
const OPEN = [
  '.lv-quicksub', '.lv-profile', '.lv-overlay', '.menu-pop', '.dd-menu', '.modal-overlay', '.hol-overlay',
  '.walk-out', '.md-overlay', '[role="dialog"]',
].join(',');

function isShown(e: Element): boolean {
  return e instanceof HTMLElement && e.checkVisibility();
}

/** Back pressed: whether the game took care of it. */
export function handleBack(): boolean {
  const open = [...document.querySelectorAll(OPEN)].filter(isShown);
  if (open.length > 0) {
    const before = open.length;
    const target = document.activeElement ?? document.body;
    target.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true }));
    // Something that doesn't close with Escape: its own close button.
    const still = [...document.querySelectorAll(OPEN)].filter(isShown);
    if (still.length >= before) {
      const top = still[still.length - 1];
      const close = top.querySelector<HTMLElement>('button[title="Close"], .icon-btn[title="Close"], button[aria-label="Close"]');
      close?.click();
    }
    return true;
  }
  // A screen of the game: back to the one before it. (Not during a match, which has no screen before it.)
  if (game.matchday === null && game.canGoBack()) {
    game.back();
    return true;
  }
  // A wizard's own Back (a new career, the saved careers): as if pressed.
  const back = [...document.querySelectorAll<HTMLButtonElement>('button')]
    .find((b) => isShown(b) && !b.disabled && b.innerText.trim() === 'Back');
  if (back !== undefined) {
    back.click();
    return true;
  }
  return game.world !== null;
}

export function watchBackButton(): void {
  (window as unknown as { __vmBack: () => boolean }).__vmBack = handleBack;
  watchAutoSave();
}

/**
 * Whether the on-screen keyboard is up, and how much of the window it covers. Ported from Kanjiba's src/viewport.ts.
 *
 * Publishes two facts on <html>, because browsers react to a keyboard in two ways:
 *
 *   data-keyboard="open"   whenever a keyboard is up, however the browser reacted. The tab bar and the FABs hide on it,
 *                          so the reply bar and sheets get the room.
 *   --eco-keyboard-inset   pixels of the layout viewport the keyboard covers. Non-zero only when the layout viewport did
 *                          not shrink by itself (iOS, or a browser ignoring interactive-widget). Anything pinned to the
 *                          bottom adds it to its offset.
 *
 * With `interactive-widget=resizes-content` (index.html), Chrome on Android shrinks the layout viewport: `position:
 * fixed; bottom: 0` already sits on the keyboard, so the inset stays 0 and only the shrink, seen while a text field has
 * focus, says the keyboard is open. Focus is what tells a keyboard apart from a collapsing URL bar or a rotation.
 */

import { watchFocus } from './focusclear';

/** Below this it is not a keyboard: a URL bar collapsing, or rubber-band scroll. */
const OPEN_FROM_PX = 120;

/** Input types that raise no keyboard. */
const NO_KEYBOARD = new Set(['button', 'checkbox', 'color', 'file', 'hidden', 'image', 'radio', 'range', 'reset', 'submit']);

function typingInto(): boolean {
  const el = document.activeElement;
  if (!(el instanceof HTMLElement) || el === document.body) return false;
  if (el instanceof HTMLTextAreaElement) return true;
  if (el instanceof HTMLInputElement) return !NO_KEYBOARD.has(el.type);
  return el.isContentEditable;
}

export function watchKeyboard(): () => void {
  const stopFocus = watchFocus();
  const viewport = window.visualViewport;
  const root = document.documentElement;
  /** The window at rest: only raised, and only while nothing is being typed into. Reset on a width change (rotation). */
  let resting = window.innerHeight;
  let restingWidth = window.innerWidth;
  let frame = 0;

  const measure = () => {
    frame = 0;
    const typing = typingInto();
    if (window.innerWidth !== restingWidth) { restingWidth = window.innerWidth; resting = window.innerHeight; }
    else if (!typing) resting = Math.max(resting, window.innerHeight);
    // offsetTop: iOS scrolls the visual viewport up to keep the field visible; what is covered is below it.
    const covered = viewport ? window.innerHeight - (viewport.height + viewport.offsetTop) : 0;
    const inset = covered >= OPEN_FROM_PX ? Math.round(covered) : 0;
    const shrank = typing && resting - window.innerHeight >= OPEN_FROM_PX;
    root.style.setProperty('--eco-keyboard-inset', `${inset}px`);
    if (inset > 0 || shrank) root.dataset.keyboard = 'open';
    else delete root.dataset.keyboard;
  };
  const schedule = () => { if (!frame) frame = requestAnimationFrame(measure); };

  window.addEventListener('resize', schedule);
  window.addEventListener('focusin', schedule);
  window.addEventListener('focusout', schedule);
  viewport?.addEventListener('resize', schedule);
  viewport?.addEventListener('scroll', schedule);
  measure();
  return () => {
    stopFocus();
    if (frame) cancelAnimationFrame(frame);
    window.removeEventListener('resize', schedule);
    window.removeEventListener('focusin', schedule);
    window.removeEventListener('focusout', schedule);
    viewport?.removeEventListener('resize', schedule);
    viewport?.removeEventListener('scroll', schedule);
  };
}

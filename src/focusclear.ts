/**
 * A field he is typing in is never behind a bar that stays put: a sheet's Save row, a card's reply area, the tab bar.
 *
 * One rule for the whole app, from what is really on the screen, so a new sheet or bar needs nothing of its own. When
 * something takes the focus, or the keyboard opens or the field grows while it has it, the page (or the sheet) is moved
 * by just what is needed to bring it out. Nothing runs while he scrolls.
 */

/** Air left between the field and the bar. */
export const GAP = 8;
interface Box { top: number; bottom: number }

/**
 * How far to scroll: positive moves the field up from under a bar at the bottom, negative down from under one at the top.
 * `mid` is the middle of what is visible, which tells the two apart when the field lies wholly under the bar. A field
 * taller than the room keeps its end in view, since that is where he types.
 */
export function nudge(field: Box, bar: Box, mid: number): number {
  const below = (bar.top + bar.bottom) / 2 >= mid;
  const over = below ? field.bottom - bar.top : bar.bottom - field.top;
  if (over <= 0) return 0;
  return below ? Math.ceil(over + GAP) : -Math.ceil(over + GAP);
}

/** The bar lying on top of the field, if any. */
export function barOver(el: Element): Element | null {
  const r = el.getBoundingClientRect();
  const x = r.left + Math.min(r.width / 2, 60);
  for (const y of [r.bottom - 3, (r.top + r.bottom) / 2, r.top + 3]) {
    for (const top of document.elementsFromPoint(x, y)) {
      if (top === el || el.contains(top) || top.contains(el)) break;
      for (let n: Element | null = top; n && !n.contains(el); n = n.parentElement) {
        const p = getComputedStyle(n).position;
        if (p === 'fixed' || p === 'sticky') return n;
      }
    }
  }
  return null;
}

function scrollerOf(el: Element): Element {
  for (let n = el.parentElement; n && n !== document.body && n !== document.documentElement; n = n.parentElement) {
    if (/auto|scroll/.test(getComputedStyle(n).overflowY) && n.scrollHeight > n.clientHeight) return n;
  }
  return document.scrollingElement ?? document.documentElement;
}

export function clearFocus(): void {
  const el = document.activeElement;
  // A tap on a button moves nothing; a field, or a control reached with the keyboard, does.
  if (!el || el === document.body || !el.matches(':focus-visible')) return;
  const seen = Math.min(window.innerHeight, window.visualViewport?.height ?? Infinity);
  // The keyboard came up over it: Chrome scrolls by itself, and not every browser does.
  if (el.getBoundingClientRect().bottom > seen) el.scrollIntoView({ block: 'nearest' });
  const bar = barOver(el);
  if (bar) scrollerOf(el).scrollTop += nudge(el.getBoundingClientRect(), bar.getBoundingClientRect(), seen / 2);
}

/** A change of height this big is a keyboard, not an address bar folding while he scrolls. */
const KEYBOARD_PX = 120;

export function watchFocus(): () => void {
  let height = window.innerHeight;
  let timer = 0;
  // Once for the browser's own scroll, once after the keyboard has finished coming up.
  const soon = () => { requestAnimationFrame(clearFocus); window.clearTimeout(timer); timer = window.setTimeout(clearFocus, 350); };
  const resized = () => {
    const h = Math.min(window.innerHeight, window.visualViewport?.height ?? Infinity);
    if (Math.abs(h - height) < KEYBOARD_PX) return;
    height = h;
    soon();
  };
  const typed = () => requestAnimationFrame(clearFocus);
  window.addEventListener('focusin', soon);
  window.addEventListener('input', typed);
  window.addEventListener('resize', resized);
  window.visualViewport?.addEventListener('resize', resized);
  return () => {
    window.clearTimeout(timer);
    window.removeEventListener('focusin', soon);
    window.removeEventListener('input', typed);
    window.removeEventListener('resize', resized);
    window.visualViewport?.removeEventListener('resize', resized);
  };
}

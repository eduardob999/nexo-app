import { useLayoutEffect, type ReactNode } from 'react';
import { placeScroll, takeMove } from '../nav';

/** What stays put while a screen arrives: the header with Back, and everything pinned to the bottom. */
const PINNED = '.thread-top, .reply-bar, .to-latest';

/**
 * The new screen is on the page at once and slides in a little. The browser's own view transitions did this until
 * 24 Dec 2026: taking a picture of both screens held the new one back by about 65 ms on a slow phone, with or without the
 * travelling title.
 */
function arrive(dir: 'forward' | 'back'): void {
  if (document.documentElement.dataset.desk) return;      // side by side at a computer: nothing comes in from anywhere
  const screen = document.querySelector<HTMLElement>('main.screen');
  if (!screen || typeof screen.animate !== 'function') return;
  const from = { opacity: 0.3, transform: `translateX(${dir === 'forward' ? 24 : -24}px)` };
  screen.style.overflowX = 'clip';
  const runs = [...screen.children].filter((c) => !c.matches(PINNED))
    .map((c) => c.animate([from, { opacity: 1, transform: 'none' }], { duration: 180, easing: 'cubic-bezier(0.2, 0.7, 0.2, 1)' }).finished);
  void Promise.allSettled(runs).then(() => { screen.style.overflowX = ''; });
}

/** One screen. It moves only on a change of screen (nav.ts says which way), never on data or typing. */
export function MoveScreen({ children }: { children: ReactNode }) {
  useLayoutEffect(() => {
    const was = window.history.scrollRestoration;
    window.history.scrollRestoration = 'manual';
    const stop = placeScroll();
    const dir = takeMove();
    if (dir) arrive(dir);
    return () => { stop(); window.history.scrollRestoration = was; };
  }, []);
  return <>{children}</>;
}

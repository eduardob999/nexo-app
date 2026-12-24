import type { Route } from './useHash';

/** Where a change of screen goes: into something, back out of it, or sideways between two sections. */
export type Dir = 'forward' | 'back' | 'across';

const SECTIONS = new Set(['today', 'upcoming', 'kaji', 'drafts', 'web', 'browse']);

/** One key per screen as he sees it. A tab inside Kaji or a document inside Fude is the same screen. */
export function screenKey(r: Route): string {
  return r.name === 'card' ? `card:${r.id}` : r.name === 'search' ? 'today' : r.name === 'plans' && r.id ? `plans:${r.id}` : r.name;
}

/** The screens on the way here, after going to `to`, and the direction that was. Pure. */
export function step(stack: readonly string[], to: string): { stack: string[]; dir: Dir } {
  const from = stack[stack.length - 1] ?? '';
  const back = stack.length > 1 && stack[stack.length - 2] === to;
  const dir: Dir = SECTIONS.has(from) && SECTIONS.has(to) ? 'across' : back ? 'back' : 'forward';
  return { stack: back ? stack.slice(0, -1) : [...stack, to].slice(-30), dir };
}

let stack: string[] = [];
const kept = new Map<string, number>();
/** Where the screen being shown should start: 0, or where he left it when he comes back to it. */
let target = 0;

export function startAt(key: string): void { if (stack.length === 0) stack = [key]; }

export function navigate(to: string, y: number): Dir {
  const from = stack[stack.length - 1];
  if (from) kept.set(from, y);
  const n = swapping ? { stack: [...stack.slice(0, -1), to], dir: 'forward' as Dir } : step(stack, to);
  swapping = false;
  stack = n.stack;
  back = n.dir === 'back';
  target = n.dir === 'back' ? kept.get(to) ?? 0 : 0;
  return n.dir;
}

/** Goes to another card in the place of this one, so Back still leads to the list he came from. */
let swapping = false;
export function swapTo(href: string): void {
  if (window.location.hash === href) return;
  swapping = true;
  window.location.replace(href);
}

/** Whether the screen being shown has to start further down than its top. */
export const returning = (): boolean => target > 0;
/** He pressed Back to the screen being shown, rather than going to it anew. */
let back = false;
export const cameBack = (): boolean => back;

/** One step back inside the app, or Today when this screen was opened directly (a notification, a link). */
export function goBack(): void {
  if (stack.length < 2) { window.location.hash = '#/'; return; }
  const was = window.location.hash;
  window.history.back();
  window.setTimeout(() => { if (window.location.hash === was) window.location.hash = '#/'; }, 400);
}

/** Puts the page where it belongs once the new screen is laid out, and keeps trying while a list is still filling in. */
export function placeScroll(): () => void {
  const y = target;
  window.scrollTo(0, y);
  if (y === 0 || Math.abs(window.scrollY - y) < 2) return () => {};
  let left = 40;
  let id = 0;
  const stop = () => { cancelAnimationFrame(id); window.removeEventListener('touchstart', stop); window.removeEventListener('wheel', stop); };
  const again = () => { window.scrollTo(0, y); if (Math.abs(window.scrollY - y) >= 2 && left-- > 0) id = requestAnimationFrame(again); else stop(); };
  window.addEventListener('touchstart', stop, { passive: true });
  window.addEventListener('wheel', stop, { passive: true });
  id = requestAnimationFrame(again);
  return stop;
}

/** The way the next screen should arrive. Taken once, by the screen that arrives, so nothing moves later on data. */
let move: 'forward' | 'back' | null = null;
export function willMove(dir: 'forward' | 'back' | null): void { move = dir; }
export function takeMove(): 'forward' | 'back' | null { const m = move; move = null; return m; }

/** No movement in the background or when he asked for less motion. */
export function canAnimate(): boolean {
  try { return document.visibilityState === 'visible' && !window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; }
}

import { useRef, type PointerEvent as RPE } from 'react';

/** Starts this close to a side belong to Android's back gesture. */
export const EDGE = 28;
/** Travel before the gesture is called sideways or vertical. */
const SLOP = 10;
/** How far the row has to go for a release to act. */
export const ACT = 92;

/** What a finger's first movement means: a sideways swipe, a scroll (leave it alone), or not decided yet. */
export function axis(dx: number, dy: number): 'x' | 'y' | null {
  const ax = Math.abs(dx); const ay = Math.abs(dy);
  if (ax < SLOP && ay < SLOP) return null;
  return ax > ay * 1.4 ? 'x' : 'y';
}

/** Whether a touch starting at x may swipe a row at all. */
export const mayStart = (x: number, width: number): boolean => x >= EDGE && x <= width - EDGE;

/** The row follows the finger to the acting point, then resists. A side with no action barely moves. */
export function travel(dx: number, allowed: boolean): number {
  const a = Math.abs(dx);
  if (!allowed) return Math.sign(dx) * Math.min(14, a * 0.12);
  return Math.sign(dx) * (a <= ACT ? a : ACT + (a - ACT) * 0.55);
}

export function outcome(dx: number, right: boolean, left: boolean): 'right' | 'left' | null {
  if (dx >= ACT && right) return 'right';
  if (dx <= -ACT && left) return 'left';
  return null;
}

const tick = () => { try { navigator.vibrate?.(12); } catch { /* not everywhere */ } };
const still = () => { try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; } };

interface Options {
  /** Swipe right. */
  onRight?: (() => void) | undefined;
  /** Swipe left. */
  onLeft?: (() => void) | undefined;
  /** The row leaves when swiped right. Not set when the action asks a question first, so the row stays under it. */
  leaves?: boolean;
  off?: boolean;
}

/**
 * Swipe for one list row, touch only. The styles are set on the element directly, so a drag never renders React.
 * The browser keeps vertical scrolling (`touch-action: pan-y` on .swipes) and cancels the pointer when it takes over.
 */
export function useSwipe({ onRight, onLeft, leaves = true, off = false }: Options) {
  const g = useRef<{ id: number; x: number; y: number; on: boolean; dx: number; armed: boolean } | null>(null);
  /** Set when a swipe has just ended: the click the browser may still send is not a tap. */
  const ate = useRef(0);

  const clear = (el: HTMLElement) => { el.style.transform = ''; delete el.dataset['swipe']; delete el.dataset['armed']; };
  const settle = (el: HTMLElement, to: number, then?: () => void) => {
    const ms = still() ? 0 : to === 0 ? 220 : 170;
    el.style.transition = ms ? `transform ${ms}ms ${to === 0 ? 'cubic-bezier(.2,.9,.25,1.12)' : 'cubic-bezier(.4,0,1,1)'}` : 'none';
    el.style.transform = to === 0 ? 'translateX(0)' : `translateX(${to}px)`;
    window.setTimeout(() => { then?.(); if (to === 0) { el.style.transition = ''; if (!g.current) clear(el); } }, ms);
  };

  if (off || (!onRight && !onLeft)) return {};
  return {
    onPointerDown: (e: RPE<HTMLElement>) => {
      if ((e.target as HTMLElement).closest('textarea, input, .row-said')) return;   // choosing text is not a swipe
      if (e.pointerType === 'mouse' || !e.isPrimary || !mayStart(e.clientX, window.innerWidth)) return;
      g.current = { id: e.pointerId, x: e.clientX, y: e.clientY, on: false, dx: 0, armed: false };
    },
    onPointerMove: (e: RPE<HTMLElement>) => {
      const s = g.current;
      if (!s || s.id !== e.pointerId) return;
      const dx = e.clientX - s.x;
      const el = e.currentTarget;
      if (!s.on) {
        const a = axis(dx, e.clientY - s.y);
        if (a === null) return;
        if (a === 'y') { g.current = null; return; }
        s.on = true;
        s.x += Math.sign(dx) * SLOP;   // so the row starts from where it is, not with a jump
        try { el.setPointerCapture(e.pointerId); } catch { /* the drag still works while over the row */ }
        el.style.transition = 'none';
      }
      s.dx = e.clientX - s.x;
      const allowed = s.dx > 0 ? !!onRight : !!onLeft;
      el.dataset['swipe'] = s.dx > 0 ? 'right' : 'left';
      el.style.transform = `translateX(${travel(s.dx, allowed)}px)`;
      const armed = outcome(s.dx, !!onRight, !!onLeft) !== null;
      if (armed !== s.armed) { s.armed = armed; if (armed) { el.dataset['armed'] = ''; tick(); } else delete el.dataset['armed']; }
    },
    onPointerUp: (e: RPE<HTMLElement>) => {
      const s = g.current;
      g.current = null;
      if (!s?.on || s.id !== e.pointerId) return;
      ate.current = Date.now();
      const el = e.currentTarget;
      const act = outcome(s.dx, !!onRight, !!onLeft);
      if (act === 'right' && leaves) {
        // Out, then act. If the row is still there a moment later (nothing closed it), it comes back.
        settle(el, el.offsetWidth, () => { onRight?.(); window.setTimeout(() => { if (el.isConnected) settle(el, 0); }, 500); });
        return;
      }
      settle(el, 0);
      if (act === 'right') onRight?.();
      else if (act === 'left') onLeft?.();
    },
    onPointerCancel: (e: RPE<HTMLElement>) => {
      const s = g.current;
      g.current = null;
      if (s?.on) settle(e.currentTarget, 0);
    },
    onClickCapture: (e: React.MouseEvent) => {
      if (Date.now() - ate.current < 350) { e.preventDefault(); e.stopPropagation(); }
    },
  };
}

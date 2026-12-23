import type React from 'react';
import { useEffect, useRef } from 'react';
import './sheet.css';

/** DESIGN 4: drag down past 30% of the sheet's height, or faster than 0.5 px/ms, and it closes. */
export const DRAG_CLOSE_FRACTION = 0.3;
export const DRAG_CLOSE_SPEED = 0.5;
/** The closing transition (--eco-dur-out). onClose runs after it, so the sheet can leave visibly. */
export const CLOSE_MS = 170;

/** Whether a finished drag on the grabber dismisses the sheet. dy is downward travel in px, ms the drag's duration. */
export function dragCloses(dy: number, height: number, ms: number): boolean {
  if (dy <= 0) return false;
  if (height > 0 && dy > height * DRAG_CLOSE_FRACTION) return true;
  return ms > 0 && dy / ms > DRAG_CLOSE_SPEED && dy > 24;
}

/** Whether a click is the second half of the double tap that closed a sheet: same spot, straight after. */
export function isEcho(a: { x: number; y: number; t: number }, b: { x: number; y: number; t: number }): boolean {
  return b.t - a.t < 350 && Math.abs(a.x - b.x) < 30 && Math.abs(a.y - b.y) < 30;
}
const spot = (e: { clientX: number; clientY: number }) => ({ x: e.clientX, y: e.clientY, t: performance.now() });

function reducedMotion(): boolean {
  try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; }
}

interface Props {
  /** Accessible name of the dialog. */
  label: string;
  onClose: () => void;
  /** Extra classes on the <dialog>. */
  className?: string;
  /** The role announced; 'alertdialog' for a confirm. */
  role?: 'dialog' | 'alertdialog';
  children: React.ReactNode;
}

/**
 * A bottom sheet on a real <dialog> opened with showModal(): Escape and the Android back gesture close it, the page behind
 * is inert, focus stays inside and goes back to whatever opened it. The children are the sheet's body as before (a form
 * or a div with class "sheet"); the grabber is drawn here and can be dragged down to dismiss.
 */
export function Sheet({ label, onClose, className = '', role = 'dialog', children }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  /** Set once a dismissal has started, so Escape, the backdrop and the close event call onClose once. */
  const leaving = useRef(false);

  const dismiss = () => {
    const d = ref.current;
    if (leaving.current) return;
    leaving.current = true;
    if (d?.open) d.close();
    const wait = reducedMotion() ? 0 : CLOSE_MS;
    window.setTimeout(() => closeRef.current(), wait);
  };

  useEffect(() => {
    const d = ref.current;
    if (!d) return undefined;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (!d.open) {
      try { d.showModal(); } catch { d.setAttribute('open', ''); }
    }
    // showModal() focuses the first control; a sheet that names a safer default (Confirm's "Keep open") marks it.
    d.querySelector<HTMLElement>('[data-autofocus]')?.focus();
      const onCancel = (e: Event) => {
      e.preventDefault();
      // A picker open inside the sheet (TimeField) closes itself on Escape; the sheet stays.
      if (d.querySelector('.time-scrim')) return;
      dismiss();
    };
    // A close the page did not ask for (a second Back press the browser will not let us cancel) still ends the sheet.
    const onClosed = () => { if (d.open) return; if (!leaving.current) { leaving.current = true; closeRef.current(); } };
    d.addEventListener('cancel', onCancel);
    d.addEventListener('close', onClosed);
    return () => {
      d.removeEventListener('cancel', onCancel);
      d.removeEventListener('close', onClosed);
      if (d.open) d.close();
      if (opener && opener.isConnected) opener.focus({ preventScroll: true });
      // A choice closes the sheet at once, so the second tap of a double tap would press what is behind it: a ring, a tab.
      const was = tapped.current;
      if (!was || performance.now() - was.t > 100) return;
      const eat = (e: MouseEvent) => { if (isEcho(was, spot(e))) { e.preventDefault(); e.stopPropagation(); } };
      window.addEventListener('click', eat, true);
      window.setTimeout(() => window.removeEventListener('click', eat, true), 350);
    };
  // Mount and unmount only: the dialog opens once per sheet.
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Backdrop: a press that starts and ends on the <dialog> itself, outside the body, which fills the dialog's box.
  const downOnBackdrop = useRef(false);
  const onPointerDown = (e: React.PointerEvent) => { downOnBackdrop.current = e.target === ref.current; };
  const tapped = useRef<ReturnType<typeof spot> | null>(null);
  const onClick = (e: React.MouseEvent) => {
    tapped.current = spot(e);
    if (e.target === ref.current && downOnBackdrop.current) dismiss();
    downOnBackdrop.current = false;
  };

  // Grabber drag: the dialog follows the finger, then either closes or springs back.
  const drag = useRef<{ y: number; t: number; id: number } | null>(null);
  const onGrabDown = (e: React.PointerEvent<HTMLDivElement>) => {
    drag.current = { y: e.clientY, t: performance.now(), id: e.pointerId };
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* not capturable: the drag still works while over it */ }
    if (ref.current) ref.current.style.transition = 'none';
  };
  const onGrabMove = (e: React.PointerEvent) => {
    const g = drag.current;
    if (!g || g.id !== e.pointerId || !ref.current) return;
    const dy = Math.max(0, e.clientY - g.y);
    ref.current.style.transform = dy ? `translateY(${dy}px)` : '';
  };
  const onGrabUp = (e: React.PointerEvent) => {
    const g = drag.current;
    drag.current = null;
    const d = ref.current;
    if (!g || !d) return;
    const dy = Math.max(0, e.clientY - g.y);
    d.style.transition = '';
    if (dragCloses(dy, d.getBoundingClientRect().height, performance.now() - g.t)) dismiss();
    else d.style.transform = '';
  };

  return (
    <dialog ref={ref} className={`eco-sheet nx-sheet ${className}`.trim()} aria-label={label} role={role === 'alertdialog' ? 'alertdialog' : undefined}
      onPointerDown={onPointerDown} onClick={onClick}>
      <div className="nx-grab-row" aria-hidden="true"
        onPointerDown={onGrabDown} onPointerMove={onGrabMove} onPointerUp={onGrabUp} onPointerCancel={onGrabUp}>
        <span className="eco-sheet__grab nx-grab" />
      </div>
      {children}
    </dialog>
  );
}

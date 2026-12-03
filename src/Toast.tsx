import { useEffect, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import { dropToast, pushToast, subscribeFlash, type Toast } from './toast';

/** Swiping a toast sideways further than this dismisses it. */
const SWIPE_PX = 64;

/**
 * Toasts above the tab bar: newest on top, at most three, each leaving on its own timer. Touching one pauses it, a
 * sideways swipe dismisses it, and an action (Undo) runs once and closes it.
 */
export function ToastHost() {
  const [list, setList] = useState<Toast[]>([]);
  useEffect(() => subscribeFlash((t) => setList((l) => pushToast(l, t))), []);
  if (list.length === 0) return null;
  return (
    <div className="toasts" role="status" aria-live="polite">
      {list.map((t) => <ToastItem key={t.id} t={t} onGone={() => setList((l) => dropToast(l, t.id))} />)}
    </div>
  );
}

function ToastItem({ t, onGone }: { t: Toast; onGone: () => void }) {
  const left = useRef(t.ms);
  const startedAt = useRef(0);
  const timer = useRef<number | undefined>(undefined);
  const drag = useRef<{ x: number; id: number } | null>(null);
  const [dx, setDx] = useState(0);

  const paused = useRef(true);
  const run = () => { if (!paused.current) return; paused.current = false; startedAt.current = Date.now(); timer.current = window.setTimeout(onGone, left.current); };
  const pause = () => { if (paused.current) return; paused.current = true; window.clearTimeout(timer.current); left.current = Math.max(800, left.current - (Date.now() - startedAt.current)); };
  useEffect(() => { run(); return () => { window.clearTimeout(timer.current); paused.current = true; }; }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const down = (e: RPointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button')) return;
    pause();
    drag.current = { x: e.clientX, id: e.pointerId };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const move = (e: RPointerEvent<HTMLDivElement>) => { if (drag.current?.id === e.pointerId) setDx(e.clientX - drag.current.x); };
  const up = (e: RPointerEvent<HTMLDivElement>) => {
    if (drag.current?.id !== e.pointerId) return;
    drag.current = null;
    if (Math.abs(dx) > SWIPE_PX) { onGone(); return; }
    setDx(0);
    run();
  };

  return (
    <div className={`toast ${t.tone}${t.action ? ' has-action' : ''}`}
      style={dx ? { transform: `translateX(${dx}px)`, opacity: Math.max(0.2, 1 - Math.abs(dx) / 200) } : undefined}
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
      onPointerEnter={(e) => { if (e.pointerType === 'mouse') pause(); }} onPointerLeave={(e) => { if (e.pointerType === 'mouse' && !drag.current) run(); }}>
      <span className="toast-text">{t.text}</span>
      {t.action ? <button type="button" className="toast-action" onClick={() => { window.clearTimeout(timer.current); t.action?.run(); onGone(); }}>{t.action.label}</button> : null}
    </div>
  );
}

import { useEffect, useRef, useState, type KeyboardEvent as RKE } from 'react';

export const HOLD_MS = 500;
/** A finger that moves this far was scrolling or swiping, not pressing. */
const SLOP = 10;

/**
 * The mark on a card (nmye3tqe7oxa): a short press is "seen", holding while the ring fills is "done". Without
 * `onSeen` a press is done, as before. A press that moves or is taken over by a scroll does neither.
 */
export function HoldRing({ title, onSeen, onDone }: { title: string; onSeen?: (() => void) | undefined; onDone: () => void }) {
  const [holding, setHolding] = useState(false);
  const timer = useRef(0);
  const from = useRef({ x: 0, y: 0 });
  /** This press has already acted or been given up, so the click that may follow it does nothing. */
  const spent = useRef(false);
  const stop = () => { window.clearTimeout(timer.current); timer.current = 0; setHolding(false); };
  useEffect(() => () => window.clearTimeout(timer.current), []);

  if (!onSeen) return <button type="button" className="ring" aria-label={`Mark done: ${title}`} onClick={onDone} />;

  const start = () => {
    stop();
    spent.current = false;
    setHolding(true);
    timer.current = window.setTimeout(() => {
      stop();
      spent.current = true;
      try { navigator.vibrate?.(20); } catch { /* not everywhere */ }
      onDone();
    }, HOLD_MS);
  };
  const giveUp = () => { if (timer.current) { stop(); spent.current = true; } };
  const isPressKey = (e: RKE) => e.key === 'Enter' || e.key === ' ';

  return (
    <button
      type="button" className={`ring hold-ring${holding ? ' holding' : ''}`} aria-label={`Seen, or hold for done: ${title}`}
      onPointerDown={(e) => { if (e.button !== 0) return; from.current = { x: e.clientX, y: e.clientY }; start(); }}
      onPointerMove={(e) => { if (Math.hypot(e.clientX - from.current.x, e.clientY - from.current.y) > SLOP) giveUp(); }}
      onPointerUp={stop}
      onPointerCancel={giveUp}
      onPointerLeave={(e) => { if (e.pointerType === 'mouse') giveUp(); }}
      onContextMenu={(e) => e.preventDefault()}
      onClick={(e) => {
        const was = spent.current;
        spent.current = false;
        // detail 0 is a screen reader or a script, which no earlier press can have spent.
        if (!was || e.detail === 0) onSeen();
      }}
      // The keyboard presses the same way, so the button's own click from these keys is held back.
      onKeyDown={(e) => { if (!isPressKey(e)) return; e.preventDefault(); e.stopPropagation(); if (!e.repeat) start(); }}
      onKeyUp={(e) => { if (!isPressKey(e)) return; e.preventDefault(); if (timer.current) { stop(); onSeen(); } spent.current = false; }}
      onBlur={giveUp}
    >
      <svg className="hold-fill" viewBox="0 0 60 60" aria-hidden="true"><circle className="hold-track" cx="30" cy="30" r="26" /><circle className="hold-arc" cx="30" cy="30" r="26" pathLength="100" /></svg>
    </button>
  );
}

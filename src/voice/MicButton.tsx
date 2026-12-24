import { useRef, useState } from 'react';
import { CANCEL_PX } from './core';
import { letGoSends, type Recorder, type RecState } from './recorder';
import { throwAway } from './useVoice';

/** A second tap this soon is the end of a double tap, not a wish to stop. */
const SETTLE_MS = 600;

/**
 * The round button. Hold it to speak and let go to send, or tap it to start and tap again to send. The same element
 * stays on the page through all of it, because a finger that is down belongs to the element it came down on.
 */
export function MicButton({ rec, state, onSend, onHold }: { rec: Recorder; state: RecState; onSend: () => void; onHold: (held: boolean, letGo: boolean) => void }) {
  const down = useRef<{ id: number; x: number; at: number } | null>(null);
  const began = useRef(0);
  const [armed, setArmed] = useState(false);
  const live = state.at === 'recording' || state.at === 'asking' || state.at === 'review';
  const begin = () => { began.current = performance.now(); void rec.start(); };
  const end = () => { if (performance.now() - began.current > SETTLE_MS && state.at !== 'asking') onSend(); };
  const free = () => { down.current = null; setArmed(false); onHold(false, false); };
  return (
    <button type="button" className={`send vx-mic ${live ? 'live' : ''} ${armed ? 'off' : ''}`} aria-label={live ? 'Stop and send the voice note' : 'Record a voice note'}
      onContextMenu={(e) => e.preventDefault()}
      onPointerDown={(e) => {
        if (live || !e.isPrimary || e.button !== 0) return;
        down.current = { id: e.pointerId, x: e.clientX, at: performance.now() };
        try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* the finger is followed while it is on the button */ }
        onHold(true, false);
        begin();
      }}
      onPointerMove={(e) => {
        const d = down.current;
        if (!d || d.id !== e.pointerId) return;
        const far = d.x - e.clientX > CANCEL_PX;
        if (far !== armed) { setArmed(far); onHold(true, far); }
      }}
      onPointerUp={(e) => {
        const d = down.current;
        if (!d || d.id !== e.pointerId) return;
        const away = armed;
        free();
        if (away) throwAway(rec);
        // Let go while the permission question is still up: it goes on recording once he answers it.
        else if (letGoSends(performance.now() - d.at) && rec.state.at === 'recording') onSend();
      }}
      // The system took the finger (its permission question, a call): that is not his choice to send, so it goes on.
      onPointerCancel={free}
      onClick={(e) => { if (live) end(); else if (e.detail === 0) begin(); }}>
      {live
        ? <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 19V5M5 12l7-7 7 7" /></svg>
        : <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3" /></svg>}
    </button>
  );
}

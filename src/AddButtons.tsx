import { useEffect, useRef, useState } from 'react';
import { warmDrive } from './drive';

/** Whether the round buttons get out of the way: while he reads on, never at the top or the end. Pure. */
export function buttonsAway(was: boolean, last: number, y: number, end: number): boolean {
  if (y < 48 || y >= end - 8) return false;
  return Math.abs(y - last) < 8 ? was : y > last;
}

function useAway(): boolean {
  const [away, setAway] = useState(false);
  useEffect(() => {
    let last = window.scrollY;
    const on = () => {
      const y = window.scrollY, end = document.documentElement.scrollHeight - window.innerHeight;
      setAway((w) => buttonsAway(w, last, y, end));
      if (Math.abs(y - last) >= 8) last = y;
    };
    window.addEventListener('scroll', on, { passive: true });
    return () => window.removeEventListener('scroll', on);
  }, []);
  return away;
}

/** The + and the camera on Today. They step aside while he scrolls down and come back on the way up. */
export function AddButtons({ onAdd, onVoice, onPhotos }: { onAdd: () => void; onVoice: () => void; onPhotos: (files: File[]) => void }) {
  const away = useAway() ? ' away' : '';
  const hold = useRef({ timer: 0, fired: false });
  const letGo = () => window.clearTimeout(hold.current.timer);
  return (
    <>
      <label className={`fab fab-camera${away}`} aria-label="Add a photo card">
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3v11H4z" /><circle cx="12" cy="13" r="3.5" /></svg>
        <input className="sr" type="file" accept="image/*" capture="environment" onClick={() => warmDrive()}
          onChange={(e) => { const files = Array.from(e.target.files ?? []); e.target.value = ''; if (files.length > 0) onPhotos(files); }} />
      </label>
      <button className={`fab${away}`} aria-label="Add a task" title="Hold for a voice note" onContextMenu={(e) => e.preventDefault()}
        onPointerDown={() => { const h = hold.current; h.fired = false; letGo(); h.timer = window.setTimeout(() => { h.fired = true; navigator.vibrate?.(15); onVoice(); }, 450); }}
        onPointerUp={letGo} onPointerLeave={letGo} onPointerCancel={letGo}
        onClick={() => { if (hold.current.fired) { hold.current.fired = false; return; } onAdd(); }}>
        <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
      </button>
    </>
  );
}

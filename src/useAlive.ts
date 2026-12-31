import { useEffect, useRef, useState } from 'react';

/** The time, moving every few seconds while `on`. */
export function useClock(on: boolean, every = 5000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!on) return undefined;
    const tick = () => setNow(Date.now());
    tick();
    const id = window.setInterval(tick, every);
    return () => window.clearInterval(id);
  }, [on, every]);
  return now;
}

/** When `key` last changed while it was on screen, or 0: a change is a sign that the PC is at work. '' is nothing read yet, and what then arrives may be old. */
export function useChangedAt(key: string): number {
  const last = useRef({ key, at: 0 });
  if (last.current.key !== key) last.current = { key, at: last.current.key ? Date.now() : 0 };
  return last.current.at;
}

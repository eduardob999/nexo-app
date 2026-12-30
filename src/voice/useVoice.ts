import { useEffect, useRef, useState } from 'react';
import { Recorder, type RecState, type Take } from './recorder';
import { dropKept, keepTake } from './store';

/** A recording this long is kept when the form is closed over it; a shorter one is let go. */
const KEEP_MS = 5000;

/** One recorder for as long as a form is open. Leaving the app stops it and keeps what was said on the phone. */
export function useVoice(): { rec: Recorder; state: RecState } {
  const [state, setState] = useState<RecState>({ at: 'idle' });
  const ref = useRef<Recorder | null>(null);
  ref.current ??= new Recorder(setState);
  const rec = ref.current;
  useEffect(() => {
    const hide = () => { if (document.visibilityState === 'hidden') void rec.stop('background').then(() => { if (rec.state.at === 'review') void keepTake(rec.state.take); }); };
    document.addEventListener('visibilitychange', hide);
    window.addEventListener('pagehide', hide);
    return () => {
      document.removeEventListener('visibilitychange', hide);
      window.removeEventListener('pagehide', hide);
      if (rec.state.at === 'recording' && rec.elapsed() > KEEP_MS) void rec.stop('background').then(() => { if (rec.state.at === 'review') void keepTake(rec.state.take); });
      else if (rec.state.at === 'review') void keepTake(rec.state.take);
      else rec.cancel();
    };
  }, [rec]);
  return { rec, state };
}

/** Takes the recording out to be sent, with nothing left behind on the phone. */
export async function takeOut(rec: Recorder): Promise<Take | null> {
  const was = rec.state;
  const take = await rec.stop();
  if (was.at === 'review') void dropKept(was.take);
  return take;
}
export function throwAway(rec: Recorder): void {
  const was = rec.state;
  rec.cancel();
  if (was.at === 'review') void dropKept(was.take);
}

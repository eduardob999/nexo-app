import { useEffect, useMemo, useRef, useState } from 'react';
import { clockText, MAX_MS } from './core';
import type { Recorder, RecState } from './recorder';
import { throwAway } from './useVoice';

const BARS = 32;
const WHY = { limit: 'That is three minutes, the longest a note can be.', background: 'Stopped when Nexo left the screen. What you said is kept.', mic: 'The microphone was taken by something else. What you said is kept.', '': '' };

/** The time and the sound level, drawn straight onto the page: thirty times a second is too often for React. */
function Meter({ rec }: { rec: Recorder }) {
  const bars = useRef<HTMLDivElement>(null);
  const clock = useRef<HTMLSpanElement>(null);
  const [left, setLeft] = useState('');
  useEffect(() => {
    let frame = 0; let last = 0; let peak = 0;
    const levels = new Array<number>(BARS).fill(0);
    const draw = (t: number) => {
      frame = requestAnimationFrame(draw);
      peak = Math.max(peak, rec.level());
      if (t - last < 70) return;
      last = t;
      levels.shift(); levels.push(peak); peak = 0;
      const el = bars.current;
      if (el) levels.forEach((v, i) => { (el.children[i] as HTMLElement).style.transform = `scaleY(${Math.max(0.06, v).toFixed(2)})`; });
      const ms = rec.elapsed();
      const s = clockText(ms);
      if (clock.current && clock.current.textContent !== s) clock.current.textContent = s;
      const rest = MAX_MS - ms;
      setLeft(rest < 30_000 ? `${Math.max(0, Math.ceil(rest / 1000))} s left` : '');
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [rec]);
  return (
    <div className="vx-live">
      <span className="vx-dot" aria-hidden="true" />
      <span className="vx-clock" ref={clock} role="timer" aria-label="Recorded">0:00</span>
      <div className="vx-bars" ref={bars} aria-hidden="true">{Array.from({ length: BARS }, (_, i) => <i key={i} />)}</div>
      {left ? <span className="vx-left">{left}</span> : null}
    </div>
  );
}

/** What the recorder is doing, in place of the form. The button that sends belongs to whoever shows this. */
export function VoiceBox({ rec, state, held, letGo, onDone, leave = 'Type instead' }: { rec: Recorder; state: RecState; held: boolean; letGo: boolean; onDone: () => void; leave?: string }) {
  const url = useMemo(() => (state.at === 'review' ? URL.createObjectURL(state.take.blob) : ''), [state]);
  useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);
  if (state.at === 'idle') return null;
  if (state.at === 'problem') {
    return (
      <div className="vx-box" role="alert">
        <p className="vx-say">{state.text}</p>
        <div className="vx-acts">
          {state.retry ? <button type="button" className="chip-btn" onClick={() => { void rec.start(); }}>Try again</button> : null}
          <button type="button" className="chip-btn" onClick={() => { throwAway(rec); onDone(); }}>{leave}</button>
        </div>
      </div>
    );
  }
  if (state.at === 'review') {
    return (
      <div className="vx-box">
        <p className="vx-say" role="status">{WHY[state.why]} <b className="num">{clockText(state.take.ms)}</b></p>
        <audio className="vx-play" controls src={url} />
        <div className="vx-acts"><button type="button" className="chip-btn" onClick={() => { throwAway(rec); onDone(); }}>Delete it</button></div>
      </div>
    );
  }
  return (
    <div className={`vx-box ${letGo ? 'off' : ''}`}>
      {state.at === 'asking' ? <p className="vx-say" role="status">Opening the microphone</p> : <Meter rec={rec} />}
      <div className="vx-acts">
        <p className="vx-hint" role="status">{letGo ? 'Let go to throw it away' : held ? 'Let go to send, slide left to throw it away' : 'Tap the arrow to send'}</p>
        {held ? null : <button type="button" className="chip-btn" onClick={() => { throwAway(rec); onDone(); }}>Cancel</button>}
      </div>
    </div>
  );
}

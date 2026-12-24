import { useEffect, useRef, useState } from 'react';
import { directionsUrl, distanceText, geoErrorText, walkMinutes, type Sight } from './nearby';
import { Nearby } from './Nearby';
import type { TodayInfo } from './strip';
import { walkFromUrl } from './tripwalk';
import type { Card } from './types';
import { CENTRES, forDay, ideasAround, ideasNear, keptIdeas, walkDay, type Centre } from './walkideas';

type Source = Centre | 'me';
const SOURCES: Source[] = ['uji', 'kyoto', 'me'];
const labelOf = (s: Source) => (s === 'me' ? 'Near me' : CENTRES[s].label);
const get = (u: string, i: RequestInit) => fetch(u, i);

function phoneStore(): Storage | undefined {
  try { return window.localStorage; } catch { return undefined; }
}

/** Up to three places for a walk on a day with no trip. Closed until he taps it, and only then is the map asked. */
function WalkIdeas({ day, label }: { day: string; label: string }) {
  const [open, setOpen] = useState(false);
  const [src, setSrc] = useState<Source>('uji');
  const [st, setSt] = useState<{ walk: Sight[] } | { say: string }>({ say: '' });
  const gen = useRef(0);
  const abort = useRef<AbortController | null>(null);
  const stop = () => { gen.current++; abort.current?.abort(); };
  useEffect(() => stop, []);

  const show = (s: Source) => {
    stop();
    const mine = gen.current;
    const put = (x: typeof st) => { if (gen.current === mine) setSt(x); };
    const failed = () => put({ say: 'No answer from the map right now. Try again later.' });
    setOpen(true);
    setSrc(s);
    if (s !== 'me') {
      const kept = keptIdeas(s, phoneStore());
      if (kept) { put({ walk: kept }); return; }
      put({ say: 'Looking' });
      ideasAround(s, get, phoneStore()).then((walk) => put({ walk }), failed);
      return;
    }
    if (!('geolocation' in navigator)) { put({ say: 'This browser cannot share a location.' }); return; }
    put({ say: 'Locating' });
    const ctl = new AbortController();
    abort.current = ctl;
    navigator.geolocation.getCurrentPosition((p) => {
      if (gen.current !== mine) return;
      put({ say: 'Looking' });
      ideasNear({ lat: p.coords.latitude, lon: p.coords.longitude }, get, ctl.signal).then((walk) => put({ walk }), failed);
    }, (e) => put({ say: geoErrorText(e.code) }), { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 });
  };

  if (!open) {
    return (
      <button type="button" className="chip-btn nearby-find" onClick={() => show('uji')}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 3 6.5 11H9l-4 6h14l-4-6h2.5z" /><path d="M12 17v4" /></svg>
        Walk ideas {label}
      </button>
    );
  }
  const walk = 'walk' in st ? forDay(st.walk, day) : [];
  return (
    <section className="nearby open walk-ideas" aria-label="Walk ideas">
      <div className="nearby-head">
        <span className="strip-head">Walk ideas {label}</span>
        <button type="button" className="chip-btn small" aria-label="Close walk ideas" onClick={() => { stop(); setOpen(false); }}>Close</button>
      </div>
      <div className="walk-src" role="group" aria-label="Around">
        {SOURCES.map((s) => <button key={s} type="button" className="chip-btn" aria-pressed={src === s} onClick={() => show(s)}>{labelOf(s)}</button>)}
      </div>
      <div aria-live="polite">
        {'say' in st ? <p className="nearby-where mut">{st.say}</p> : walk.length === 0 ? <p className="nearby-where mut">No notable park or sight within 2 km.</p> : (
          <ul className="nearby-list">
            {walk.map((w) => (
              <li key={`${w.lat},${w.lon}`}>
                <span className="lab">{w.what}</span>
                <a href={src === 'me' ? directionsUrl(w) : walkFromUrl(CENTRES[src].at, w)} target="_blank" rel="noopener noreferrer">
                  <span className="nearby-name">{w.name}</span>
                  <span className="mut">{distanceText(w.metres)} · {walkMinutes(w.metres)} min walk</span>
                </a>
              </li>
            ))}
          </ul>
        )}
      </div>
      {walk.length ? <p className="nearby-credit mut">Straight-line distance{src === 'me' ? '' : ` from ${src === 'uji' ? 'the middle of Uji' : 'Kyoto Station'}`}. Data © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors</p> : null}
    </section>
  );
}

/** The foot of Today: what is around him, and where to go for a walk. */
export function Around({ cards, info, now }: { cards: Card[]; info: TodayInfo | null | undefined; now: Date }) {
  const w = walkDay(cards, info, now);
  return <div className="around"><Nearby />{w ? <WalkIdeas {...w} /> : null}</div>;
}

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { directionsUrl, distanceText, findNearby, findSpot, geoErrorText, KIND_LABEL, KINDS, walkMinutes, type Nearest, type Pos } from './nearby';

type State =
  | { s: 'idle' }
  | { s: 'asking' } // the panel is open for a place name, and his position has not been requested
  | { s: 'locating' }
  | { s: 'searching' }
  | { s: 'done'; got: Nearest; at: Date; accuracy: number; label: string | null }
  | { s: 'error'; text: string };

/**
 * Closest combini, station, toilet and pharmacy, plus a few places worth a walk, around him or around a place he types, only when he asks. His words:
 * "it can work with its own button so no micro consumption of tokens piles up".
 * So the position is requested on the press and never on load, it lives in this
 * component's state and nowhere else (not state.json, Firestore, localStorage or
 * a log), and a press costs one free OpenStreetMap request and no model call.
 */
export function Nearby() {
  const [st, setSt] = useState<State>({ s: 'idle' });
  const abort = useRef<AbortController | null>(null);
  // Each press gets a number, so a late answer from a press he has since closed or repeated is dropped.
  const gen = useRef(0);
  const [query, setQuery] = useState('');
  // The place the last search was for, so Refresh repeats that one and not wherever he is standing. Null is his own position.
  const [asked, setAsked] = useState<string | null>(null);
  useEffect(() => () => { gen.current++; abort.current?.abort(); }, []);

  const search = async (mine: number, where: (signal: AbortSignal) => Promise<Pos & { accuracy: number; label: string | null }>) => {
    const ctl = new AbortController();
    abort.current = ctl;
    setSt({ s: 'searching' });
    try {
      const at = await where(ctl.signal);
      const got = await findNearby({ lat: at.lat, lon: at.lon }, (u, i) => fetch(u, i), ctl.signal);
      if (gen.current === mine) setSt({ s: 'done', got, at: new Date(), accuracy: at.accuracy, label: at.label });
    } catch (e) {
      if (gen.current !== mine) return;
      setSt({ s: 'error', text: e instanceof Error ? e.message : 'Could not reach the map servers. Try again.' });
    }
  };

  const runThere = (place: string) => {
    abort.current?.abort();
    setAsked(place);
    void search(++gen.current, async (signal) => ({ ...(await findSpot(place, (u, i) => fetch(u, i), signal)), accuracy: 0 }));
  };
  const submit = (e: FormEvent) => { e.preventDefault(); if (query.trim()) runThere(query.trim()); };

  const run = () => {
    setAsked(null);
    if (!('geolocation' in navigator)) { setSt({ s: 'error', text: 'This browser cannot share a location.' }); return; }
    abort.current?.abort();
    const mine = ++gen.current;
    setSt({ s: 'locating' });
    navigator.geolocation.getCurrentPosition((pos) => {
      if (gen.current !== mine) return;
      void search(mine, async () => ({ lat: pos.coords.latitude, lon: pos.coords.longitude, accuracy: pos.coords.accuracy, label: null }));
    }, (err) => gen.current === mine && setSt({ s: 'error', text: geoErrorText(err.code) }), { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 });
  };

  const busy = st.s === 'locating' || st.s === 'searching';
  if (st.s === 'idle') {
    return (
      <section className="nearby">
        <button type="button" className="chip-btn nearby-find" onClick={run}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3" /><circle cx="12" cy="12" r="7" /></svg>
          Find nearby
        </button>
        <button type="button" className="chip-btn" onClick={() => setSt({ s: 'asking' })}>Somewhere else</button>
      </section>
    );
  }
  return (
    <section className="nearby open" aria-live="polite">
      <div className="nearby-head">
        <span className="strip-head">Nearby</span>
        {st.s === 'done' ? <span className="strip-up">{st.at.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}{st.accuracy > 200 ? ` · ±${Math.round(st.accuracy)} m` : ''}</span> : null}
        {st.s === 'asking' ? null : <button type="button" className="chip-btn small" disabled={busy} onClick={() => (asked ? runThere(asked) : run())}>{busy ? (st.s === 'locating' ? 'Locating…' : 'Searching…') : 'Refresh'}</button>}
        <button type="button" className="chip-btn small" aria-label="Close nearby" onClick={() => { gen.current++; abort.current?.abort(); abort.current = null; setQuery(''); setAsked(null); setSt({ s: 'idle' }); }}>Close</button>
      </div>
      <form className="nearby-else" onSubmit={submit}>
        <input type="search" autoFocus={st.s === 'asking'} enterKeyHint="search" autoComplete="off" aria-label="Somewhere else" placeholder="Somewhere else" value={query} onChange={(e) => setQuery(e.target.value)} />
        <button type="submit" className="chip-btn" disabled={busy || !query.trim()}>Search</button>
        {asked || st.s === 'asking' ? <button type="button" className="chip-btn" disabled={busy} onClick={() => { setQuery(''); run(); }}>Near me</button> : null}
      </form>
      {st.s === 'done' && st.label ? <p className="nearby-where">Around <strong>{st.label}</strong></p> : null}
      {st.s === 'error' ? <p className="nearby-err">{st.text}</p> : null}
      {st.s === 'done' ? (
        <ul className="nearby-list">
          {KINDS.map((k) => {
            const p = st.got.found[k];
            return (
              <li key={k}>
                <span className="lab">{KIND_LABEL[k]}</span>
                {p ? (
                  <a href={directionsUrl(p)} target="_blank" rel="noopener noreferrer">
                    <span className="nearby-name">{p.name}</span>
                    <span className="mut">{distanceText(p.metres)} · {walkMinutes(p.metres)} min walk</span>
                  </a>
                ) : <span className="mut">{st.got.unknown.includes(k) ? 'not known right now, press Refresh later' : 'none within 1.5 km'}</span>}
              </li>
            );
          })}
        </ul>
      ) : null}
      {st.s === 'done' ? (
        <>
          <h3 className="strip-head nearby-walk">For a walk</h3>
          {st.got.walk.length ? (
            <ul className="nearby-list">
              {st.got.walk.map((w) => (
                <li key={`${w.lat},${w.lon}`}>
                  <span className="lab">{w.what}</span>
                  <a href={directionsUrl(w)} target="_blank" rel="noopener noreferrer">
                    <span className="nearby-name">{w.name}</span>
                    <span className="mut">{distanceText(w.metres)} · {walkMinutes(w.metres)} min walk</span>
                  </a>
                </li>
              ))}
            </ul>
          ) : <p className="nearby-where mut">{st.got.walkPartial ? 'not known right now, press Refresh later' : 'no notable park or sight within 2 km'}</p>}
        </>
      ) : null}
      {st.s === 'done' ? <p className="nearby-credit mut">{st.got.walkPartial ? 'From the backup map, which leaves out places with no name and does not say which sights are well known, so something closer or better may be missing. ' : ''}Straight-line distance. Data © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors</p> : null}
    </section>
  );
}

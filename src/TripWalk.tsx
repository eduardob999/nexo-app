import { useEffect, useRef, useState } from 'react';
import { distanceText, walkMinutes } from './nearby';
import { destinationNames, tripWalk, walkFromUrl, wantsWalk, type TripWalk as Found } from './tripwalk';
import type { Card } from './types';

function phoneStore(): Storage | undefined {
  try { return window.localStorage; } catch { return undefined; }
}

/**
 * A few places worth a walk near where this trip goes, under its ticket (nmxyqfymfy1s). Looked up only once the end of the
 * ticket is about to be on screen, and it draws nothing until it has something to say, nor when the place is not certain.
 */
export function TripWalk({ card, now }: { card: Card; now: Date }) {
  const [got, setGot] = useState<Found | null>(null);
  const mark = useRef<HTMLDivElement>(null);
  const latest = useRef(card);
  latest.current = card;
  const key = wantsWalk(card, now) ? destinationNames(card).join('|') : '';
  useEffect(() => {
    setGot(null);
    const el = mark.current;
    if (!key || !el || typeof IntersectionObserver === 'undefined') return undefined;
    let live = true;
    const seen = new IntersectionObserver((es) => {
      if (!es.some((e) => e.isIntersecting)) return;
      seen.disconnect();
      void tripWalk(latest.current, (u, i) => fetch(u, i), phoneStore()).then((r) => { if (live) setGot(r); });
    }, { rootMargin: '200px' });
    seen.observe(el);
    return () => { live = false; seen.disconnect(); };
  }, [key]);
  if (!key) return null;
  return (
    <div ref={mark} className="trip-walk">
      {got?.walk.length ? (
        <>
          <p className="tkh">For a walk near {got.near}</p>
          <ul>
            {got.walk.map((w) => (
              <li key={`${w.lat},${w.lon}`}>
                <a href={walkFromUrl(got.at, w)} target="_blank" rel="noopener noreferrer">
                  <span className="nearby-name">{w.name}</span>
                  <span className="mut">{w.what} · {distanceText(w.metres)} · {walkMinutes(w.metres)} min walk</span>
                </a>
              </li>
            ))}
          </ul>
          <p className="nearby-credit mut">Straight-line distance. © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a></p>
        </>
      ) : null}
    </div>
  );
}

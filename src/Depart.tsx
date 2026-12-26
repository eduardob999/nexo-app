import { useEffect, useState } from 'react';
import { auth } from './firebase';
import { askDepart, takeDepart, watchDepart } from './cards';
import { backClash, departView, lateFor, lateText, liveMap, missed, type DepartDoc, type LateRoute } from './departure';
import { effective, fareText, mapHref, optionRows, stepLines, transfers } from './tripOptions';
import { Chips } from './TripTicket';
import type { Card } from './types';

export interface DepartStore {
  watch: (cardId: string, on: (d: DepartDoc | null) => void) => () => void;
  ask: (card: Card) => void;
  take: (card: Card, route: LateRoute, due: string | null | undefined) => void;
}
const live: DepartStore = {
  watch: (id, on) => { const u = auth.currentUser?.uid; return u ? watchDepart(u, id, on) : () => {}; },
  ask: (card) => { const u = auth.currentUser?.uid; if (u) void askDepart(u, card.id); },
  take: (card, o, due) => { const u = auth.currentUser?.uid; if (u) void takeDepart(u, card, o, due); },
};

const KEY = 'nexo:on-my-way';
const kept = (): string => { try { return localStorage.getItem(KEY) ?? ''; } catch { return ''; } };

function Route({ o, card, now, open, onOpen, onTake }: { o: LateRoute; card: Card; now: Date; open: boolean; onOpen: () => void; onTake: () => void }) {
  const row = optionRows([o])[0], h = effective({ options: [o] });
  if (!row || !h) return null;
  const gone = missed(row.startAt, now), n = transfers(o), ride = h.steps.find((s) => s.kind === 'train');
  const foot = h.steps.reduce((a, s) => a + (s.kind === 'walk' ? s.min ?? 0 : 0), 0);
  const clash = backClash(card, o.arrive, effective(card.plan?.back)?.start ?? card.plan?.back?.leave);
  return (
    <li className={`dp-route${open ? ' open' : ''}${gone ? ' gone' : ''}`}>
      <button type="button" className="dp-head" aria-expanded={open} onClick={onOpen}>
        <span className="rg-top"><b>{row.startAt}–{o.arrive}</b><span className={`dp-late${(o.lateMin ?? 0) > 0 ? '' : ' ok'}`}>{gone ? 'Leaving time passed' : lateText(o.lateMin)}</span></span>
        <Chips o={row} />
        <span className="rg-sub">{[ride?.board ? `${ride.board} from ${ride.from ?? ''}` : '', n ? `${n} change${n > 1 ? 's' : ''}` : '', foot && ride ? `${foot} min on foot` : '', fareText(o)].filter(Boolean).join(' · ')}</span>
      </button>
      {open ? (
        <div className="dp-body">
          <ol className="tksteps">
            {stepLines(h).map((l, i) => <li key={i} className={`tkstep ${l.kind}`}><span className="tkst">{l.time}</span><span className="tksl">{l.label}</span><span className="tkstx">{l.text}{l.sub ? <small>{l.sub}</small> : null}</span></li>)}
          </ol>
          {clash ? <p className="dp-note">{clash}</p> : null}
          <div className="ta-actions">
            <button type="button" className="chip-btn dp-go" onClick={onTake}>Take this route</button>
            {mapHref(o.map) ? <a className="chip-btn" href={mapHref(o.map)} target="_blank" rel="noopener noreferrer">Google Maps</a> : null}
          </div>
        </div>
      ) : null}
    </li>
  );
}

/** Shown on a trip he has not left for in time. Nothing on the card changes until he takes one of the routes. */
export function Depart({ card, now, store = live }: { card: Card; now: Date; store?: DepartStore | undefined }) {
  const late = lateFor(card, now);
  const [way, setWay] = useState(kept);
  const [doc, setDoc] = useState<DepartDoc | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [clock, setClock] = useState(() => Date.now());
  const [skew] = useState(() => now.getTime() - Date.now());      // nothing on his phone; the preview's day is an invented one
  const on = !!late && way !== late;
  useEffect(() => (on ? store.watch(card.id, (d) => { setDoc(d); setClock(Date.now()); }) : undefined), [on, card.id, store]);
  const view = departView(doc, clock);
  const waiting = view.kind === 'looking' || (view.kind === 'routes' && view.more);
  // The clock turns only while something is awaited or on screen, so a silent PC is noticed.
  const shown = on && !!doc;
  useEffect(() => {
    if (!shown) return undefined;
    const t = setInterval(() => setClock(Date.now()), waiting ? 1000 : 30_000);
    return () => clearInterval(t);
  }, [shown, waiting]);
  if (!on || !late) return null;
  const ask = () => { setOpen(null); setClock(Date.now()); store.ask(card); };
  const onWay = () => { try { localStorage.setItem(KEY, late); } catch { /* it asks again next time */ } setWay(late); };
  const map = liveMap(card);
  const mapLink = map ? <a className="chip-btn" href={map} target="_blank" rel="noopener noreferrer">Google Maps</a> : null;
  const routes = view.kind === 'routes' ? view.doc.options ?? [] : [];
  const clockNow = new Date(Math.max(clock + skew, now.getTime()));
  const shownId = open ?? routes.find((o) => !missed(o.start ?? o.leave, clockNow))?.id ?? null;
  return (
    <section className="depart" aria-label="Late departure" aria-busy={waiting}>
      {view.kind === 'idle' ? (
        <>
          <p className="dp-ask">Not out yet?</p>
          <div className="ta-actions"><button type="button" className="chip-btn dp-go" onClick={ask}>Depart</button><button type="button" className="chip-btn" onClick={onWay}>On my way</button></div>
        </>
      ) : null}
      {view.kind === 'looking' ? <p className="dp-wait" role="status"><i className="spinner" aria-hidden="true" />Looking up routes from {view.from ?? 'now'}</p> : null}
      {view.kind === 'failed' ? (
        <>
          <p className="dp-note" role="alert">{view.text}</p>
          <div className="ta-actions"><button type="button" className="chip-btn dp-go" onClick={ask}>Try again</button>{mapLink}<button type="button" className="chip-btn" onClick={onWay}>On my way</button></div>
        </>
      ) : null}
      {view.kind === 'routes' ? (
        <>
          <p className="dp-ask">Leaving from {view.doc.from}{view.doc.due ? <span className="mut">Due there {view.doc.due}</span> : null}</p>
          <ul className="dp-list">
            {routes.map((o) => <Route key={o.id} o={o} card={card} now={clockNow} open={o.id === shownId} onOpen={() => setOpen(o.id === shownId ? '' : o.id ?? '')} onTake={() => { setDoc(null); store.take(card, o, view.doc.due); }} />)}
          </ul>
          {view.more ? <p className="dp-wait" role="status"><i className="spinner" aria-hidden="true" />Looking for more ways</p> : <div className="ta-actions"><button type="button" className="chip-btn" onClick={ask}>Plan again from now</button><button type="button" className="chip-btn" onClick={onWay}>On my way</button></div>}
        </>
      ) : null}
    </section>
  );
}

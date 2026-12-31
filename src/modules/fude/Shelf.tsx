import { useEffect, useState, type MouseEvent, type ReactNode } from 'react';
import { Sheet } from '../../ui/Sheet';
import type { FudeDoc } from './documents';
import type { Row } from './doclist';
import type { HomeworkSet } from './model';
import { leftShort, works, type Assignment, type Work } from './shelf';
import './shelf.css';

const href = (w: Work) => `#/homework/${encodeURIComponent(w.id)}`;
const when = (due?: string) => (due ? new Date(/T\d{2}:\d{2}/.test(due) && !/(Z|[+-]\d{2}:?\d{2})$/.test(due) ? `${due}+09:00` : due).toLocaleString('en-GB', { timeZone: 'Asia/Tokyo', weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : 'No deadline');

function Bar({ part }: { part: number }) {
  return <span className="sh-bar" aria-hidden="true">{[0, 1, 2, 3].map((i) => <i key={i} className={i < part ? 'sh-was' : i === part ? 'sh-is' : ''} />)}</span>;
}
function Left({ w }: { w: Work }) {
  return w.heat ? <span className={`sh-left heat-${w.heat.level}`}>{leftShort(w.heat)}</span> : null;
}

/** What is being written, the nearest deadline first. Everything sent or long past is folded, and New is one button. */
export function Shelf({ unread = false, sets, docs, now: fixed, newDoc, newSet, cards = [], onStart }: { unread?: boolean | undefined; sets: readonly HomeworkSet[]; docs: readonly (FudeDoc | Row)[]; now?: Date | undefined; newDoc?: ReactNode; newSet: ReactNode; cards?: readonly Assignment[] | undefined; onStart?: ((cardId: string) => void) | undefined }) {
  const [clock, setClock] = useState(() => fixed ?? new Date());
  useEffect(() => { if (fixed) return undefined; const t = window.setInterval(() => setClock(new Date()), 60_000); return () => window.clearInterval(t); }, [fixed]);
  const [adding, setAdding] = useState<'doc' | 'set' | null>(null);
  const { open, past } = works(sets, docs, clock, onStart ? cards : []);
  // One not begun has no document yet: a tap starts it, and the address behind it is its card.
  const to = (w: Work) => (w.card && onStart ? { href: `#/card/${encodeURIComponent(w.card)}`, onClick: (e: MouseEvent) => { e.preventDefault(); onStart(w.card ?? ''); } } : { href: href(w) });
  const [first, ...rest] = open;
  return (
    <main className="screen shelf-fude">
      <header className="top"><h1>Fude</h1><button type="button" className="sh-new" onClick={() => setAdding(newDoc ? 'doc' : 'set')}>New</button></header>
      {first ? (
        <a className={`sh-first${first.heat ? ` heat-${first.heat.level}` : ''}`} {...to(first)}>
          <span className="sh-line"><Left w={first} /><small>{when(first.due)}</small></span>
          <b title={first.full}>{first.title}</b>
          <Bar part={first.part} />
          <span className="sh-line"><span>{first.stage}</span>{first.words ? <small>{first.words}</small> : null}</span>
          <span className="sh-go">{first.part === 0 && !first.words ? 'Start' : 'Continue'}</span>
        </a>
      ) : unread ? <p className="sh-none sh-wait" role="status">Getting your documents</p> : <p className="sh-none">Nothing to write now. New starts a report, a text, or a set of exercises from photos of the book.</p>}
      {rest.length > 0 ? (
        <ul className="sh-list panel">
          {rest.map((w) => (
            <li key={w.id}><a {...to(w)}>
              <span className="sh-line"><b title={w.full}>{w.title}</b><Left w={w} /></span>
              <Bar part={w.part} />
              <span className="sh-line"><small>{w.stage}</small><small>{when(w.due)}</small></span>
            </a></li>
          ))}
        </ul>
      ) : null}
      {past.length > 0 ? (
        <details className="sh-past panel">
          <summary>Earlier<span>{past.length}</span></summary>
          <ul>{past.map((w) => <li key={w.id}><a href={href(w)}><b title={w.full}>{w.title}</b><small>{w.past}{w.words ? `, ${w.words}` : ''}</small></a></li>)}</ul>
        </details>
      ) : null}
      {adding ? (
        <Sheet label="New in Fude" onClose={() => setAdding(null)}>
          <div className="sh-sheet">
            {newDoc ? (
              <div className="seg" role="group" aria-label="What to start">
                <button type="button" aria-pressed={adding === 'doc'} onClick={() => setAdding('doc')}>Report or text</button>
                <button type="button" aria-pressed={adding === 'set'} onClick={() => setAdding('set')}>Book exercises</button>
              </div>
            ) : null}
            {adding === 'doc' ? newDoc : newSet}
          </div>
        </Sheet>
      ) : null}
    </main>
  );
}

import { useState } from 'react';
import { cardTags, tagKey } from './cardmeta';
import { oneLine } from './linkify';
import { stamp } from './stamp';
import type { Card } from './types';

/** Two days can hold a dozen answers, and his tasks are under them. */
const SHOWN = 3;

/** What Nexo did or has to tell him, above his tasks. Opening a line or pressing Seen takes it out; neither is a reply. */
export function News({ items, now, onSeen }: { items: Card[]; now: Date; onSeen: (cards: Card[]) => void }) {
  const [all, setAll] = useState(false);
  if (items.length === 0) return null;
  return (
    <section className="panel news" aria-label="News">
      <h2 className="band-title band-news">News <span>{items.length}</span></h2>
      <ul className="rows">
        {(all ? items : items.slice(0, SHOWN)).map((c) => (
          <li key={c.id} className="row" data-card={c.id}>
            <a className="row-main" href={`#/card/${encodeURIComponent(c.id)}`}>
              <span className="row-title">{c.title ?? c.id}</span>
              <span className="row-meta">
                {c.status === 'done' ? <span className="tagchip tag-info">DONE</span> : cardTags(c).map((t) => <span key={t} className={`tagchip tag-${tagKey(t)}`}>{t}</span>)}
                {c.last ? <span>{stamp(c.last.ts, now)}</span> : null}
              </span>
              {c.last ? <span className="row-last">{oneLine(c.last.text)}</span> : null}
            </a>
            <button type="button" className="chip-btn" aria-label={`Seen: ${c.title ?? c.id}`} onClick={() => onSeen([c])}>Seen</button>
          </li>
        ))}
      </ul>
      {items.length > 1 ? (
        <div className="news-foot">
          {items.length > SHOWN ? <button type="button" className="chip-btn" aria-expanded={all} onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show ${items.length - SHOWN} more`}</button> : null}
          <button type="button" className="chip-btn" onClick={() => onSeen(items)}>All seen</button>
        </div>
      ) : null}
    </section>
  );
}

import { useState } from 'react';
import { buildText } from './builds';
import type { Build } from './types';
import './builds.css';

const line = (b: Build, now: Date) => <><i className={`build-dot ${b.state}`} aria-hidden="true" />{buildText(b, now)}</>;

const SHOWN = 3;

/** What Nexo is building for him, small, and only while there is something. */
export default function Builds({ items, now }: { items: readonly Build[]; now: Date }) {
  const [all, setAll] = useState(false);
  if (items.length === 0) return null;
  return (
    <section className="builds" aria-label="Being built">
      <ul>
        {(all ? items : items.slice(0, SHOWN)).map((b) => <li key={b.cardId}><a href={`#/card/${encodeURIComponent(b.cardId)}`}><b>{b.title}</b><span>{line(b, now)}</span></a></li>)}
        {items.length > SHOWN ? <li><button type="button" aria-expanded={all} onClick={() => setAll(!all)}>{all ? 'Show fewer' : `${items.length - SHOWN} more`}</button></li> : null}
      </ul>
    </section>
  );
}

/** The same on the card itself. */
export function BuildLine({ build, now }: { build: Build; now: Date }) {
  return <p className="build-line">{line(build, now)}</p>;
}

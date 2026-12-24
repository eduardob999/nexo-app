import { useState } from 'react';
import { chipLabels, type Contact } from './contacts';

function Glyph({ kind }: { kind: Contact['kind'] }) {
  const d = kind === 'mail' ? 'M3 5h18v14H3zM4 7l8 6 8-6'
    : kind === 'tel' ? 'M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2'
      : 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1';
  return <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>;
}

/** Shown before the rest folds. Folding a single one would take the same room, so it needs two. */
const SHOWN = 3;

/** Links, mail and phone numbers from a card as chips. A link opens in a new tab; mail and phone open the phone's own app. */
export function ContactChips({ items, className = '', files }: { items: Contact[]; className?: string; files?: readonly { driveId?: string; name?: string }[] | undefined }) {
  const [all, setAll] = useState(false);
  if (items.length === 0) return null;
  const labels = chipLabels(items, files), rest = items.length - SHOWN, fold = rest > 1;
  return (
    <span className={`contacts ${className}`.trim()}>
      {(fold && !all ? items.slice(0, SHOWN) : items).map((c, i) => (
        <a key={c.href} className={`contact contact-${c.kind}`} href={c.href} {...(c.kind === 'url' ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
          aria-label={c.kind === 'mail' ? `Write to ${c.text}` : c.kind === 'tel' ? `Call ${c.text}` : `Open ${labels[i]}`}
          onClick={(e) => e.stopPropagation()}>
          <Glyph kind={c.kind} /><span>{labels[i]}</span>
        </a>
      ))}
      {fold ? <button type="button" className="contact contact-more" aria-expanded={all} onClick={(e) => { e.stopPropagation(); setAll(!all); }}>{all ? 'Show fewer' : `${rest} more`}</button> : null}
    </span>
  );
}

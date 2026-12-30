import { useState } from 'react';
import { isAddress, keyFacts, placeUrl, type KeyFact } from './cardmeta';
import { telHref } from './contacts';
import { flash } from './toast';
import type { Card } from './types';

async function copyValue(label: string, value: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(value);
    flash(`${label} copied`);
  } catch {
    flash('Copy failed. Long press the value to select it.', 'warn');
  }
}

/** Rows shown before the rest folds, so the messages are not pushed off the first screen. */
const SHOWN = 4;

/** The site a link goes to, which is what tells him which link it is; the full address is in the copy. */
function hostOf(url: string): string {
  try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return url; }
}

/**
 * The card's key facts as rows at the top of the header box (nmxwrxndo7mg): he pays and fills forms from the phone, so
 * the amount, the account and the payee sit where the card opens, and one tap copies each. Rendered as list items so
 * they share the box, its dividers and its 44 px rows with the date and calendar lines beneath.
 */
export function KeyFactRows({ card }: { card: Card }) {
  const [all, setAll] = useState(false);
  const facts = keyFacts(card), rest = facts.length - SHOWN;
  // An assignment shows every row: class, room, deadline and how to submit are what he opens it for.
  const fold = rest > 1 && (card.type ?? '').toUpperCase() !== 'ASSIGNMENT';
  return (
    <>
      <FactRows facts={fold && !all ? facts.slice(0, SHOWN) : facts} />
      {fold ? <li className="props-more keyfact-more"><button type="button" className="props-toggle" aria-expanded={all} onClick={() => setAll(!all)}><span className="props-sum">{all ? 'Show fewer' : `${rest} more: ${facts.slice(SHOWN).map((f) => f.label).join(', ')}`}</span><span className="mut props-caret">{all ? 'Less' : 'Show'}</span></button></li> : null}
    </>
  );
}

/** A phone number is called as often as it is copied. */
const callable = (f: KeyFact): boolean => /^(phone|tel|電話)/i.test(f.label) && /^\+?[\d\s()（）-]{9,20}$/.test(f.value);

/** The rows alone, for the open card and for the Clipboard on Today. */
export function FactRows({ facts }: { facts: KeyFact[] }) {
  return (
    <>
      {facts.map((f, i) => (
        <li key={`${i}-${f.label}`} className="keyfact">
          <span className="keyfact-label">{f.label}{isAddress(f) ? <a className="keyfact-map" href={placeUrl(f.value)} target="_blank" rel="noreferrer" aria-label={`Open ${f.value} in Google Maps`}>Map</a> : null}{callable(f) ? <a className="keyfact-map" href={telHref(f.value)} aria-label={`Call ${f.value}`}>Call</a> : null}</span>
          {/^https?:\/\//.test(f.value) ? (
            // A join link or a form: opening it is the point, so it is a link, with the copy beside it for a desktop.
            <span className="keyfact-value plain">
              <a className="keyfact-link" href={f.value} target="_blank" rel="noreferrer">{hostOf(f.value)}</a>
              <button type="button" className="chip-btn small" aria-label={`Copy ${f.label}`} onClick={() => { void copyValue(f.label, f.value); }}>Copy</button>
            </span>
          ) : f.copy ? (
            <button type="button" className="keyfact-value" aria-label={`${f.label}: ${f.value}. Tap to copy`} onClick={() => { void copyValue(f.label, f.value); }}>
              <span>{f.value}</span>
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 9h11v11H9zM5 15H4V4h11v1" /></svg>
            </button>
          ) : <span className="keyfact-value plain">{f.value}</span>}
        </li>
      ))}
    </>
  );
}

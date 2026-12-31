import { useState } from 'react';
import { cardTags, tagChoices, tagKey } from './cardmeta';
import type { Card } from './types';
import './live.css';

const chip = (t: string) => <span key={t} className={`tagchip tag-${tagKey(t)}`}>{t}</span>;

/** The card's tag among its details. A tap opens the others; without `onTag` it is only shown. */
export function TagRow({ card, onTag }: { card: Card; onTag?: ((tag: string) => void) | undefined }) {
  const [open, setOpen] = useState(false);
  const tags = cardTags(card);
  const choices = tagChoices(card);
  if (!onTag || choices.length === 0) return <span className="tagchips">{tags.map(chip)}</span>;
  return (
    <div className="tag-row">
      <button type="button" className="prio-btn" aria-expanded={open} aria-label={`Tag ${tags.join(' and ')}, tap to change`} onClick={() => setOpen(!open)}><span className="tagchips">{tags.map(chip)}</span> <span className="mut">tap to change</span></button>
      {open ? (
        <div className="tag-pick" role="group" aria-label="Tag of this card">
          {choices.map((t) => <button key={t} type="button" aria-pressed={t === tags[0]} onClick={() => { setOpen(false); if (t !== tags[0]) onTag(t); }}>{chip(t)}</button>)}
          {card.ask ? <p className="mut">Another tag closes the question Nexo asked.</p> : null}
        </div>
      ) : null}
    </div>
  );
}

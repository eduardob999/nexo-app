import { useEffect, useState } from 'react';
import { AskOptions } from './AskOptions';
import { askChoices } from './askoptions';
import { onEnterSend } from './enterkey';
import { Linkified } from './Linkified';
import { usePersisted } from './persist';
import { suggestedReplies } from './suggest';
import type { Card, Entry } from './types';

/**
 * Answers one tap away on an open row, so the card need not be opened (tc-trip-dojo-1219): the options Nexo attached to
 * its question, and only without those the ones guessed from the card.
 */
export function RowAnswers({ card, onSend }: { card: Card; onSend: (text: string) => void }) {
  if (askChoices(card)) return <AskOptions card={card} onSend={onSend} />;
  const qs = suggestedReplies(card);
  return qs.length > 0 ? (
    <div className="row-replies" role="group" aria-label="Suggested replies">
      {qs.map((q) => <button key={q} type="button" className="qchip" onClick={() => onSend(q)}>{q}</button>)}
    </div>
  ) : null;
}

/** A reply typed on the row itself. It shares its unsent text with the card, so what he starts here is there when he opens it. */
export function RowReply({ id, title, onSend }: { id: string; title: string; onSend: (text: string) => void }) {
  const [text, setText] = usePersisted(`reply-${id}`);
  const send = () => { const t = text.trim(); if (!t) return; setText(''); onSend(t); };
  return (
    <form className="row-reply" onSubmit={(e) => { e.preventDefault(); send(); }}>
      <label className="sr" htmlFor={`rr-${id}`}>Reply on {title}</label>
      <textarea id={`rr-${id}`} rows={Math.min(6, Math.max(1, text.split('\n').length, Math.ceil(text.length / 32)))} placeholder="Reply" value={text} autoCorrect="off"
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); send(); } else onEnterSend(e, send); }} />
      <button type="submit" className="send small" aria-label="Send reply" disabled={!text.trim()}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
      </button>
    </form>
  );
}

/** The list carries only the start of the last message. */
export const LAST_CUT = 240;
/** What can be shown of a cut message: whole words, so half a link is never offered. */
export const cutText = (t: string): string => (t.length < LAST_CUT ? t : `${t.slice(0, LAST_CUT).replace(/\S*$/, '').trimEnd()} \u2026`);

/** The whole last message, read when the row is opened if the list had to cut it. */
export function RowSaid({ card, watch }: { card: Card; watch?: ((id: string, on: (e: Entry[]) => void) => () => void) | undefined }) {
  const last = card.last;
  const cut = (last?.text.length ?? 0) >= LAST_CUT;
  const [full, setFull] = useState<string | null>(null);
  useEffect(() => {
    if (!cut || !watch) return undefined;
    return watch(card.id, (es) => { const e = [...es].reverse().find((x) => last && x.text.startsWith(last.text.slice(0, LAST_CUT - 1))); if (e) setFull(e.text); });
  }, [cut, card.id, last?.ts]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!last) return null;
  return <div className="row-said"><b>{last.by === 'eduardo' ? 'You' : 'Nexo'}</b> <Linkified text={cut ? full ?? cutText(last.text) : last.text} /></div>;
}

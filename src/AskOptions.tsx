import { useEffect, useState } from 'react';
import { askChoices, choiceText, toggleChoice } from './askoptions';
import type { Card } from './types';

/** The options Nexo attached to its question: one tap sends a single choice, a multiple choice is ticked and sent. */
export function AskOptions({ card, onSend }: { card: Card; onSend: (text: string) => void }) {
  const choices = askChoices(card);
  const [picked, setPicked] = useState<string[]>([]);
  useEffect(() => { setPicked([]); }, [card.id, card.ask]);
  if (!choices) return null;
  const multi = choices.mode === 'multi';
  const send = (t: string) => { if (!t) return; onSend(t); setPicked([]); };
  return (
    <div className="ask-options" role="group" aria-label={multi ? 'Choose any that apply' : 'Choose one'}>
      {choices.options.map((o) => multi
        ? <button key={o} type="button" className={`ask-opt${picked.includes(o) ? ' on' : ''}`} aria-pressed={picked.includes(o)} onClick={() => setPicked(toggleChoice(picked, o))}>{o}</button>
        : <button key={o} type="button" className="ask-opt" onClick={() => send(o)}>{o}</button>)}
      {multi ? <button type="button" className="ask-send" disabled={picked.length === 0} onClick={() => send(choiceText(choices.options, picked))}>Send{picked.length ? ` (${picked.length})` : ''}</button> : null}
    </div>
  );
}

import type { Card, Entry } from './types';

/**
 * Whether the card's own "Call Nexo" button shows: only once he has answered on it (his words, nmxo8jcx7ri5,
 * "it should appear only after at least one reponse"). The first entry of a card he typed in himself is the
 * card, not a response; addCard gives that entry the card's own time, which is how it is told apart.
 */
export function hasResponse(card: Card, entries: Entry[]): boolean {
  return entries.some((e, i) => e.by === 'eduardo' && (i > 0 || !card.ts || e.ts !== card.ts));
}

/**
 * A lane call only answers a card whose last entry is his (PM nexo/lane.py waiting()), so a press after Nexo
 * has already answered would wake nothing. The button says so instead of pretending.
 */
export function callWouldAnswer(entries: Entry[]): boolean {
  return entries[entries.length - 1]?.by === 'eduardo';
}

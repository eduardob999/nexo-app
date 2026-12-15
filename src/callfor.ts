import type { Card, CardCall, Entry } from './types';

/**
 * Whether the card's own "Call Nexo" button shows: once he has answered on it (his words, nmxo8jcx7ri5,
 * "it should appear only after at least one reponse"), or while he is typing one. The first entry of a card he
 * typed in himself is the card, not a response; addCard gives that entry the card's own time, which is how it is
 * told apart.
 */
export function hasResponse(card: Card, entries: Entry[]): boolean {
  return entries.some((e, i) => e.by === 'eduardo' && (i > 0 || !card.ts || e.ts !== card.ts));
}

/** A press with nothing typed answers only a card whose last entry is his; after Nexo's answer there is nothing to answer. */
export function callWouldAnswer(entries: Entry[]): boolean {
  return entries[entries.length - 1]?.by === 'eduardo';
}

/** How long a call may sit unread before the card says the PC may be off. The responder picks one up in about a second. */
export const UNREACHED_MS = 45_000;

export type LiveView =
  | { kind: 'thinking'; note: string }
  | { kind: 'reply'; text: string }
  | { kind: 'unreached' }
  | { kind: 'error'; text: string };

/**
 * What the card shows of its newest in-card call, so the thread reads like the live chat (his words, nmxo90hic4u9:
 * "I want the response and the messages appear in the card just as if it was live chat"). His message is already an
 * entry. While Nexo works: a typing bubble with what it is doing. When it has answered: the answer, taken from the
 * call, until the real entry arrives through the sync a few seconds later. A failure stays until the thread moves on.
 */
export function liveView(calls: CardCall[], entries: Entry[], now: number): LiveView | null {
  const call = [...calls].sort((a, b) => a.ts.localeCompare(b.ts)).pop();
  if (!call) return null;
  if (call.status === 'new') {
    const age = now - Date.parse(call.ts);
    return age > UNREACHED_MS ? { kind: 'unreached' } : { kind: 'thinking', note: 'Sending to Nexo' };
  }
  if (call.status === 'working') return { kind: 'thinking', note: call.note || 'Thinking' };
  if (call.status === 'done') {
    const idx = call.replyIndex ?? -1;
    return call.reply && idx >= 0 && entries.length <= idx ? { kind: 'reply', text: call.reply } : null;
  }
  if (call.status === 'error') return callWouldAnswer(entries) ? { kind: 'error', text: call.error || 'Nexo could not answer here.' } : null;
  return null;
}

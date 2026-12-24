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

/**
 * Whether a press reopens the card: it is done and the press has something to answer, his words typed now or his
 * message already last. His report, nmxqz4rbsv50 (2026-12-17): "I called nexo on a card inside a chat and it worked,
 * but then after sending yet another message I couldn't do it again". The answer had closed the card, and the
 * button was hidden on closed cards. An empty press with nothing to answer leaves a closed card closed.
 */
export function callReopens(card: Card, entries: Entry[], text: string): boolean {
  return card.status === 'done' && (!!text.trim() || callWouldAnswer(entries));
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

/** A plain reply is read within 15 minutes, and the answer takes a few more. */
export const USUAL_MS = 18 * 60_000;
/** Past this he is told that it is late, instead of a time that has gone by. */
const LATE_MS = 30 * 60_000;

/** When the answer to his last message comes. Null when Nexo owes him nothing: it spoke last, the card is done, or a call is being answered. */
export function waitView(card: Card, entries: Entry[], live: LiveView | null, now: number): { late: boolean; at: string } | null {
  const last = entries[entries.length - 1];
  if (live || card.status === 'done' || last?.by !== 'eduardo') return null;
  const sent = Date.parse(last.ts);
  if (!Number.isFinite(sent)) return null;
  const by = new Date(Math.max(sent + USUAL_MS, now + 60_000));
  return { late: now - sent > LATE_MS, at: `${String(by.getHours()).padStart(2, '0')}:${String(by.getMinutes()).padStart(2, '0')}` };
}

import type { Card } from './types';

/**
 * Replies he can send from the list without opening the card. His words on tc-trip-dojo-1219 (2026-12-17): "I want
 * context based suggested responses to cards that appear upon clicking the card but without having to open the card".
 *
 * Order of trust: the options Nexo wrote for this card (`qreplies`), unless he has answered since they were written;
 * then options read from the card's own question; then a short set for the card's kind. A card with nothing worth
 * answering gets none, and the row shows only Open. Pure, so it is tested on its own.
 */

/** Nexo's options were written before his latest reply, so they answer a question he has already answered. */
export function qrepliesStale(card: Card): boolean {
  const last = card.last;
  if (!last || last.by !== 'eduardo') return false;
  if (!card.qrepliesAt) return true;
  const at = Date.parse(card.qrepliesAt);
  const his = Date.parse(last.ts);
  return Number.isNaN(at) || Number.isNaN(his) || at <= his;
}

const YESNO = /^(should|shall|do|does|did|is|are|was|were|can|could|will|would|have|has|may|ok|okay)\b/i;
const LEAD = /^(?:do you (?:want|prefer)(?: to)?|would you (?:like|prefer)(?: to)?|should (?:i|we)|shall (?:i|we)|is it|are you|will you)\s+/i;

const cap = (s: string) => (s ? s[0]!.toUpperCase() + s.slice(1) : s);

/** The question in an ask: its last sentence that ends in "?", or the whole ask when none does. */
function question(ask: string): string {
  const parts = ask.replace(/\s+/g, ' ').trim().split(/(?<=[.?!])\s+/);
  for (let i = parts.length - 1; i >= 0; i--) if (parts[i]!.endsWith('?')) return parts[i]!;
  return '';
}

/** "Should I send it Monday, or wait for their reply?" gives the two options, when they are short enough to be buttons. */
export function askOptions(ask: string): string[] {
  const q = question(ask);
  if (!q) return ['Your call', 'Let me think'];
  const body = q.replace(/\?+$/, '').replace(LEAD, '');
  const split = body.split(/,?\s+or\s+/i);
  if (split.length === 2 && split.every((s) => s.trim().length >= 2 && s.trim().length <= 40)) {
    return [...split.map((s) => cap(s.trim())), 'Your call'];
  }
  if (split.length === 1 && YESNO.test(q)) return ['Yes', 'No', 'Not sure yet'];
  return ['Your call', 'Let me think'];
}

export function suggestedReplies(card: Card): string[] {
  if (card.status === 'done' || card.relay || card.deleted) return [];
  const own = (card.qreplies ?? []).map((q) => q.trim()).filter(Boolean);
  if (own.length > 0 && !qrepliesStale(card)) return own.slice(0, 5);
  // He spoke last: Nexo owes the next word, and a second tap from the list would only stack another message on it.
  if (card.last?.by === 'eduardo') return [];
  if (card.ask) return askOptions(card.ask);
  if (card.for === 'nexo') return [];
  const type = (card.type ?? '').trim().toUpperCase();
  if ((type === '' || type === 'QUESTION') && card.last?.by === 'nexo' && question(card.last.text)) return askOptions(card.last.text);
  switch (type) {
    case 'HOLIDAY': return [];
    case 'ASSIGNMENT': return ['Submitted', 'Working on it', 'Help me with it'];
    case 'ANSWER': return card.last?.by === 'nexo' ? ['Thanks, close it', 'Tell me more'] : [];
    case 'INFO': return ['Got it, close it'];
    case 'TRIP': return ['On my way', 'Not going'];
    case 'MEETING': case 'CLASS': return ['Going', "Can't make it"];
    case 'QUESTION': return ['Your call', 'Let me think'];
    default: return ['Done', 'Doing it today', 'Move it to tomorrow'];
  }
}

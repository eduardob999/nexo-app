import type { Card } from './types';

/**
 * The tag a card wears. An explicit `type` wins; otherwise a card that puts a question to him is a
 * QUESTION (his 4 Nov rule: QUESTION asks him, ANSWER owes him), and a trip card is a TRIP.
 */
export function cardTag(card: Card): string | null {
  return cardTags(card)[0] ?? null;
}

/**
 * Every tag a card wears, as the old board drew them. A finished card and a relay mirror wear none. An explicit
 * `type` wins; otherwise a question he owes (an `ask`, or Nexo's newest line asking something on his lane) is
 * QUESTION, then TRIP, NEXO for the assistant's lane, TASK for a dated card and INFO for the rest. A trip with a
 * question open, or an ANSWER, also shows TRIP.
 */
export function cardTags(card: Card): string[] {
  if (card.status === 'done' || card.relay) return [];
  const explicit = (card.type ?? '').trim().toUpperCase();
  const lastNexo = card.for === 'you' && card.last?.by === 'nexo' && (card.last.text ?? '').includes('?');
  const t = explicit || (card.ask || lastNexo ? 'QUESTION' : card.trip ? 'TRIP' : card.for === 'nexo' ? 'NEXO' : card.due ? 'TASK' : 'INFO');
  return (t === 'ANSWER' || t === 'QUESTION') && card.trip ? [t, 'TRIP'] : [t];
}

/** The tags he can give a card himself. QUESTION needs a question on it, so it is offered only where there is one. */
const HIS_TAGS = ['TASK', 'INFO', 'ANSWER', 'ASSIGNMENT', 'QUESTION'];
export const tagChoices = (card: Card): string[] => (cardTags(card).length === 0 ? [] : HIS_TAGS.filter((t) => t !== 'QUESTION' || card.ask));

/** The card with the tag he chose, as the PC writes it (`_tag_card` in PM relaunch/sync_core.py): any tag but QUESTION closes an open question, and an assignment stays on his board. */
export function retagged(card: Card, tag: string): Card {
  const { ask, askOptions, ...rest } = card;
  return { ...rest, type: tag, typeBy: 'him', ...(tag === 'QUESTION' ? { ...(ask ? { ask } : {}), ...(askOptions ? { askOptions } : {}) } : {}), ...(tag === 'ASSIGNMENT' ? { for: 'you' } : {}) };
}

/**
 * Each tag has its own colour, used by its chip and by the card's Done ring. His words, 2026-11-22 (nmwrc3n0d3kw): "Info card should
 * have a green 'done' button instead of the yellow ones like the task card, in fact each tag should give a distinctive color."
 * A tag with no colour of its own (a new label) gets the neutral one. The palette lives in styles.css as --tg-<key>.
 */
const TAG_KEYS = ['task', 'info', 'question', 'answer', 'assignment', 'trip', 'holiday', 'nexo', 'meeting', 'class'];
export function tagKey(tag: string | null | undefined): string {
  const k = (tag ?? '').trim().toLowerCase();
  return TAG_KEYS.includes(k) ? k : 'other';
}

/** The class a row wears for its Done ring: a TASK keeps its band's colour, as it always had; every other tag paints the ring its own. */
export function ringClass(card: Card): string {
  const t = cardTag(card);
  return t && tagKey(t) !== 'task' ? ` tag-${tagKey(t)}` : '';
}

const YMD = /^\d{4}-\d{2}-\d{2}/;
function dayKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/**
 * The line under a holiday card: whether he has to go in. `lab: confirm` means classes are off but nobody has said
 * the lab closes. A multi-day break carries its last day as a date-only `dueEnd`.
 */
export function holidayLine(card: Card, now: Date): string | null {
  if (card.status === 'done' || card.relay || (card.type ?? '').trim().toUpperCase() !== 'HOLIDAY') return null;
  const conf = card.lab === 'confirm';
  const a = YMD.test(card.due ?? '') ? (card.due as string).slice(0, 10) : '';
  const b = /^\d{4}-\d{2}-\d{2}$/.test(card.dueEnd ?? '') ? (card.dueEnd as string) : a;
  const today = dayKey(now);
  const isToday = a !== '' && a <= today && today <= b;
  if (isToday) return conf ? 'University break today: no classes. Lab: confirm before going in.' : 'Holiday today. You do not have to come to the lab.';
  return conf ? 'University break: no classes. Lab: confirm.' : 'Holiday. No lab that day.';
}

/** A place worth a pin: "Anywhere" and "Online" say nothing about where to be. */
export function placeLabel(card: Card): string | null {
  const p = (card.place ?? '').trim();
  return p && !/^(anywhere|online)\s*(\(.*\))?$/i.test(p) ? p : null;
}

/** Whether a map could find it. "Home" and "Lab" are places to him and only words to a map. */
export const onMap = (place: string): boolean => !/^(home|lab)$/i.test(place.trim());

/** A Google Maps link for a place: the text itself when it already is a link, else a search that opens that place. */
export function placeUrl(place: string): string {
  const p = place.trim();
  if (/^https?:\/\//i.test(p)) return p;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(p)}`;
}

/** One fact on a card's header, written by Nexo. `copy: false` shows the value without the tap-to-copy. */
export interface KeyFact { label: string; value: string; copy: boolean }

/** An address opens on the map. Only a fact that is labelled as one: the card's own place can be a different one. */
export const isAddress = (f: KeyFact): boolean => /^(address|住所|direcci[oó]n)\b|^住所/i.test(f.label) && !/^https?:|@/.test(f.value);

/**
 * The facts a card shows in its header box, always visible when it opens: amounts, account numbers, payees, codes, join
 * links. His words, 2026-12-21 (nmxwrxndo7mg): "include all the info like amounts, bank details etc in the header, not
 * just for this but for all cards." Only what Nexo wrote into `keyFacts`; nothing is guessed from the thread, because a
 * wrong amount or account number in the one place he copies from is worse than none. Rows with no label or value are
 * dropped, and every value copies unless the fact says `copy: false`.
 */
export function keyFacts(card: Card): KeyFact[] {
  if (!Array.isArray(card.keyFacts)) return [];
  const out: KeyFact[] = [];
  for (const f of card.keyFacts) {
    if (!f || typeof f !== 'object') continue;
    const label = typeof f.label === 'string' ? f.label.trim() : '';
    const value = typeof f.value === 'string' ? f.value.trim() : typeof f.value === 'number' ? String(f.value) : '';
    if (label && value) out.push({ label, value, copy: f.copy !== false });
  }
  return out;
}

const PRIO: Record<string, string> = { high: 'Now', normal: 'Soon', med: 'Soon', low: 'Whenever' };

export function priorityLabel(card: Card): string {
  return PRIO[card.prio ?? 'normal'] ?? 'Soon';
}

/** Whether a dated card has its calendar entry, in words. Null when the card has no date. */
export function calendarLabel(card: Card): string | null {
  if (!card.due) return null;
  if (card.cal === 'yes' || card.calEvent) return 'On calendar';
  if (card.cal === 'queued') return 'Calendar entry queued';
  if (card.cal === 'ics') return 'Calendar invite sent';
  return 'No calendar entry';
}

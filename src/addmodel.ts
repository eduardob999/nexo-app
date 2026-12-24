/**
 * From what was read in the sentence and what he set by hand to the card that will be saved. Pure, and also run on the
 * PC for voice notes (relaunch/quick-parse.mjs), so a spoken card is read the same way as a typed one.
 */
import { buildAgenda, type Item } from './agenda';
import { dueOf, parseQuickAdd, tokenKey, type Kind, type Parsed, type Prio } from './parse';
import type { Card } from './types';

/** What he chose on a chip. A missing key means "as read"; null means none. */
export interface Hand {
  date?: string | null;
  time?: string | null;
  end?: string | null;
  place?: string | null;
  prio?: Prio;
  who?: 'you' | 'nexo';
}
export interface NewCard {
  title: string;
  /** His words, complete. They become the card's first entry. */
  text: string;
  who: 'you' | 'nexo';
  date: string | null;
  time: string | null;
  due: string | null;
  dueEnd: string | null;
  place: string | null;
  prio: Prio;
}
export interface ComposeInput {
  text: string;
  now: Date;
  hand?: Hand;
  off?: readonly string[];
  places?: readonly string[];
  /** The day the form was opened on in Upcoming. A day in the text or on the chip wins over it. */
  day?: string | undefined;
}

const pick = <T,>(set: T | null | undefined, read: T | null): T | null => (set === undefined ? read : set);

export function compose({ text, now, hand = {}, off = [], places = [], day }: ComposeInput): { card: NewCard; parsed: Parsed } {
  const parsed = parseQuickAdd(text, now, { off, places });
  const date = pick(hand.date, parsed.date) ?? (hand.date === null ? null : day ?? null);
  const time = pick(hand.time, parsed.time);
  // An end read from the text belongs to the start read with it.
  const end = time === null ? null : pick(hand.end, hand.time === undefined || hand.time === parsed.time ? parsed.end : null);
  return {
    parsed,
    card: {
      title: parsed.title, text: text.trim(), who: hand.who ?? parsed.who ?? (day ? 'you' : 'nexo'),
      date, time, due: dueOf(date, time, now), dueEnd: end === time ? null : end,
      place: pick(hand.place, parsed.place)?.trim() || null, prio: hand.prio ?? parsed.prio ?? 'normal',
    },
  };
}

/** Everything a chip stands for, turned off: the words go back to being words, and what he set by hand goes too. */
export function turnOff(kinds: readonly Kind[], text: string, parsed: Parsed, off: readonly string[]): string[] {
  const gone = parsed.tokens.filter((k) => kinds.includes(k.kind)).map((k) => tokenKey(k.kind, text.slice(k.start, k.end)));
  return [...new Set([...off, ...gone])];
}

const MIN = (t: string): number => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
/** An end some minutes after a start. */
export const endAfter = (time: string, minutes: number): string => {
  const m = (MIN(time) + minutes) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
};
export const lengthOf = (time: string, end: string): number => (MIN(end) - MIN(time) + 1440) % 1440;

const NEW = 'new-card-being-written';

/**
 * What the new card would collide with, in the words Upcoming uses, so the sheet and the screen agree. Only a card with
 * an hour can. The card counts as something he is held by, since he is about to give that hour to it.
 */
export function clashes(card: Pick<NewCard, 'due' | 'dueEnd' | 'place'>, cards: Card[], now: Date): string[] {
  if (!card.due || card.due.length <= 10) return [];
  const probe: Card = { id: NEW, status: 'open', for: 'you', type: 'MEETING', title: 'this', due: card.due, ...(card.dueEnd ? { dueEnd: card.dueEnd } : {}), ...(card.place ? { place: card.place } : {}) };
  const items = (list: Card[]): Item[] => buildAgenda(list, now).sections.flatMap((s) => (s.type === 'day' ? s.timed : []));
  const near = cards.filter((c) => c.id !== NEW);
  const before = new Map(items(near).map((i) => [i.card.id, i.clash]));
  const out: string[] = [];
  for (const i of items([...near, probe])) {
    if (i.card.id === NEW) { if (i.clash) out.push(i.clash); continue; }
    if (!i.clash || i.clash === before.get(i.card.id) || i.start === null) continue;
    const name = i.card.title ?? i.card.id;
    const at = `${String(Math.floor(i.start / 60)).padStart(2, '0')}:${String(i.start % 60).padStart(2, '0')}`;
    const short = name.length > 34 ? `${name.slice(0, 33).trimEnd()}…` : name;
    out.push(/another place$/.test(i.clash) ? `${short} is at ${at}, in another place` : `${short} ${i.kind === 'trip' ? 'leaves' : 'starts'} at ${at}, before this ends`);
  }
  return out;
}

/** Places on his cards, the most used first, for the place chip and for reading a place he types in small letters. */
export function knownPlaces(cards: Card[]): string[] {
  const n = new Map<string, number>();
  for (const c of cards) {
    const p = (c.place ?? '').trim();
    if (p && p.length <= 60 && !/^(anywhere|online)\b/i.test(p) && !/^https?:/i.test(p)) n.set(p, (n.get(p) ?? 0) + 1);
  }
  return [...n].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([p]) => p);
}

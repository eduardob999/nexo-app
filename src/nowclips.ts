import { keyFacts, type KeyFact } from './cardmeta';
import { contactsIn, shortUrl } from './contacts';
import { jstDay } from './strip';
import { bringList, carried } from './trips';
import type { Card, CardFile } from './types';

/**
 * The Clipboard on Today: what a card gives him to show, copy or open, around the time he needs it. His words on
 * nmxyp0oln1rs: "a new element in 'today' board called clipboard where I have easy access to resources relevant for the
 * time, for example the barcode should be easily accessible around the time I'll go make the payment".
 *
 * When: from three hours before the card's time until it is closed (or an hour after its end time, when it has one). The
 * first card of a morning, and any other that morning with a picture, shows from 18:00 the evening before. A card with a date and no time shows from 06:00 that day.
 * What: pictures made to be shown (attached by Nexo with attach.py, or named barcode, QR, ticket...), the card's key
 * facts, its checklists as boxes to tick while one is unfinished (n-coins-1222: "checkboxes would go well in the new
 * clipboard feature"), and the links in its facts and newest message. A photo he sent in is not one of them, and neither is an ANSWER
 * card, which repeats what the task card holds.
 */
export interface Clip {
  card: Card;
  /** When the thing happens, in epoch ms. */
  at: number;
  /** False when the card has a date and no time. */
  timed: boolean;
  pics: CardFile[];
  facts: KeyFact[];
  links: { text: string; href: string }[];
  /** The card's free checklist, removed items left out. The id is what a tick is saved under. */
  items: { id: string; t: string; got: boolean }[];
  /** The card's Bring or Steps list. The index is what a tick is saved under. */
  bring: { t: string; got?: boolean }[];
}

const H = 3_600_000;
const BEFORE = 3 * H;
/** How long a card nobody closed stays: three days for a code still to be used, half a day for facts. It is still in Overdue. */
const STALE_PICS = 72 * H;
const STALE_FACTS = 12 * H;
const EVENING = 18;
const NOON = 12;
/** Pictures are fetched this early, while there is a connection, so they open from the phone at the counter. */
export const PREFETCH = 36 * H;

const SHOWN = /barcode|\bqr\b|qr[ _-]?code|ticket|boarding|voucher|coupon|reservation|booking|バーコード|コード|チケット|乗車券|入場券|整理券|予約|払込票/i;
/** Facts that describe the event instead of being used at it. The card's own line already says when it is. */
const NOT_USED = /^(time|deadline|window|hours|paid)$/i;

const jstHour = (t: number) => new Date(t + 9 * H).getUTCHours();
const jstMidnight = (t: number) => Date.parse(`${jstDay(new Date(t))}T00:00:00+09:00`);

function when(card: Card): { at: number; timed: boolean } | null {
  const first = (Array.isArray(card.calEvent) ? card.calEvent[0] : card.calEvent) as { start?: string } | undefined;
  const iso = card.due && card.due.length > 10 ? card.due : first?.start && first.start.length > 10 ? first.start : card.due;
  if (!iso) return null;
  const timed = iso.length > 10;
  const at = Date.parse(timed ? iso : `${iso}T09:00:00+09:00`);
  return Number.isNaN(at) ? null : { at, timed };
}

/** An end the card states: an HH:MM on the same day or an ISO time. A bare date is a span of days, not an end time. */
function endOf(card: Card, at: number): number | null {
  const e = card.dueEnd ?? '';
  const hm = /^(\d{1,2}):(\d{2})$/.exec(e);
  if (hm) return jstMidnight(at) + Number(hm[1]) * H + Number(hm[2]) * 60_000;
  const t = e.length > 10 ? Date.parse(e) : Number.NaN;
  return Number.isNaN(t) ? null : t;
}

export function isShownPicture(f: CardFile): boolean {
  if (!(f.type ?? '').startsWith('image/')) return false;
  return f.where === 'inline' || SHOWN.test(f.name ?? '');
}

/** The card's resources, or null when it has none. */
export function clipOf(card: Card): Clip | null {
  if (card.status === 'done' || card.deleted || (card.type ?? '').toUpperCase() === 'ANSWER') return null;
  const w = when(card);
  if (!w) return null;
  const files = card.files ?? [];
  const pics = files.filter(isShownPicture);
  const facts = keyFacts(card).filter((f) => !NOT_USED.test(f.label) && f.value !== 'to fill');
  const inFacts = new Set(facts.map((f) => f.value));
  const seen = new Set<string>();
  const links = [
    ...files.filter((f) => !(f.type ?? '').startsWith('image/') && f.viewUrl && SHOWN.test(f.name ?? '')).map((f) => ({ text: f.name ?? 'File', href: f.viewUrl as string })),
    ...contactsIn(`${card.place ?? ''}\n${card.last?.by === 'nexo' ? card.last.text : ''}`).filter((c) => c.kind === 'url').map((c) => ({ text: shortUrl(c), href: c.href })),
  ].filter((l) => !inFacts.has(l.href) && !seen.has(l.href) && !!seen.add(l.href));
  const items = (Array.isArray(card.items) ? card.items : []).filter((i) => !i.deleted).map((i) => ({ id: i.id, t: i.text, got: !!i.done }));
  const bring = bringList(card);
  // A finished list stays beside other resources, and alone is nothing left to use.
  const listOpen = [...items, ...carried(bring)].some((i) => !i.got);
  // A link in a message is worth a tap beside a code or an address, and is not by itself a reason to be here: with the
  // real cards, a shop page and a free game took the place of the rent barcode.
  return pics.length || facts.length || listOpen || files.some((f) => links.some((l) => l.href === f.viewUrl)) ? { card, ...w, pics, facts, links, items, bring } : null;
}

/** What to show now, nearest in time first, and the cards whose pictures should be on the phone before they are needed. */
export function clipsAt(cards: Card[], now: Date): { shown: Clip[]; prefetch: string[] } {
  const t = now.getTime();
  const all = cards.map(clipOf).filter((c): c is Clip => !!c).sort((a, b) => a.at - b.at);
  // The next morning's first, from 18:00 on. After midnight that morning is today's, so it does not vanish until 06:00.
  const morningDay = jstHour(t) >= EVENING ? jstMidnight(t) + 24 * H : jstMidnight(t);
  const morning = all.filter((c) => c.timed && c.at > t && c.at >= morningDay && c.at < morningDay + NOON * H);
  const shown = all.filter((c) => {
    if (morning.includes(c) && (c.pics.length > 0 || c.at === morning[0]?.at)) return true;
    const end = endOf(c.card, c.at);
    if (end !== null && t > end + H) return false;
    return t >= c.at - BEFORE && t < c.at + (c.pics.length ? STALE_PICS : STALE_FACTS);
  }).sort((a, b) => Math.abs(a.at - t) - Math.abs(b.at - t));
  const prefetch = all.filter((c) => c.pics.length > 0 && (shown.includes(c) || (c.at > t && c.at - t < PREFETCH))).map((c) => c.card.id);
  return { shown, prefetch };
}

/** "09:00", "Tomorrow 09:00", "Today", or the day itself when it is neither. */
export function clipWhen(c: Clip, now: Date): string {
  const d = new Date(c.at);
  const days = Math.round((jstMidnight(c.at) - jstMidnight(now.getTime())) / (24 * H));
  const day = days === 0 ? 'Today' : days === 1 ? 'Tomorrow' : d.toLocaleDateString('en-GB', { timeZone: 'Asia/Tokyo', weekday: 'short', day: 'numeric', month: 'short' }).replace(',', '');
  return c.timed ? `${day} ${d.toLocaleTimeString('en-GB', { timeZone: 'Asia/Tokyo', hour: '2-digit', minute: '2-digit' })}` : day;
}

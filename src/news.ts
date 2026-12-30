import type { Card } from './types';
import { bandOf, isQA, todayYmd } from './urgency';

/**
 * What the News section at the top of Today holds (nmy76xv02axp, 2026-12-28): he asks for something and is not sure it was
 * done, because an answered request is closed and a closed card is on no list. So news stays at the top while it is fresh.
 * A pure reading of the cards: nothing is written, and leaving News changes nothing on the card.
 */
export const NEWS_DAYS = 2;
export const NEWS_MS = NEWS_DAYS * 24 * 3_600_000;

/** A card he wrote on, with the time of his newest message. */
export type Asked = Card & { askedAt: string };

const ms = (iso: string | undefined): number => Date.parse(iso ?? '') || 0;
const fresh = (iso: string | undefined, now: Date): boolean => ms(iso) > now.getTime() - NEWS_MS;

/**
 * Nexo answered it in the last two days and Today does not show it otherwise: it is closed, or open and too far ahead.
 * A closing time after the last entry is his own Done, since Nexo closes with an entry, and he knows about that one.
 */
export function reportable(c: Card, now: Date): boolean {
  if (c.deleted || c.discarded || c.last?.by !== 'nexo' || !fresh(c.last.ts, now)) return false;
  if (c.status === 'done') return !(ms(c.doneAt) > ms(c.last.ts));
  return !isQA(c) && bandOf(c, now) === 'other';
}

/** An open notice with nothing to do on it. One with a question, a list or a plan, or about to start, keeps its section. */
function isNotice(c: Card, now: Date): boolean {
  if (c.type !== 'INFO' || c.status !== 'open' || c.for === 'nexo' || c.last?.by === 'eduardo') return false;
  if (c.ask || c.plan || c.bring?.length || c.items?.some((i) => !i.deleted)) return false;
  return !['alarm', 'incoming', 'progress'].includes(bandOf(c, now));
}

/**
 * Open notices that are fresh or due today, and his requests Nexo has answered, newest first. `seen` is when he last opened
 * or dismissed each card on this device. A notice due today counts as unseen until he sees it today.
 */
export function newsOf(open: readonly Card[], asked: readonly Asked[], seen: Readonly<Record<string, string>>, now: Date): Card[] {
  const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const notices = open.filter((c) => {
    if (!isNotice(c, now)) return false;
    const today = c.due?.slice(0, 10) === todayYmd(now);
    return (today || fresh(c.last?.ts, now)) && ms(seen[c.id]) <= Math.max(ms(c.last?.ts), today ? midnight : 0);
  });
  // An open card is read from the live open list, so one he has just answered or closed is never reported from an older copy.
  const live = new Map(open.map((c) => [c.id, c]));
  const answers = asked.flatMap((a): Card[] => {
    const c = a.status === 'open' ? live.get(a.id) : live.has(a.id) ? undefined : a;
    return c && reportable(c, now) && (c.status === 'done' || fresh(a.askedAt, now)) && ms(seen[c.id]) <= ms(c.last?.ts) ? [c] : [];
  });
  const all = new Map([...answers, ...notices].map((c) => [c.id, c]));
  return [...all.values()].sort((a, b) => ms(b.last?.ts) - ms(a.last?.ts) || a.id.localeCompare(b.id));
}

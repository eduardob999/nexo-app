/**
 * Leisure, his words, 2026-12-20 (nmxvw6i8x14d): "There is one seriously important thing that you are not addressing for my lifestyle
 * and it's the ever so important leisure... find out how to integrate that healthy aspect of our cramped lives".
 *
 * Three parts, all shared by the household in households/{hid}/settings (the place House and Sleep use, so no rules change):
 *  - tonight's play time, protected: from after dinner to half an hour before the earlier of their usual bedtimes, with chores
 *    the plan put inside it named so they can be done before;
 *  - one short list of what each of them is playing or watching (doc 'leisure', kind 'kaji-leisure');
 *  - the games free to claim right now (doc 'free-games', kind 'kaji-free-games'), refreshed by PM nexo/freegames.py with no model.
 * Pure functions here.
 */
import type { PlannedItem } from './model';

export const LEISURE_KIND = 'kaji-leisure';
export const FREE_KIND = 'kaji-free-games';
export const LEISURE_ID = 'leisure';
export const FREE_ID = 'free-games';

export type Who = 'both' | string;
export type LKind = 'game' | 'show';
export interface LeisureItem { id: string; title: string; who: Who; kind: LKind; done: boolean; at: number }
export interface LeisureDoc { id: typeof LEISURE_ID; kind: typeof LEISURE_KIND; items: LeisureItem[]; at: number }

export interface FreeGame { id: string; title: string; url: string; store: string; start: string; end: string }
export interface FreeDoc { id: typeof FREE_ID; kind: typeof FREE_KIND; checkedAt: number; current: FreeGame[]; upcoming: { title: string; start: string }[] }

/** What they named on the card: TOTK for him, Animal Crossing for her, Netflix together. */
export function seedItems(him: string | null, her: string | null, at: number): LeisureItem[] {
  return [
    { id: 'seed-totk', title: 'Zelda: Tears of the Kingdom', who: him ?? 'both', kind: 'game', done: false, at },
    { id: 'seed-acnh', title: 'Animal Crossing', who: her ?? 'both', kind: 'game', done: false, at },
    { id: 'seed-netflix', title: 'Netflix together', who: 'both', kind: 'show', done: false, at },
  ];
}

const MIN = 60_000;
/** After dinner on any day. */
export const EVENING_START = 20 * 60 + 30;
/** Play ends this long before the earlier bedtime, so screens are off before bed. */
export const WIND_DOWN = 30;
/** Never shorter than this: below it the block is moved earlier, not shrunk. */
export const MIN_BLOCK = 60;
/** With no sleep recorded, the bedtime assumed. */
export const DEFAULT_BED = 23 * 60 + 30;
/** Weekends also keep an afternoon. */
export const WEEKEND_AFTERNOON = { start: 15 * 60, end: 17 * 60 };

const toMin = (hm: string) => { const [h, m] = hm.split(':').map(Number) as [number, number]; return h * 60 + m; };
/** Minutes after noon, so 23:30 < 00:30. */
const afterNoon = (m: number) => (m - 720 + 1440) % 1440;
export const fmt = (m: number) => `${String(Math.floor(((m % 1440) + 1440) % 1440 / 60)).padStart(2, '0')}:${String(((m % 60) + 60) % 60).padStart(2, '0')}`;

/** The earlier of their usual bedtimes ("23:45"), to five minutes, as minutes from midnight of the evening (so past midnight is over 1440). */
export function earlierBed(beds: (string | null | undefined)[]): number {
  const known = beds.filter((b): b is string => !!b).map((b) => afterNoon(toMin(b)));
  const m = known.length ? Math.min(...known) : afterNoon(DEFAULT_BED);
  return Math.round(m / 5) * 5 + 720;
}

export interface Block { start: number; end: number; label: string }
export interface Leisure { blocks: Block[]; clashes: { item: PlannedItem; at: string }[]; bed: number }

/** Local midnight of the day of `now`. */
function midnight(now: number): number { const d = new Date(now); d.setHours(0, 0, 0, 0); return d.getTime(); }

/**
 * Today's protected play time. Evening: 20:30 to half an hour before the earlier usual bedtime, at least an hour. Saturday and
 * Sunday add 15:00 to 17:00. A chore the plan put inside a block is returned as a clash, so it can be done before.
 */
export function leisureToday(now: number, beds: (string | null | undefined)[], plan: PlannedItem[]): Leisure {
  const day = midnight(now);
  const bed = earlierBed(beds);
  const end = bed - WIND_DOWN;
  const start = Math.min(EVENING_START, end - MIN_BLOCK);
  const blocks: Block[] = [];
  const dow = new Date(now).getDay();
  if (dow === 0 || dow === 6) blocks.push({ ...WEEKEND_AFTERNOON, label: 'This afternoon' });
  blocks.push({ start, end, label: 'Tonight' });
  const clashes = plan.flatMap((p) => {
    const hit = blocks.some((b) => p.start < day + b.end * MIN && p.end > day + b.start * MIN);
    if (!hit || p.end <= now) return [];
    const d = new Date(p.start);
    return [{ item: p, at: fmt(d.getHours() * 60 + d.getMinutes()) }];
  });
  return { blocks: blocks.filter((b) => day + b.end * MIN > now), clashes, bed };
}

/** Free games still claimable, soonest ending first. */
export function claimable(doc: FreeDoc | null | undefined, now: number): FreeGame[] {
  if (!doc) return [];
  return doc.current.filter((g) => Date.parse(g.end) > now).sort((a, b) => Date.parse(a.end) - Date.parse(b.end));
}

/** "until Mon 21 Dec 01:00", local time. */
export function until(iso: string): string {
  const d = new Date(iso);
  const day = d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }).replace(',', '');
  return `until ${day} ${fmt(d.getHours() * 60 + d.getMinutes())}`;
}

export function addItem(items: LeisureItem[], title: string, who: Who, kind: LKind, at: number): LeisureItem[] {
  const t = title.trim();
  if (!t || items.some((i) => !i.done && i.title.toLowerCase() === t.toLowerCase())) return items;
  return [...items, { id: `l-${at.toString(36)}`, title: t, who, kind, done: false, at }];
}
export const toggleItem = (items: LeisureItem[], id: string): LeisureItem[] => items.map((i) => (i.id === id ? { ...i, done: !i.done } : i));
export const removeItem = (items: LeisureItem[], id: string): LeisureItem[] => items.filter((i) => i.id !== id);

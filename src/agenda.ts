import { eventStarts } from './alarm';
import { isHis } from './nexo';
import { effective } from './tripOptions';
import { isTrip } from './trips';
import type { Card, PlanSide } from './types';
import { endAfter, windowEnd } from './urgency';

/**
 * The days of the Upcoming screen. Days are Japan's whatever zone the phone is in: Japan has no summer time, so a
 * moment there is always nine hours ahead of UTC, and a day is a plain YYYY-MM-DD that is counted in UTC.
 */
const DAY = 86_400_000;
const JST = 9 * 3_600_000;

export const addDays = (day: string, n: number): string => new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
export const daysBetween = (a: string, b: string): number => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DAY);
/** The Monday of the week a day is in. */
export const weekOf = (day: string): string => addDays(day, -((new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7));
export const dayText = (day: string, f: Intl.DateTimeFormatOptions): string => new Date(`${day}T00:00:00Z`).toLocaleDateString('en-GB', { ...f, timeZone: 'UTC' });

/** The day and the minute of the day in Japan. `min` is null when only a day is meant: a bare date, or midnight, which is how all-day things are stored. */
export function when(raw: string | null | undefined): { day: string; min: number | null } | null {
  if (!raw) return null;
  if (raw.length <= 10) return /^\d{4}-\d\d-\d\d$/.test(raw) && !Number.isNaN(Date.parse(`${raw}T00:00:00Z`)) ? { day: raw, min: null } : null;
  const t = Date.parse(/(Z|[+-]\d\d:?\d\d)$/.test(raw) ? raw : `${raw}+09:00`);
  if (Number.isNaN(t)) return null;
  const iso = new Date(t + JST).toISOString();
  const min = Number(iso.slice(11, 13)) * 60 + Number(iso.slice(14, 16));
  return { day: iso.slice(0, 10), min: min || null };
}
export const nowIn = (now: Date): { day: string; min: number } => {
  const iso = new Date(now.getTime() + JST).toISOString();
  return { day: iso.slice(0, 10), min: Number(iso.slice(11, 13)) * 60 + Number(iso.slice(14, 16)) };
};

export const hm = (min: number): string => `${String(Math.floor(min / 60) % 24).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
const minutes = (t: string | undefined): number | null => {
  const m = /^(\d{1,2}):(\d\d)/.exec(t ?? '');
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};
/** An end earlier than its start is after midnight. */
const after = (start: number, end: number | null): number | null => (end === null ? null : end > start ? end : end + 1440);

/** `notice`: a holiday or all-day news. `any`: some time that day. `due`: a deadline. `trip`: starts when he leaves. `event`: at its time. */
export type Kind = 'notice' | 'any' | 'due' | 'trip' | 'event';
export interface Item {
  card: Card;
  kind: Kind;
  /** The day it is on. For a break that has already begun, its first day. */
  day: string;
  /** Minute of the day it starts, is due, or he leaves. */
  start: number | null;
  end: number | null;
  /** Last day of something that runs over several. */
  until?: string;
  /** The leave time in the plan when the card has since moved to another hour: the plan is for that one, not for `start`. */
  planned?: number;
  trip?: { arrive?: number; backLeave?: number; backArrive?: number };
  /** Time set aside on the calendar for a card that is due on another day: a session for a report, the evening a card is about. */
  booked?: true;
  /** One line when it collides with something else that day, from what the cards say. */
  clash?: string;
}

const tagOf = (c: Card): string => (c.type ?? '').trim().toUpperCase();

/** A card's hour and its plan's leave time are written together. Further apart than this and the card has been moved since. */
const MOVED_MIN = 15;
/** Every time the plan could have him set off at: the one planned and each route offered. */
const leaves = (s: PlanSide | null | undefined): number[] =>
  [s?.leave, ...(Array.isArray(s?.options) ? s.options.flatMap((o) => [o?.start, o?.leave]) : [])].map(minutes).filter((m): m is number => m !== null);

/** The end among a card's facts, "13:15 to 14:45", when it starts at the card's own hour. */
function factEnd(card: Card, start: number): number | null {
  for (const f of Array.isArray(card.keyFacts) ? card.keyFacts : []) {
    const m = /(\d{1,2}:\d\d)\s*(?:to|-|–|~|〜)\s*(\d{1,2}:\d\d)/.exec(String(f?.value ?? ''));
    if (m && minutes(m[1]) === start) return minutes(m[2]);
  }
  return null;
}

export function itemOf(card: Card): Item | null {
  const w = when(card.due);
  if (!w) return null;
  const tag = tagOf(card);
  const last = /^\d{4}-\d\d-\d\d$/.test(card.dueEnd ?? '') ? (card.dueEnd as string) : '';
  const base = { card, day: w.day, start: w.min, end: null, ...(last > w.day ? { until: last } : {}) };
  // Midnight typed as a time is a real deadline.
  if (tag === 'ASSIGNMENT') return { ...base, kind: 'due', start: (card.due as string).length > 10 ? w.min ?? 0 : null };
  if (isTrip(card)) {
    const out = effective(card.plan?.out);
    const back = effective(card.plan?.back);
    const start = minutes(out?.start ?? card.plan?.out?.leave) ?? w.min;
    if (start === null) return { ...base, kind: 'any' };
    const at = w.min;
    const known = leaves(card.plan?.out);
    if (at !== null && known.length && !known.some((m) => Math.abs(m - at) <= MOVED_MIN)) return { ...base, kind: 'trip', start: at, planned: start };
    const arrive = after(start, minutes(out?.arrive ?? card.plan?.out?.arrive) ?? minutes(windowEnd(card.dueEnd)));
    const backLeave = after(start, minutes(back?.start ?? card.plan?.back?.leave));
    const backArrive = after(backLeave ?? start, minutes(back?.arrive ?? card.plan?.back?.arrive));
    return { ...base, kind: 'trip', start, trip: { ...(arrive !== null ? { arrive } : {}), ...(backLeave !== null ? { backLeave } : {}), ...(backArrive !== null ? { backArrive } : {}) } };
  }
  if (w.min === null || base.until) return { ...base, kind: tag === 'HOLIDAY' || tag === 'INFO' ? 'notice' : 'any', start: null };
  return { ...base, kind: 'event', end: after(w.min, minutes(endAfter(hm(w.min), card.dueEnd)) ?? factEnd(card, w.min)) };
}

/**
 * The times on his calendar that a card holds besides its own. A card due on the 28th with a session on the 26th was only ever
 * shown on the 28th. News, holidays and trips are left out, and so is midnight, which is how an event without an hour is kept.
 */
export function bookedOf(card: Card): Item[] {
  if (isTrip(card) || ['INFO', 'HOLIDAY'].includes(tagOf(card))) return [];
  const own = when(card.due)?.day;
  if (!own) return [];
  const out = new Map<string, Item>();
  for (const s of eventStarts(card)) {
    const w = when(s);
    if (w && w.min && w.day !== own) out.set(`${w.day} ${w.min}`, { card, kind: 'event', day: w.day, start: w.min, end: null, booked: true });
  }
  return [...out.values()];
}

/** A place he has to be at. "Anywhere", "Online" and "Online (Zoom)" are not. */
export const placeOf = (c: Card): string => {
  const p = (c.place ?? '').trim();
  return /^(anywhere|online)\b/i.test(p) || /^https?:/i.test(p) ? '' : p.toLowerCase();
};
const SITTING = /\b(class|lesson|lecture|seminar|meeting|appointment|haircut|dentist|check-?up|clase|cita)\b|授業|講義|ゼミ|面談|レッスン|歯科/i;
const ABOUT_IT = /^(send|write|prepare|book|call|pay|confirm|reply|ask|check|submit|register|cancel|print|read|enviar|escribir|preparar|reservar|llamar|pagar)\b/i;
/** He is in it for a while, whatever its tag: "Japanese lesson, Fri 10:30", and not "Prepare the lab meeting". */
export const sitsThrough = (c: Card): boolean => APPOINTMENT.has(tagOf(c)) || (SITTING.test(c.title ?? '') && !ABOUT_IT.test((c.title ?? '').trim()));
/** Two places are taken as the same when one names the other or both start with the same words before a comma, so a room is not another place. */
function elsewhere(a: Card, b: Card): boolean {
  const x = placeOf(a); const y = placeOf(b);
  return !!x && !!y && !x.includes(y) && !y.includes(x) && x.split(/[,、]/)[0] !== y.split(/[,、]/)[0];
}
const APPOINTMENT = new Set(['CLASS', 'MEETING', 'CALL']);
/** He is held by it: it has an end, or it is a class, a meeting or a call. A reminder at 20:00 is not. */
const holds = (i: Item): boolean => i.kind === 'event' && (i.end !== null || APPOINTMENT.has(tagOf(i.card)));
const short = (c: Card): string => { const t = c.title ?? c.id; return t.length > 34 ? `${t.slice(0, 33).trimEnd()}…` : t; };

/** How little time between two places is worth a line. The app does not know how long the way takes and does not say. */
const TIGHT_MIN = 30;

/** What an item collides with, given the ones before it that day. Only stated times and places count. */
function clashOf(b: Item, before: Item[]): string | undefined {
  if (b.booked || b.start === null || (b.kind !== 'trip' && b.kind !== 'event')) return undefined;
  const fixed = b.kind === 'trip' || holds(b);
  if (!fixed && !placeOf(b.card)) return undefined;
  let tight: string | undefined;
  for (const a of before) {
    if (a.start === null) continue;
    if (a.kind === 'trip') {
      const t = a.trip ?? {};
      if (t.arrive !== undefined && b.start < t.arrive) return `During the way there, arriving ${hm(t.arrive)}: ${short(a.card)}`;
      if (t.backLeave !== undefined && t.backArrive !== undefined && b.start < t.backArrive && (b.start >= t.backLeave || (b.end ?? b.start) > t.backLeave)) return `During the way back, ${hm(t.backLeave)} to ${hm(t.backArrive)}: ${short(a.card)}`;
      continue;
    }
    if (!holds(a)) continue;
    if (a.end !== null && b.start < a.end && (fixed || elsewhere(a.card, b.card))) return `Overlaps ${short(a.card)}, until ${hm(a.end)}`;
    if (a.start === b.start && fixed) return `Same time as ${short(a.card)}`;
    if (a.end !== null && b.start >= a.end && b.start - a.end <= TIGHT_MIN && elsewhere(a.card, b.card)) {
      const gap = b.start - a.end;
      tight = gap === 0 ? `Starts as ${short(a.card)} ends, in another place` : `${gap} min after ${short(a.card)} ends, in another place`;
    }
  }
  return tight;
}

const ORDER: Record<Kind, number> = { notice: 0, any: 2, due: 1, trip: 3, event: 3 };
function order(a: Item, b: Item): number {
  const at = (i: Item) => i.start ?? -10 + ORDER[i.kind];
  return at(a) - at(b) || ORDER[a.kind] - ORDER[b.kind] || (a.card.title ?? a.card.id).localeCompare(b.card.title ?? b.card.id);
}

export interface DaySection { type: 'day'; day: string; untimed: Item[]; timed: Item[]; /** A break that is on that day and began earlier. */ during: Item[] }
export interface GapSection { type: 'gap'; day: string; last: string | null; /** The next day with something on it; null when none is left. */ until: string | null }
export type Section = DaySection | GapSection;
export interface Agenda {
  today: string;
  min: number;
  /** Today first, always, then each day with something and the empty stretches between them. */
  sections: Section[];
  overdue: Item[];
  /** News and holidays whose day has gone: nothing is owed on them, but they are still open. */
  passed: Item[];
  undated: Card[];
  /** What a day of the strip carries, by day. */
  marks: Map<string, { n: number; due: boolean }>;
  /** The last day with something on it. */
  lastDay: string;
}

/** The agenda of his open cards. `pick` is an empty day he has tapped: it gets a section of its own, so something can be added on it. */
export function buildAgenda(cards: Card[], now: Date, pick?: string | null): Agenda {
  const { day: today, min } = nowIn(now);
  const overdue: Item[] = [];
  const passed: Item[] = [];
  const undated: Card[] = [];
  const marks: Agenda['marks'] = new Map();
  const byDay = new Map<string, Item[]>();
  const long: Item[] = [];
  const put = (day: string, i: Item) => { byDay.set(day, [...(byDay.get(day) ?? []), i]); };
  for (const card of cards) {
    if (card.status === 'done' || card.deleted || !(isHis(card) || isTrip(card))) continue;
    const i = itemOf(card);
    if (!i) { undated.push(card); continue; }
    for (const b of bookedOf(card)) {
      if (b.day < today) continue;
      const n = marks.get(b.day) ?? { n: 0, due: false };
      marks.set(b.day, { ...n, n: n.n + 1 });
      put(b.day, b);
    }
    const m = marks.get(i.day) ?? { n: 0, due: false };
    marks.set(i.day, { n: m.n + 1, due: m.due || i.kind === 'due' });
    if (i.until) long.push(i);
    // A break under way belongs to today, not to the past.
    const day = i.day < today && i.until && i.until >= today ? today : i.day;
    if (day < today) { (['INFO', 'HOLIDAY'].includes(tagOf(card)) ? passed : overdue).push(i); continue; }
    put(day, i);
  }
  const past = (a: Item, b: Item) => (a.day < b.day ? -1 : a.day > b.day ? 1 : order(a, b));
  overdue.sort(past);
  passed.sort(past);

  const days = new Set(byDay.keys());
  days.add(today);
  if (pick && pick > today) days.add(pick);
  const list = [...days].sort();
  const sections: Section[] = [];
  list.forEach((day, k) => {
    const items = (byDay.get(day) ?? []).sort(order);
    const timed: Item[] = [];
    for (const i of items) {
      if (i.start === null) continue;
      const clash = clashOf(i, timed);
      timed.push(clash ? { ...i, clash } : i);
    }
    sections.push({ type: 'day', day, untimed: items.filter((i) => i.start === null), timed, during: long.filter((i) => i.day < day && (i.until as string) >= day && day !== today) });
    const next = list[k + 1];
    if (next === undefined) sections.push({ type: 'gap', day: addDays(day, 1), last: null, until: null });
    else if (daysBetween(day, next) > 1) sections.push({ type: 'gap', day: addDays(day, 1), last: addDays(next, -1), until: list.slice(k + 1).find((d) => byDay.has(d)) ?? null });
  });
  return { today, min, sections, overdue, passed, undated, marks, lastDay: list[list.length - 1] as string };
}

/** "Free until Thu", with the date once a weekday alone could mean another week. */
export function freeText(gap: GapSection, today: string): string {
  if (gap.last === null) return `Nothing after ${dayText(addDays(gap.day, -1), { weekday: 'short', day: 'numeric', month: 'short' }).replace(',', '')}`;
  // An empty day he tapped splits a stretch; what he is free until is still the next day with something.
  const next = gap.until;
  if (next === null) return 'Free';
  return `Free until ${dayText(next, daysBetween(today, next) < 7 ? { weekday: 'short' } : { weekday: 'short', day: 'numeric', month: 'short' }).replace(',', '')}`;
}
export function gapDates(gap: GapSection): string {
  if (gap.last === null) return '';
  const a = dayText(gap.day, { weekday: 'short', day: 'numeric', month: 'short' }).replace(',', '');
  if (gap.last === gap.day) return a;
  const same = gap.day.slice(0, 7) === gap.last.slice(0, 7);
  return `${dayText(gap.day, same ? { day: 'numeric' } : { day: 'numeric', month: 'short' })} to ${dayText(gap.last, { day: 'numeric', month: 'short' })}`;
}

/** The line in the list that decides which day the strip shows: the top of the list, sliding to its foot over the last third of a screen, so the last days get their turn too. */
export function probe(scroll: number, max: number, view: number): number {
  const reach = Math.min(view / 3, max);
  const left = max - scroll;
  return reach > 0 && left < reach ? (1 - Math.max(0, left) / reach) * view : 0;
}

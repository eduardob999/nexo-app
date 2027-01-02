import { isQuiet } from './quiet';
import { bookedOf, daysBetween, dayText, hm, itemOf, nowIn, placeOf, sitsThrough, type Item } from './agenda';
import { eventStarts } from './alarm';
import { assignmentHeat, type AssignmentHeat } from './assignment';
import { onMap } from './cardmeta';
import { isTrip } from './trips';
import { firstRide } from './tripOptions';
import type { Card } from './types';
import { bandOf, isEasyToMiss, sortQueue } from './urgency';

/**
 * What the panel at the top of Today says: the one thing that matters at this moment, and what comes after it. A pure
 * reading of his open cards and the clock, with the times taken from the same place Upcoming takes them (agenda.ts).
 *
 * In order: a trip he has to leave for or is on, something happening or about to start, an assignment due today, an
 * alarm, something urgent whose time has passed, and otherwise the next thing of the day with the free time before it.
 */
export type NowKind = 'trip' | 'event' | 'assignment' | 'alarm' | 'overdue' | 'next' | 'todo' | 'clear';
/** `before`: it comes earlier than the thing the panel shows, which is due later in the day. */
export interface After { card: Card; text: string; before?: true }
export interface NowPick {
  kind: NowKind;
  /** Absent only when nothing is left today. */
  card?: Card;
  /** The two ends of the line above the title: what this is, and the time that matters. */
  label: string;
  when: string;
  /** The next timed thing after this one. Null when the day has no other. */
  after: After | null;
}

/** How long before he leaves a trip outranks the rest, and before something starts it does. */
const TRIP_MIN = 90;
const EVENT_MIN = 60;
/** With this little left before leaving, the trip outranks even what is still going on. */
const PACK_UP_MIN = 30;
const BACK_MIN = 45;
/** Something with no end is happening for this long after it starts. The Today list uses the same quarter of an hour. */
const NO_END_MIN = 15;
/** And a class, a meeting or an appointment with no end for this long. */
const SITTING_MIN = 60;
/** A window longer than this is opening hours, not something he sits through, unless it is a class, a meeting or a call. */
const LONG_MIN = 240;
/** Time set aside for a report is kept without its end. No session is longer than this. */
const SESSION_MIN = 120;
/** With this many hours left before a deadline, only something with a place, a class, a meeting or a call comes before it. */
const PRESSED_H = 4;
const DAY = 1440;

export function span(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return h === 0 ? `${m} min` : m === 0 ? `${h} h` : `${h} h ${m} min`;
}

const tag = (c: Card): string => (c.type ?? '').toUpperCase();
/** News and holidays ask nothing of him, so they are never the thing to do unless they happen at a place or a link. */
const isNews = (c: Card): boolean => (tag(c) === 'INFO' || tag(c) === 'HOLIDAY') && !isEasyToMiss(c);

export type TripPhase = 'before' | 'going' | 'there' | 'back' | 'open';
/** Where he is in a trip. Every time is counted from the day the trip is on, so one left open from yesterday is not "leave in 8 h". */
export function tripPhase(card: Card, now: Date): { phase: TripPhase; mins: number; text: string } {
  const { day, min } = nowIn(now);
  const i = itemOf(card);
  const open = { phase: 'open' as const, mins: 0, text: 'Not marked finished' };
  if (!i || i.start === null) return i && i.day >= day ? { ...open, text: 'Today' } : open;
  const t = min - daysBetween(day, i.day) * DAY;
  const { arrive, backLeave, backArrive } = i.trip ?? {};
  const ride = firstRide(card.plan?.out);
  if (t < i.start) return { phase: 'before', mins: i.start - t, text: `${ride ? `${ride.word} departs` : 'Leave'} in ${span(i.start - t)}` };
  if (t < i.start + 1) return { phase: 'before', mins: 0, text: ride ? `${ride.word} departs now` : 'Leave now' };
  if (arrive !== undefined && t < arrive) return { phase: 'going', mins: arrive - t, text: `On the way, arrive ${hm(arrive)}` };
  if (backLeave !== undefined && t < backLeave) return { phase: 'there', mins: backLeave - t, text: `Way back ${hm(backLeave)}` };
  if (backArrive !== undefined && t < backArrive) return { phase: 'back', mins: backArrive - t, text: `On the way back, arrive ${hm(backArrive)}` };
  return open;
}

/** One part of a trip title that only says when to set off: "leave home 10:10", "train 10:20", "10:00 shuttle". */
const SETS_OFF = /^(leave\b[^,]*\d{1,2}:\d{2}|(train|shuttle|bus) \d{1,2}:\d{2}|\d{1,2}:\d{2} (train|shuttle|bus))$/i;
/**
 * The title of a trip where he is in it. Once he has arrived, "leave 10:10, train 10:20" is over, and under
 * "On the way back" it reads as the train home. A title that says anything else after the colon is left whole.
 */
export function tripTitle(title: string, phase: TripPhase): string {
  if (phase === 'before' || phase === 'going') return title;
  const at = title.lastIndexOf(': ');
  if (at < 0 || !/\bto\b/i.test(title.slice(0, at))) return title;
  return title.slice(at + 2).split(', ').every((p) => SETS_OFF.test(p.trim()) && !/ for /.test(p)) ? title.slice(0, at) : title;
}

/** "Trip today", or whose day it was once that day is over and the trip was never marked finished. */
export function tripDay(card: Card, now: Date): string {
  const i = itemOf(card), { day } = nowIn(now);
  if (!i || i.day >= day || tripPhase(card, now).phase !== 'open') return 'Trip today';
  if (daysBetween(day, i.day) === -1) return 'Trip yesterday';
  return `Trip on ${new Date(`${i.day}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).replace(',', '')}`;
}

/** `board`: the open cards Today may show, trips included. `trip`: the one under way or next to leave, as trips.ts picks it. */
export function nowAt(board: Card[], now: Date, trip?: Card): NowPick {
  const { day: today, min: t } = nowIn(now);
  const items = board.flatMap((c): (Item & { at: number; to: number | null })[] => {
    const i = itemOf(c);
    if (!i || isNews(c)) return [];
    return [i, ...bookedOf(c)].flatMap((x) => {
      const d = daysBetween(today, x.day) * DAY;
      return x.start === null ? [] : [{ ...x, at: d + x.start, to: x.end === null ? null : d + x.end }];
    });
  }).sort((a, b) => a.at - b.at);

  const at = (m: number): string => {
    const ahead = Math.floor(m / DAY);
    return ahead === 0 ? hm(m) : `${dayText(new Date(Date.parse(`${today}T00:00:00Z`) + ahead * 86_400_000).toISOString().slice(0, 10), ahead < 7 ? { weekday: 'short' } : { day: 'numeric', month: 'short' })} ${hm(m % DAY)}`;
  };
  /** The next timed thing today that is not this one. With nothing left at all, the next one on any day. */
  const pick = (kind: NowKind, card: Card | undefined, label: string, when: string, from = t, begun = false): NowPick => {
    const n = items.find((i) => i.card.id !== card?.id && i.at > from && (i.at < DAY || kind === 'clear'));
    const own = begun ? undefined : items.find((i) => i.card.id === card?.id && !i.booked && i.at > from);
    return { kind, ...(card ? { card } : {}), label, when, after: n ? { card: n.card, text: at(n.at), ...(own && n.at < own.at ? { before: true as const } : {}) } : null };
  };

  // The trip whose move is soonest, which is not always the one an unfinished trip from earlier keeps on screen.
  const trips = [...new Set([...board.filter(isTrip), ...(trip ? [trip] : [])])].map((card) => ({ card, p: tripPhase(card, now) }))
    .filter(({ p }) => p.phase === 'going' || p.phase === 'back' || (p.phase === 'before' && p.mins <= TRIP_MIN) || (p.phase === 'there' && p.mins <= BACK_MIN))
    .sort((a, b) => a.p.mins - b.p.mins);
  const go = trips[0];

  // A session for a report leaves the report's own deadline in charge of the panel.
  // What a trip was for lasts until its way back when nothing else says how long: a visit, a shift. "2 h free" there is wrong.
  const stays = items.flatMap((i) => (i.kind === 'trip' && i.start !== null && i.trip?.backLeave !== undefined ? [{ from: i.at, to: i.at - i.start + i.trip.backLeave }] : []));
  const stay = (i: { at: number; card: Card }): number | undefined => (placeOf(i.card) && onMap(placeOf(i.card)) ? stays.find((s) => s.from <= i.at && i.at < s.to)?.to : undefined);
  const held = items.filter((i) => i.kind === 'event' && !(i.booked && tag(i.card) === 'ASSIGNMENT') && !i.card.ready && isEasyToMiss(i.card)).map((i) => {
    const long = i.to !== null && i.to - i.at > LONG_MIN && !['CLASS', 'MEETING', 'CALL'].includes(tag(i.card));
    return { ...i, ends: i.to !== null && !long, to: long ? i.at + NO_END_MIN : i.to ?? stay(i) ?? i.at + (sitsThrough(i.card) ? SITTING_MIN : NO_END_MIN) };
  });
  // The latest to begin. Of two at the same hour, the one he has to be at a place for: a payment can wait for an appointment.
  const on = held.filter((i) => i.at <= t && t < i.to).sort((a, b) => a.at - b.at || Number(!!placeOf(a.card)) - Number(!!placeOf(b.card))).pop();
  const soon = held.filter((i) => i.at > t && i.at - t <= EVENT_MIN);
  const next = soon.find((i) => i.at === soon[0]?.at && placeOf(i.card)) ?? soon[0];
  // Within a quarter of an hour the next one matters more than the end of this one.
  const ev = next && (!on || next.at - t <= NO_END_MIN) ? next : on;

  const due = board.filter((c) => tag(c) === 'ASSIGNMENT').map((card) => ({ card, h: assignmentHeat(card, now), day: itemOf(card)?.day ?? '' }))
    .filter((x): x is { card: Card; h: AssignmentHeat; day: string } => !!x.h && (x.day <= today || x.h.level === 'critical'))
    // What can still be handed in comes before what is already late.
    .sort((a, b) => Number(a.h.hoursLeft < 0) - Number(b.h.hoursLeft < 0) || a.h.hoursLeft - b.h.hoursLeft)[0];
  // With a few hours left to hand something in, an errand at a set time is what comes after, not what is on now. It still rings.
  const pressed = !!due && due.h.hoursLeft >= 0 && due.h.hoursLeft <= PRESSED_H;
  const errand = (i: Item): boolean => tag(i.card) === 'TASK' && !(placeOf(i.card) && onMap(placeOf(i.card) as string)) && !i.card.incoming;

  const tripPick = (): NowPick | null => (go ? pick('trip', go.card, 'Trip today', go.p.text) : null);
  const moving = go && (go.p.phase === 'going' || go.p.phase === 'back');
  if (go && (moving || !ev || (ev.at > t ? go.p.phase === 'before' && t + go.p.mins <= ev.at : go.p.mins <= PACK_UP_MIN))) return tripPick() as NowPick;
  if (ev && !(pressed && errand(ev))) {
    const left = ev.at - t;
    if (left > 0) return pick('event', ev.card, 'Starts soon', `in ${span(left)}`, ev.at);
    return pick('event', ev.card, 'Now', ev.ends ? `until ${hm(ev.to)}` : left === 0 ? 'starting now' : `started ${span(-left)} ago`);
  }

  // Once the time set aside for a report has begun, this is it, and not "4 h free" before the next thing. What is already late does not hide it.
  const session = items.filter((i) => i.booked && tag(i.card) === 'ASSIGNMENT' && i.at <= t && t < i.at + SESSION_MIN).pop();
  if (session && (!due || due.h.hoursLeft < 0)) return pick('assignment', session.card, 'Time to work on it', `since ${hm(session.at)}`, t, true);
  if (due) return pick('assignment', due.card, due.h.level === 'overdue' ? 'Assignment overdue' : due.day <= today ? 'Assignment due today' : 'Assignment due soon', due.h.label);

  const queue = sortQueue(board, now);
  const alarm = queue.find((c) => bandOf(c, now) === 'alarm');
  if (alarm) return pick('alarm', alarm, 'Alarm', '');

  const late = queue.find((c) => {
    if (bandOf(c, now) !== 'urgent' || !c.due || isQuiet(c, now)) return false;
    const i = itemOf(c);
    return !!i && (i.day < today || (i.day === today && i.start !== null && i.start < t));
  });
  if (late) return pick('overdue', late, 'Urgent and overdue', '');

  const n = items.find((i) => i.at > t && i.at < DAY);
  if (n) return pick('next', n.card, n.kind === 'trip' ? 'Trip today' : n.booked && tag(n.card) === 'ASSIGNMENT' ? `Work on it at ${hm(n.at)}` : 'Next', n.kind === 'trip' ? `${(() => { const ride = firstRide(n.card.plan?.out); return ride ? `${ride.word} departs` : 'Leave'; })()} in ${span(n.at - t)}` : n.at - t < 30 ? `in ${span(n.at - t)}` : `${span(n.at - t)} free`, n.at);
  const todo = queue.find((c) => !isNews(c) && !isTrip(c) && !isQuiet(c, now) && ['qa', 'urgent', 'overdue', 'today'].includes(bandOf(c, now)));
  if (todo) return pick('todo', todo, 'First on the list', 'no set times left');
  return pick('clear', undefined, 'Now', '');
}

/** An event this close to the deadline is its reminder, not time booked to work. */
const DEADLINE_MS = 3_600_000;
const stamp = (s: string): number => Date.parse(s.length <= 10 ? `${s}T23:59:59+09:00` : /(Z|[+-]\d\d:?\d\d)$/.test(s) ? s : `${s}+09:00`);

/** When the work sessions booked for an assignment today begin. bookedOf (agenda.ts) leaves out the deadline's own day; here a morning of work on that day counts. */
function sessionsToday(c: Card, today: string): number[] {
  const due = c.due ? stamp(c.due) : Number.POSITIVE_INFINITY;
  return eventStarts(c).filter((s) => s.length > 10).map(stamp)
    .filter((t) => !Number.isNaN(t) && nowIn(new Date(t)).day === today && due - t > DEADLINE_MS);
}

/**
 * His tasks for today: done, and still to do. News, holidays, questions and answers are not tasks, and what is only coming
 * up is not today's. His words on nmy2sm40spd5: "the assignments shouldn't count except planned sessions to work into
 * them". So a report counts by the hours booked for it today, never by its deadline, and a card he marked Ready is not left.
 */
export function dayCount(board: Card[], done: Card[], now: Date): { done: number; left: number } {
  const { day: today } = nowIn(now);
  const work = (c: Card) => !c.deleted && !c.relay && !['INFO', 'HOLIDAY', 'ANSWER', 'QUESTION'].includes(tag(c)) && (!!c.type || !c.ask);
  const n = { done: 0, left: 0 };
  for (const c of board) {
    if (!work(c)) continue;
    const ready = !!c.ready && !isTrip(c);
    if (tag(c) === 'ASSIGNMENT') {
      for (const t of sessionsToday(c, today)) {
        if (now.getTime() >= t + SESSION_MIN * 60_000) n.done++;
        else if (!ready) n.left++;
      }
      continue;
    }
    const day = itemOf(c)?.day;
    if (!ready && (['alarm', 'incoming', 'urgent', 'overdue', 'today'].includes(bandOf(c, now)) || (!!day && day <= today))) n.left++;
  }
  for (const c of done) {
    const at = c.doneAt ? Date.parse(c.doneAt) : Number.NaN;
    if (c.status !== 'done' || !work(c) || c.discarded || !(c.for === 'you' || isTrip(c)) || Number.isNaN(at) || nowIn(new Date(at)).day !== today) continue;
    // Handed in: every session it had today is behind him.
    n.done += tag(c) === 'ASSIGNMENT' ? sessionsToday(c, today).length : 1;
  }
  return n;
}

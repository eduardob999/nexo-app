import { dueAt, tokyoDay, type EcoAppPlan, type EcoStudyPlan, type EcoSummary, type EcoSummaryExtras } from './contract';
import { startTime } from '../urgency';
import type { Card } from '../types';

/**
 * Nexo's side of study control (CONTRACT 10.5): how many minutes he studies today, split between Kanjiba and JLPT, and
 * when. Pure: everything comes from the arguments, so the same inputs always give the same plan.
 */

/** The plan doc as Nexo writes it: the contract fields, plus the minutes he chose for this day, if he chose. */
export interface NexoStudyPlan extends EcoStudyPlan {
  /** Minutes he picked on Today for `day` (0 = rest), or null when the day uses the default. Apps ignore it. */
  chosen?: number | null;
}

/**
 * Kanjiba's adaptive goal for one weekday (users/{uid}/eco/goal), written by PM nexo/kanji_goal.py from his real reviews:
 * starts at 20, rises by 2 on a day he reaches it, eases by 3 on a day he does not. Weekdays at 14:00, at the lab.
 */
export interface KanjiGoal {
  v: 1;
  kind: 'goal';
  app: 'kanjiba';
  /** Tokyo day it is for. A goal for another day is ignored. */
  day: string;
  target: number;
  minutes: number;
  /** No new cards while the backlog is large. */
  pauseNew: boolean;
  weekday: boolean;
  /** "14:00", Tokyo. */
  slot: string;
}

export function isKanjiGoal(x: unknown): x is KanjiGoal {
  if (!x || typeof x !== 'object') return false;
  const o = x as Record<string, unknown>;
  return o.kind === 'goal' && o.app === 'kanjiba' && typeof o.day === 'string' && typeof o.target === 'number' && o.target > 0;
}

export interface StudySettings {
  /** The default minutes per day (Nexo setting, 30 unless he changes it). */
  minutesPerDay: number;
  /** His choice for today (10, 30, 60, or 0 for rest), or null to use the default. */
  today?: number | null;
  /** Kanjiba's adaptive goal. Used on its weekday unless he picked the minutes himself today. */
  goal?: KanjiGoal | null;
}

/** A busy stretch of today, epoch ms. */
export interface Busy { start: number; end: number }

export type StudySummaries = Partial<Record<EcoSummary['app'], EcoSummary & EcoSummaryExtras>>;

export const STUDY_DEFAULT_MINUTES = 30;
/** The choices the Today control offers. 0 is a rest day. */
export const STUDY_CHOICES = [10, 30, 60, 0] as const;
/** JLPT's daily block: Dojo questions at three a minute (CONTRACT 10.5). */
export const JLPT_SECTION_MINUTES = 15;
export const JLPT_QUESTIONS_PER_MINUTE = 3;
/** Kanjiba keeps at least this many minutes before a JLPT section is added to a short day. */
const KANJIBA_FLOOR = 10;
export const QUESTIONS_PER_MINUTE = 6;
/** New items while no buffer drains: about one a minute, never more than this. */
const MAX_NEW = 20;
const MIN = 60_000;
const SLACK = 30 * MIN;
/** A timed card with no end is taken to last an hour (every calendar event is at least one). */
const DEFAULT_CARD = 60 * MIN;
const OPEN_H = 7;
const CLOSE_H = 22;

/** Epoch ms of hh:mm Tokyo time on the Tokyo day of `now`. */
function tokyoAt(now: number, h: number, m = 0): number {
  return Date.parse(`${tokyoDay(now)}T${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00+09:00`);
}

function cardEnd(c: Card, start: number): number {
  const raw = c.dueEnd ?? '';
  const hm = /^(\d\d):(\d\d)$/.exec(raw);
  if (hm) {
    const end = tokyoAt(start, Number(hm[1]), Number(hm[2]));
    if (end > start) return end;
  } else if (raw.includes('T')) {
    const end = Date.parse(raw);
    if (!Number.isNaN(end) && end > start) return end;
  }
  return start + DEFAULT_CARD;
}

/**
 * Today's timed cards as busy stretches: open, his, with a real clock time (the same rule Today uses for "about to
 * start"), on today's Tokyo day. A low-priority INFO card is news, not a commitment, so it does not block time.
 */
export function timedToday(cards: Card[], now: number): Busy[] {
  const day = tokyoDay(now);
  const out: Busy[] = [];
  for (const c of cards) {
    if (c.status !== 'open' || c.deleted || c.for !== 'you') continue;
    if ((c.type ?? '').toUpperCase() === 'INFO' && c.prio === 'low') continue;
    const s = startTime(c);
    if (!s || tokyoDay(s.getTime()) !== day) continue;
    out.push({ start: s.getTime(), end: cardEnd(c, s.getTime()) });
  }
  return out.sort((a, b) => a.start - b.start);
}

/** The minutes for the day: his choice for today if he made one, else the default. */
export function dayMinutes(settings: StudySettings): number {
  const t = settings.today;
  if (t != null && t >= 0) return Math.round(t);
  return Math.max(0, Math.round(settings.minutesPerDay || STUDY_DEFAULT_MINUTES));
}

function free(slot: Busy, busy: Busy[]): boolean {
  return busy.every((b) => slot.end <= b.start - SLACK || slot.start >= b.end + SLACK);
}

/** The first gap of `minutes` between 07:00 and 22:00 Tokyo, from now on, with 30 min of slack around each busy stretch. */
export function findSlot(minutes: number, busy: Busy[], now: number): Busy | null {
  if (minutes <= 0) return null;
  const len = minutes * MIN;
  const close = tokyoAt(now, CLOSE_H);
  // Start on the next five-minute mark, so the slot does not move with every minute of the clock.
  let t = Math.max(tokyoAt(now, OPEN_H), Math.ceil(now / (5 * MIN)) * 5 * MIN);
  const blocks = busy.map((b) => ({ start: b.start - SLACK, end: b.end + SLACK })).sort((a, b) => a.start - b.start);
  for (const b of blocks) {
    if (b.end <= t) continue;
    if (b.start - t >= len) break;
    t = Math.max(t, b.end);
  }
  return t + len <= close ? { start: t, end: t + len } : null;
}

const restPlan = (): EcoAppPlan => ({ minutes: 0, maxItems: 0, maxNew: 0, slot: null, focus: null, note: 'Rest day' });

function kanjibaNote(minutes: number, maxItems: number, maxNew: number, goal = false): string {
  if (goal) return `Goal ${maxItems} reviews · ${maxNew === 0 ? 'new cards paused' : `up to ${maxNew} new`}`;
  return `${minutes} min · ${maxItems} questions · ${maxNew === 0 ? 'reviews only' : `up to ${maxNew} new`}`;
}

/**
 * Builds today's plan. JLPT gets 15 minutes of Dojo questions when its summary has something due (or when it has no summary
 * yet, since the app is known), and keeps it for the rest of the day once given. Kanjiba gets the rest at six questions
 * a minute, with no new items while its backlog buffer holds anything. A short day goes to Kanjiba alone.
 * `prev` is the stored plan: a slot it already gave today is kept while it is still ahead and still free.
 */
export function buildStudyPlan(summaries: StudySummaries, todayTimedCards: Busy[], settings: StudySettings, now: number,
  prev: NexoStudyPlan | null = null): NexoStudyPlan {
  const day = tokyoDay(now);
  const today = prev && prev.day === day ? prev : null;
  const minutes = dayMinutes(settings);
  const chosen = settings.today != null && settings.today >= 0 ? Math.round(settings.today) : null;
  const base = { v: 1 as const, kind: 'plan' as const, day, updatedAt: now, minutes, chosen };
  if (minutes === 0) return { ...base, apps: { kanjiba: restPlan(), jlpt: restPlan() } };

  const k = summaries.kanjiba;
  const j = summaries.jlpt;
  const kanjibaHasWork = !k || dueAt(k, now) > 0 || (k.buffered ?? 0) > 0 || k.newToday > 0;
  const jlptDue = !j || dueAt(j, now) > 0 || (today?.apps.jlpt?.minutes ?? 0) > 0;
  const jlptOn = jlptDue && (!kanjibaHasWork || minutes - JLPT_SECTION_MINUTES >= KANJIBA_FLOOR);
  const jMin = jlptOn ? Math.min(JLPT_SECTION_MINUTES, minutes) : 0;
  const kMin = minutes - jMin;

  const g = settings.goal;
  const goal = g && g.day === day && g.weekday && chosen == null && kMin > 0 ? g : null;
  const maxItems = goal ? goal.target : kMin * QUESTIONS_PER_MINUTE;
  const maxNew = goal?.pauseNew || (k?.buffered ?? 0) > 0 ? 0 : Math.min(MAX_NEW, Math.round(maxItems / QUESTIONS_PER_MINUTE));

  // One block for the day: Kanjiba first, then the JLPT section. A slot already given today stays while it holds.
  const prevSlot = today ? joined(today) : null;
  const keep = prevSlot && prevSlot.end - prevSlot.start === minutes * MIN && prevSlot.end > now
    && prevSlot.end <= tokyoAt(now, CLOSE_H) && free(prevSlot, todayTimedCards) ? prevSlot : null;
  // On a goal day the block sits at the goal's hour (14:00 at the lab) while that is still ahead and free.
  const hm = goal ? /^(\d\d):(\d\d)$/.exec(goal.slot) : null;
  const at = hm ? tokyoAt(now, Number(hm[1]), Number(hm[2])) : 0;
  const pref = hm && at + minutes * MIN > now && free({ start: at, end: at + minutes * MIN }, todayTimedCards)
    ? { start: at, end: at + minutes * MIN } : null;
  const slot = pref ?? keep ?? findSlot(minutes, todayTimedCards, now);
  const split = slot ? slot.start + kMin * MIN : 0;

  const kanjiba: EcoAppPlan = kMin > 0
    ? { minutes: kMin, maxItems, maxNew, slot: slot ? { start: slot.start, end: split } : null, focus: null, note: kanjibaNote(kMin, maxItems, maxNew, !!goal) }
    : restPlan();
  const jlpt: EcoAppPlan = jMin > 0
    ? { minutes: jMin, maxItems: jMin * JLPT_QUESTIONS_PER_MINUTE, maxNew: 0, slot: slot ? { start: split, end: slot.end } : null, focus: null,
      note: `${jMin} min · ${jMin * JLPT_QUESTIONS_PER_MINUTE} questions` }
    : { ...restPlan(), note: j ? 'Nothing due today' : 'Rest day' };
  return { ...base, apps: { kanjiba, jlpt } };
}

/** The whole study block of a stored plan, or null if it had no slot. */
function joined(p: EcoStudyPlan): Busy | null {
  const slots = Object.values(p.apps).map((a) => a?.slot).filter((s): s is Busy => !!s);
  if (!slots.length) return null;
  return { start: Math.min(...slots.map((s) => s.start)), end: Math.max(...slots.map((s) => s.end)) };
}

/** Same plan apart from when it was written. Decides whether a write is needed. */
export function sameStudyPlan(a: NexoStudyPlan | null | undefined, b: NexoStudyPlan | null | undefined): boolean {
  if (!a || !b) return !a && !b;
  const strip = (p: NexoStudyPlan) => JSON.stringify({ day: p.day, minutes: p.minutes, chosen: p.chosen ?? null,
    apps: ['kanjiba', 'jlpt'].map((id) => {
      const x = p.apps[id as keyof typeof p.apps];
      return x ? [x.minutes, x.maxItems, x.maxNew, x.slot?.start ?? null, x.slot?.end ?? null, x.focus, x.note] : null;
    }) });
  return strip(a) === strip(b);
}

/** Whether a stored plan may be replaced now: never twice within ten minutes unless he asked for it. */
export const PLAN_WRITE_GAP = 10 * MIN;
export function mayWritePlan(stored: NexoStudyPlan | null, next: NexoStudyPlan, lastWriteAt: number, now: number): boolean {
  if (sameStudyPlan(stored, next)) return false;
  return now - lastWriteAt >= PLAN_WRITE_GAP && (!stored || stored.day !== next.day || now - stored.updatedAt >= PLAN_WRITE_GAP);
}

/** "14:30" in Tokyo. */
export function hhmm(ms: number): string {
  return new Date(ms).toLocaleTimeString('en-GB', { timeZone: 'Asia/Tokyo', hour: '2-digit', minute: '2-digit', hour12: false });
}

/** "4,212 in buffer · clear by 14 Mar", or '' with nothing buffered. */
export function bufferLine(s: EcoSummaryExtras | undefined): string {
  const n = s?.buffered ?? 0;
  if (n <= 0) return '';
  const by = s?.bufferClearBy ? new Date(`${s.bufferClearBy}T12:00:00+09:00`) : null;
  const when = by && !Number.isNaN(by.getTime())
    ? ` · clear by ${by.toLocaleDateString('en-GB', { timeZone: 'Asia/Tokyo', day: 'numeric', month: 'short' })}` : '';
  return `${n.toLocaleString('en-US')} in buffer${when}`;
}

/**
 * Done and target for one app today. The target is the summary's own when it was written today, else the plan's: a
 * summary from an earlier day carries that day's target.
 */
export function progress(s: (EcoSummary & EcoSummaryExtras) | undefined, plan: EcoAppPlan | null, now: number): { done: number; target: number } {
  const fresh = s && tokyoDay(s.updatedAt) === tokyoDay(now);
  const own = fresh ? s.todayTarget ?? null : null;
  const target = own ?? plan?.maxItems ?? s?.todayTarget ?? 0;
  const done = fresh ? (s.todayDone ?? (s.lastAnswerAt != null && tokyoDay(s.lastAnswerAt) === tokyoDay(now) ? s.doneToday : 0)) : 0;
  return { done, target };
}

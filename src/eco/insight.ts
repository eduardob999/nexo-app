import { ECO_STUDY_APPS, readInsight, tokyoDay, type EcoDay, type EcoStudyApp } from './contract';
import type { StudySummaries } from './plan';

/**
 * What the Study page shows beyond today (CONTRACT 11.1), from the summaries and the clock. Pure. Every function accepts
 * docs without the v1.2 fields, and answers null or an empty list when there is nothing true to draw.
 */

const DAY = 86_400_000;
export const HEAT_WEEKS = 18;
/** Under this many answers a percentage says more about luck than about him. The apps use the same floor. */
const MIN_SHARE = 20;
const ISO = /^\d{4}-\d{2}-\d{2}$/;

const noon = (day: string) => Date.parse(`${day}T12:00:00Z`);
export const addDays = (day: string, n: number) => new Date(noon(day) + n * DAY).toISOString().slice(0, 10);
/** Whole days from a to b. */
const daysBetween = (a: string, b: string) => Math.round((noon(b) - noon(a)) / DAY);
/** 0 for Monday. */
const weekday = (day: string) => (new Date(noon(day)).getUTCDay() + 6) % 7;

export interface StudyDay { day: string; n: number; right: number; by: Partial<Record<EcoStudyApp, EcoDay>> }

/** Both apps added together, one entry per day with an answer. */
export function studyDays(s: StudySummaries): Map<string, StudyDay> {
  const out = new Map<string, StudyDay>();
  for (const app of ECO_STUDY_APPS) {
    // A day listed twice counts once, the later entry.
    for (const [day, d] of new Map(readInsight(s[app]).history.map((x) => [x.day, x] as const))) {
      if (d.n <= 0 || Number.isNaN(noon(day))) continue;
      const e = out.get(day) ?? { day, n: 0, right: 0, by: {} };
      const right = Math.min(d.right, d.n);
      out.set(day, { day, n: e.n + d.n, right: e.right + right, by: { ...e.by, [app]: { day, n: d.n, right } } });
    }
  }
  return out;
}

/** The apps that send a history, in the order they are always named. */
export const withHistory = (s: StudySummaries): EcoStudyApp[] => ECO_STUDY_APPS.filter((a) => readInsight(s[a]).history.length > 0);

export type Level = 0 | 1 | 2 | 3 | 4;
export interface HeatCell { day: string; col: number; row: number; n: number; level: Level }
export interface Heat { cells: HeatCell[]; months: { col: number; label: string }[]; legend: string[]; total: number; active: number }

/** Four steps of answers a day, cut so his usual busy day reaches the darkest and one rare day does not flatten the rest. */
export function heatCuts(ns: readonly number[]): [number, number, number] {
  const v = [...ns].sort((a, b) => a - b);
  const top = Math.max(4, v[Math.floor((v.length - 1) * 0.9)] ?? 4);
  return [Math.ceil(top / 4), Math.ceil(top / 2), Math.ceil((top * 3) / 4)];
}
const levelOf = (n: number, c: readonly number[]): Level => (n <= 0 ? 0 : 1 + c.filter((x) => n > x).length) as Level;

/** 18 columns of Monday to Sunday, the last one this week, or null when no app sends a history. */
export function heatmap(s: StudySummaries, now: number): Heat | null {
  const days = studyDays(s);
  const today = tokyoDay(now);
  const start = addDays(today, -weekday(today) - (HEAT_WEEKS - 1) * 7);
  const shown = [...days.values()].filter((d) => d.day >= start && d.day <= today);
  if (!shown.length) return null;
  const cuts = heatCuts(shown.map((d) => d.n));
  const cells = Array.from({ length: daysBetween(start, today) + 1 }, (_, i): HeatCell => {
    const day = addDays(start, i);
    const n = days.get(day)?.n ?? 0;
    return { day, col: Math.floor(i / 7), row: i % 7, n, level: levelOf(n, cuts) };
  });
  const months: Heat['months'] = [];
  for (let col = 0; col < HEAT_WEEKS; col++) {
    const m = addDays(start, col * 7);
    if (col === 0 || m.slice(5, 7) !== addDays(m, -7).slice(5, 7)) months.push({ col, label: fmt(m, { month: 'short' }) });
  }
  // The first month is dropped when the next one starts too close to leave room for both names.
  if (months[1] && months[1].col < 3) months.shift();
  return {
    cells, months: months.filter((m) => m.col < HEAT_WEEKS - 1), legend: [range(1, cuts[0]), range(cuts[0] + 1, cuts[1]), range(cuts[1] + 1, cuts[2]), `${cuts[2] + 1}+`],
    total: shown.reduce((t, d) => t + d.n, 0), active: shown.length,
  };
}
const range = (a: number, b: number) => (a >= b ? `${a}` : `${a} to ${b}`);

export interface Week { from: string; to: string; n: number; days: number; right: number }
const span = (days: Map<string, StudyDay>, from: string, to: string): Week => {
  const w = { from, to, n: 0, days: 0, right: 0 };
  for (const d of days.values()) if (d.day >= from && d.day <= to) { w.n += d.n; w.days += 1; w.right += d.right; }
  return w;
};

/** The heatmap in rows, newest first, for whoever would rather read than look. */
export function weekRows(s: StudySummaries, now: number): Week[] {
  const days = studyDays(s);
  const today = tokyoDay(now);
  const monday = addDays(today, -weekday(today));
  return Array.from({ length: HEAT_WEEKS }, (_, i) => span(days, addDays(monday, -7 * i), addDays(monday, -7 * i + 6))).filter((w) => w.n > 0);
}

const share = (w: Week) => (w.n >= MIN_SHARE ? `${Math.round((w.right / w.n) * 100)}% right first time` : '');
const said = (w: Week) => [`${count(w.n, 'answer')} on ${count(w.days, 'day')}`, share(w)].filter(Boolean).join(', ');

/**
 * "This week 412 answers on 3 days, 71% right first time; by Thu last week 380 answers on 4 days, 68% right first time."
 * Last week is cut at the same weekday, so a Tuesday is not held against a whole week. '' when neither has an answer.
 */
export function weekLine(s: StudySummaries, now: number): string {
  const days = studyDays(s);
  const today = tokyoDay(now);
  const monday = addDays(today, -weekday(today));
  const a = span(days, monday, today);
  const b = span(days, addDays(monday, -7), addDays(today, -7));
  if (!a.n && !b.n) return '';
  const by = weekday(today) === 6 ? 'last week' : `by ${fmt(today, { weekday: 'short' })} last week`;
  return `This week ${a.n ? said(a) : 'no answers yet'}; ${by} ${b.n ? said(b) : 'none'}.`;
}

export interface Streak { days: number; today: boolean; longest: number | null; last: string | null }

/**
 * Days in a row with an answer in either app, ending today or yesterday. A doc with no history still says how many days
 * its own run has and when it ended, so those days count too. Null when nothing was ever answered.
 */
export function studyStreak(s: StudySummaries, now: number): Streak | null {
  const today = tokyoDay(now);
  const used = new Set<string>([...studyDays(s).keys()].filter((d) => d <= today));
  const hasHistory = used.size > 0;
  for (const app of ECO_STUDY_APPS) {
    const d = s[app];
    if (!d || typeof d.lastAnswerAt !== 'number' || !Number.isFinite(d.lastAnswerAt) || d.lastAnswerAt <= 0 || d.lastAnswerAt > now + DAY) continue;
    const end = tokyoDay(d.lastAnswerAt);
    const run = Number.isFinite(d.streakDays) ? Math.min(3650, Math.max(1, Math.floor(d.streakDays))) : 1;
    for (let i = 0; i < run; i++) used.add(addDays(end, -i));
  }
  if (!used.size) return null;
  const all = [...used].sort();
  let longest = 0;
  for (let i = 0, run = 0; i < all.length; i++) {
    run = i > 0 && daysBetween(all[i - 1] as string, all[i] as string) === 1 ? run + 1 : 1;
    longest = Math.max(longest, run);
  }
  let days = 0;
  for (let d = used.has(today) ? today : addDays(today, -1); used.has(d); d = addDays(d, -1)) days += 1;
  return { days, today: used.has(today), longest: hasHistory ? longest : null, last: all[all.length - 1] ?? null };
}

export interface DueDay { day: string; n: number }

/**
 * Reviews due per day from today. The doc counts from the day it was written, so on a later day what has fallen due since
 * is all due today, and the far end has fewer days. Empty when the app sends none, or its days are all behind.
 */
export function dueAhead(s: StudySummaries, app: EcoStudyApp, now: number): DueDay[] {
  const d = s[app];
  const f = readInsight(d).forecast;
  if (!d || !f.length) return [];
  const today = tokyoDay(now);
  const late = Math.max(0, daysBetween(tokyoDay(d.updatedAt), today));
  if (late >= f.length) return [];
  const first = f.slice(0, late + 1).reduce((t, n) => t + n, 0);
  return [first, ...f.slice(late + 1)].map((n, i) => ({ day: addDays(today, i), n }));
}

export const accuracies = (s: StudySummaries): { app: EcoStudyApp; share: number }[] =>
  ECO_STUDY_APPS.flatMap((app) => { const a = readInsight(s[app]).accuracy30; return a == null ? [] : [{ app, share: a }]; });

export const weakItems = (s: StudySummaries): { app: EcoStudyApp; label: string; note: string; href: string }[] =>
  ECO_STUDY_APPS.flatMap((app) => readInsight(s[app]).weak.filter((w) => w.label.trim()).map((w) => ({ app, ...w })));

/** The last 14 days for the strip on Today, oldest first, or null without a history. */
export function fortnight(s: StudySummaries, now: number): { levels: Level[]; used: number } | null {
  const h = heatmap(s, now);
  if (!h) return null;
  const last = h.cells.slice(-14);
  return { levels: last.map((c) => c.level), used: last.filter((c) => c.n > 0).length };
}

export const count = (n: number, one: string) => `${n.toLocaleString('en-US')} ${one}${n === 1 ? '' : 's'}`;
/** A calendar day in words, whatever the phone's time zone. */
export function fmt(day: string, o: Intl.DateTimeFormatOptions = { weekday: 'short', day: 'numeric', month: 'short' }): string {
  return ISO.test(day) ? new Date(noon(day)).toLocaleDateString('en-GB', { ...o, timeZone: 'UTC' }).replace(',', '') : day;
}

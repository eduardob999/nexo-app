/**
 * Kaji statistics. His words, 2026-12-20 (nmxvvsfzn2d8): "I want a tab in Kaji that breaks down all the Kaji statistics, frequencies and
 * so on, we want to make our lifestyle more efficient". Pure: computed from the append-only log every time, nothing stored.
 */
import { cadence } from './adaptive';
import { tamaParts } from './burden';
import { WEEK, weekStartsThrough } from './cycles';
import type { Estimate, LogEvent, Member, Settings, TaskType } from './model';
import { CUSTOM_ID, customTask } from './quicklog';
import { DAY, dayStart, JST, MIN } from './time';

/** Six parts of the day, for the hour pattern. */
export const DAY_PARTS = [
  { label: 'Night', from: 0, to: 6 }, { label: 'Morning', from: 6, to: 10 }, { label: 'Midday', from: 10, to: 14 },
  { label: 'Afternoon', from: 14, to: 18 }, { label: 'Evening', from: 18, to: 22 }, { label: 'Late', from: 22, to: 24 },
] as const;

/** Minutes spent and tama earned per person in one doing: the same numbers the Balance tab adds up. */
export type Work = (e: LogEvent) => Record<string, { minutes: number; tama: number }>;
type ByUid = Record<string, number>;

export function workOf(tasks: TaskType[], estimates: Record<string, Estimate>, members: Member[], s: Settings): Work {
  const byId = new Map(tasks.map((x) => [x.id, x]));
  const rest = new Set(s.restDays ?? []);
  return (e) => {
    const out: Record<string, { minutes: number; tama: number }> = {};
    const task = byId.get(e.taskId) ?? (e.taskId === CUSTOM_ID ? customTask(e.custom ?? '') : undefined);
    if (!task) return out;
    const at = (uid: string) => (out[uid] ??= { minutes: 0, tama: 0 });
    for (const p of tamaParts(e, task, estimates[e.taskId], members, s, rest)) {
      at(p.uid).minutes += p.minutes;
      for (const [uid, got] of Object.entries(p.got)) at(uid).tama += got;
    }
    return out;
  };
}

function addWork(e: LogEvent, work: Work | undefined, minutes: ByUid, tama: ByUid): void {
  for (const [uid, w] of Object.entries(work?.(e) ?? {})) {
    minutes[uid] = (minutes[uid] ?? 0) + w.minutes;
    tama[uid] = (tama[uid] ?? 0) + w.tama;
  }
}

export interface ChoreStat {
  task: TaskType;
  /** Doings in the last 28 days, and over the whole log. */
  n28: number;
  nAll: number;
  /** Median days between doings, over the whole log; null with fewer than two. */
  gapDays: number | null;
  /** What the adaptive schedule plans it at (adaptive.ts cadence). Null for daily routines and logged-only chores. */
  planEvery: number | null;
  /** The catalog's number, for comparison. Null for logged-only chores. */
  catalogEvery: number | null;
  byUid: Record<string, number>;
  /** Minutes and tama per person over the whole log. */
  minByUid: Record<string, number>;
  tamaByUid: Record<string, number>;
  /** Doings per weekday, 0 = Sunday, over the whole log. */
  byDow: number[];
  /** Doings per part of the day (DAY_PARTS). */
  byPart: number[];
  meanMin: number | null;
  /** Last 14 days against the 14 before. */
  trend: { recent: number; before: number };
  lastAt: number;
  /** Dismissed or moved, last 28 days. */
  skipped28: number;
  /** Switched off but kept for its history (the chores split on 2026-12-20). */
  legacy: boolean;
}

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? (s[m] as number) : ((s[m - 1] as number) + (s[m] as number)) / 2;
}

const local = (ms: number, tz: number) => new Date(ms + tz * MIN);

export function choreStats(tasks: TaskType[], log: LogEvent[], now: number, tz = JST, work?: Work): ChoreStat[] {
  const out: ChoreStat[] = [];
  for (const task of tasks) {
    // the chore's own doings only: a split chore's history shows once, under the old chore it was logged as
    const own = log.filter((e) => e.kind === 'done' && e.taskId === task.id && e.at <= now);
    if (!task.active && !own.length) continue;
    const times = own.map((e) => e.at).sort((a, b) => a - b);
    const gaps = times.slice(1).map((t, i) => (t - (times[i] as number)) / DAY).filter((g) => g > 0.25);
    const byUid: Record<string, number> = {};
    const minByUid: ByUid = {};
    const tamaByUid: ByUid = {};
    for (const e of own) addWork(e, work, minByUid, tamaByUid);
    const byDow = [0, 0, 0, 0, 0, 0, 0];
    const byPart = DAY_PARTS.map(() => 0);
    for (const e of own) {
      for (const u of doers(e)) byUid[u] = (byUid[u] ?? 0) + 1;
      const d = local(e.start ?? e.at, tz);
      byDow[d.getUTCDay()]! += 1;
      const h = d.getUTCHours();
      byPart[DAY_PARTS.findIndex((p) => h >= p.from && h < p.to)]! += 1;
    }
    const timed = own.filter((e) => e.minutes > 0);
    const per = task.freq.adhoc || task.freq.times === 0 ? null : task.freq.perDays / task.freq.times;
    const repeating = task.active && per !== null && per > 1 && !task.after && !task.morningAfter;
    out.push({
      task,
      n28: own.filter((e) => e.at >= now - 28 * DAY).length,
      nAll: own.length,
      gapDays: gaps.length ? median(gaps) : null,
      planEvery: repeating ? cadence(task, log, now, tz).days : null,
      catalogEvery: per,
      byUid, minByUid, tamaByUid, byDow, byPart,
      meanMin: timed.length ? timed.reduce((a, e) => a + e.minutes, 0) / timed.length : null,
      trend: { recent: own.filter((e) => e.at >= now - 14 * DAY).length, before: own.filter((e) => e.at >= now - 28 * DAY && e.at < now - 14 * DAY).length },
      lastAt: times[times.length - 1] ?? 0,
      skipped28: log.filter((e) => e.taskId === task.id && (e.kind === 'dismissed' || e.kind === 'rescheduled') && e.at >= now - 28 * DAY).length,
      legacy: !task.active,
    });
  }
  return out.sort((a, b) => b.n28 - a.n28 || b.nAll - a.nAll || (a.task.id < b.task.id ? -1 : 1));
}

/** Who did it: a chore done together counts once for each of them. */
const doers = (e: LogEvent): Set<string> => new Set(e.split?.length ? e.split.map((p) => p.uid) : [e.uid]);

export interface WeekRow { from: number; byUid: ByUid; total: number }
export interface WorkWeekRow extends WeekRow { minByUid: ByUid; tamaByUid: ByUid }

/** Chores done per person in each of the last `weeks` weeks (Monday to Sunday), oldest first. */
export function weekly(log: LogEvent[], members: Member[], now: number, weeks = 8, tz = JST, work?: Work): WorkWeekRow[] {
  const today = dayStart(now, tz);
  const dow = (local(today, tz).getUTCDay() + 6) % 7;      // 0 = Monday
  const monday = today - dow * DAY;
  return Array.from({ length: weeks }, (_, k) => {
    const from = monday - (weeks - 1 - k) * 7 * DAY;
    const byUid: Record<string, number> = Object.fromEntries(members.map((m) => [m.uid, 0]));
    const minByUid: ByUid = {};
    const tamaByUid: ByUid = {};
    for (const e of log) {
      if (e.kind !== 'done' || e.at < from || e.at >= from + 7 * DAY) continue;
      for (const u of doers(e)) byUid[u] = (byUid[u] ?? 0) + 1;
      addWork(e, work, minByUid, tamaByUid);
    }
    return { from, byUid, minByUid, tamaByUid, total: Object.values(byUid).reduce((a, b) => a + b, 0) };
  });
}

export interface Summary { done28: number; byUid28: Record<string, number>; minutesByUid28: Record<string, number>; tamaByUid28: Record<string, number>; plannedShare: number | null; skipped28: number; activeDays28: number }

/** The household over the last 28 days: how much, by whom, and how much of it was the planned chore at its planned time. */
export function summary(log: LogEvent[], members: Member[], now: number, tz = JST, work?: Work): Summary {
  const recent = log.filter((e) => e.at >= now - 28 * DAY && e.at <= now);
  const done = recent.filter((e) => e.kind === 'done');
  const byUid28: Record<string, number> = Object.fromEntries(members.map((m) => [m.uid, 0]));
  const minutesByUid28: Record<string, number> = Object.fromEntries(members.map((m) => [m.uid, 0]));
  for (const e of done) {
    const parts = e.split?.length ? e.split : [{ uid: e.uid, minutes: e.minutes }];
    for (const p of parts) { byUid28[p.uid] = (byUid28[p.uid] ?? 0) + 1; minutesByUid28[p.uid] = (minutesByUid28[p.uid] ?? 0) + p.minutes; }
  }
  const tamaByUid28: ByUid = Object.fromEntries(members.map((m) => [m.uid, 0]));
  for (const e of done) addWork(e, work, {}, tamaByUid28);
  return {
    done28: done.length, byUid28, minutesByUid28, tamaByUid28,
    plannedShare: done.length ? done.filter((e) => e.planned).length / done.length : null,
    skipped28: recent.filter((e) => e.kind === 'dismissed' || e.kind === 'rescheduled').length,
    activeDays28: new Set(done.map((e) => dayStart(e.at, tz))).size,
  };
}

/** Chores done per person in each week of the balance season containing `now` (cycles.ts), Monday first, up to the current week. */
export function seasonWeekly(log: LogEvent[], members: Member[], now: number, tz = JST): WeekRow[] {
  return weekStartsThrough(now, tz).map((from) => {
    const byUid: Record<string, number> = Object.fromEntries(members.map((m) => [m.uid, 0]));
    for (const e of log) {
      if (e.kind !== 'done' || e.at < from || e.at >= from + WEEK || e.at > now) continue;
      for (const u of doers(e)) byUid[u] = (byUid[u] ?? 0) + 1;
    }
    return { from, byUid, total: Object.values(byUid).reduce((a, b) => a + b, 0) };
  });
}

/*
 * Time and liking. His words, 2026-12-22 (nmxys85cnyod): "break down not only on amount of times but also in time and how much we like it
 * [...] how much does doing something late at night affect the ratings [...] who is more efficient doing something".
 */

/** A group is compared only from this many doings up. */
export const MIN_N = 3;
/** Smaller differences are not mentioned: minutes as a share of the slower side, ratings in points out of 5. */
const MIN_MINUTES_GAP = 0.15;
const MIN_RATING_GAP = 0.5;

export const RATINGS = ['effort', 'dislike', 'enjoyment'] as const;
export type RatingKey = (typeof RATINGS)[number];
/** A mean always travels with its sample size. */
export interface Avg { n: number; mean: number | null }
export interface Metrics { n: number; minutes: Avg; effort: Avg; dislike: Avg; enjoyment: Avg }

function avg(xs: number[]): Avg {
  return { n: xs.length, mean: xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null };
}

/**
 * The minutes one person took alone, or null when the log cannot say: a shared doing is not anybody's own time, and a fixed chore is logged
 * at its set length without being timed, so only an edited length counts.
 */
export function soloMinutes(e: LogEvent, task: TaskType | undefined): number | null {
  if (!(e.minutes > 0) || (e.split && e.split.length > 1)) return null;
  if (task?.mode === 'fixed' && e.minutes === task.priorMinutes) return null;
  return e.minutes;
}

function rating(e: LogEvent, k: RatingKey): number | null {
  const v = e[k];
  return typeof v === 'number' && v >= 1 && v <= 5 ? v : null;
}

const nums = (xs: (number | null)[]) => xs.filter((x): x is number => x !== null);

function metrics(events: LogEvent[], taskOf: Map<string, TaskType>): Metrics {
  const r = (k: RatingKey) => avg(nums(events.map((e) => rating(e, k))));
  return { n: events.length, minutes: avg(nums(events.map((e) => soloMinutes(e, taskOf.get(e.taskId))))), effort: r('effort'), dislike: r('dislike'), enjoyment: r('enjoyment') };
}

const doneBy = (log: LogEvent[], now: number) => log.filter((e) => e.kind === 'done' && e.at <= now);
const index = (tasks: TaskType[]) => new Map(tasks.map((x) => [x.id, x]));

/** Minutes and ratings of each chore by the person who logged it (the ratings are theirs): taskId, then uid. */
export function personMetrics(tasks: TaskType[], log: LogEvent[], now: number): Record<string, Record<string, Metrics>> {
  const taskOf = index(tasks);
  const groups: Record<string, Record<string, LogEvent[]>> = {};
  for (const e of doneBy(log, now)) ((groups[e.taskId] ??= {})[e.uid] ??= []).push(e);
  return Object.fromEntries(Object.entries(groups).map(([id, by]) => [id, Object.fromEntries(Object.entries(by).map(([u, es]) => [u, metrics(es, taskOf)]))]));
}

const partOf = (e: LogEvent, tz: number) => {
  const h = local(e.start ?? e.at, tz).getUTCHours();
  return DAY_PARTS.findIndex((p) => h >= p.from && h < p.to);
};

/** Minutes and ratings per part of the day, in the order of DAY_PARTS. Raw means: each part has its own mix of chores. */
export function partMetrics(tasks: TaskType[], log: LogEvent[], now: number, tz = JST): Metrics[] {
  const taskOf = index(tasks);
  const done = doneBy(log, now);
  return DAY_PARTS.map((_, i) => metrics(done.filter((e) => partOf(e, tz) === i), taskOf));
}

/** Late is 22:00 to 06:00: the Late and Night parts together. */
const isLate = (e: LogEvent, tz: number) => DAY_PARTS[partOf(e, tz)]?.label === 'Late' || DAY_PARTS[partOf(e, tz)]?.label === 'Night';

export interface LateEffect { metric: 'minutes' | RatingKey; late: number; rest: number; nLate: number; nRest: number }

/**
 * Late against the rest of the day, comparing only the same chore done by the same person at both times, so a quick chore that always falls
 * late, or one person who is always up late, does not pass for an effect of the hour. Both means carry the weights of the late doings.
 */
export function lateEffects(tasks: TaskType[], log: LogEvent[], now: number, tz = JST): LateEffect[] {
  const taskOf = index(tasks);
  const done = doneBy(log, now).filter((e) => e.taskId !== 'custom');
  return (['minutes', ...RATINGS] as const).flatMap((metric) => {
    const cells = new Map<string, { late: number[]; rest: number[] }>();
    for (const e of done) {
      const v = metric === 'minutes' ? soloMinutes(e, taskOf.get(e.taskId)) : rating(e, metric);
      if (v === null) continue;
      const key = `${e.taskId}|${e.uid}`;
      const c = cells.get(key) ?? { late: [], rest: [] };
      c[isLate(e, tz) ? 'late' : 'rest'].push(v);
      cells.set(key, c);
    }
    let late = 0, rest = 0, nLate = 0, nRest = 0;
    for (const c of cells.values()) {
      const l = avg(c.late), r = avg(c.rest);
      if (l.mean === null || r.mean === null) continue;
      late += l.mean * l.n; rest += r.mean * l.n; nLate += l.n; nRest += r.n;
    }
    return nLate >= MIN_N && nRest >= MIN_N ? [{ metric, late: late / nLate, rest: rest / nLate, nLate, nRest }] : [];
  });
}

export type Finding =
  | { kind: 'faster' | 'mindsLess' | 'enjoysMore'; taskId: string; uid: string; other: string; value: number; otherValue: number; n: number; otherN: number }
  | ({ kind: 'late' } & LateEffect);

/** Differences big enough to mention, from groups of at least MIN_N. They say what the log shows, never why. */
export function findings(tasks: TaskType[], log: LogEvent[], members: Member[], now: number, tz = JST): Finding[] {
  const late: Finding[] = lateEffects(tasks, log, now, tz)
    .filter((x) => x.metric === 'minutes' ? Math.abs(x.late - x.rest) / Math.max(x.late, x.rest) >= MIN_MINUTES_GAP : Math.abs(x.late - x.rest) >= MIN_RATING_GAP)
    .map((x) => ({ kind: 'late', ...x }));
  const per = personMetrics(tasks, log, now);
  const people: Finding[] = [];
  for (const task of tasks) {
    const compare = (kind: 'faster' | 'mindsLess' | 'enjoysMore', key: 'minutes' | RatingKey) => {
      const xs = members.flatMap((m) => {
        const a = per[task.id]?.[m.uid]?.[key];
        return a && a.mean !== null && a.n >= MIN_N ? [{ uid: m.uid, v: a.mean, n: a.n }] : [];
      }).sort((a, b) => (kind === 'enjoysMore' ? b.v - a.v : a.v - b.v));
      const best = xs[0], last = xs[xs.length - 1];
      if (!best || !last || best === last) return;
      const gap = Math.abs(last.v - best.v);
      if (kind === 'faster' ? gap / last.v < MIN_MINUTES_GAP : gap < MIN_RATING_GAP) return;
      people.push({ kind, taskId: task.id, uid: best.uid, other: last.uid, value: best.v, otherValue: last.v, n: best.n, otherN: last.n });
    };
    compare('faster', 'minutes'); compare('mindsLess', 'dislike'); compare('enjoysMore', 'enjoyment');
  }
  return [...late, ...people];
}

/**
 * Kaji statistics. His words, 2026-12-20 (nmxvvsfzn2d8): "I want a tab in Kaji that breaks down all the Kaji statistics, frequencies and
 * so on, we want to make our lifestyle more efficient". Pure: computed from the append-only log every time, nothing stored.
 */
import { cadence } from './adaptive';
import { WEEK, weekStartsThrough } from './cycles';
import type { LogEvent, Member, TaskType } from './model';
import { DAY, dayStart, JST, MIN } from './time';

/** Six parts of the day, for the hour pattern. */
export const DAY_PARTS = [
  { label: 'Night', from: 0, to: 6 }, { label: 'Morning', from: 6, to: 10 }, { label: 'Midday', from: 10, to: 14 },
  { label: 'Afternoon', from: 14, to: 18 }, { label: 'Evening', from: 18, to: 22 }, { label: 'Late', from: 22, to: 24 },
] as const;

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

export function choreStats(tasks: TaskType[], log: LogEvent[], now: number, tz = JST): ChoreStat[] {
  const out: ChoreStat[] = [];
  for (const task of tasks) {
    // the chore's own doings only: a split chore's history shows once, under the old chore it was logged as
    const own = log.filter((e) => e.kind === 'done' && e.taskId === task.id && e.at <= now);
    if (!task.active && !own.length) continue;
    const times = own.map((e) => e.at).sort((a, b) => a - b);
    const gaps = times.slice(1).map((t, i) => (t - (times[i] as number)) / DAY).filter((g) => g > 0.25);
    const byUid: Record<string, number> = {};
    const byDow = [0, 0, 0, 0, 0, 0, 0];
    const byPart = DAY_PARTS.map(() => 0);
    for (const e of own) {
      for (const u of new Set(e.split?.length ? e.split.map((p) => p.uid) : [e.uid])) byUid[u] = (byUid[u] ?? 0) + 1;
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
      byUid, byDow, byPart,
      meanMin: timed.length ? timed.reduce((a, e) => a + e.minutes, 0) / timed.length : null,
      trend: { recent: own.filter((e) => e.at >= now - 14 * DAY).length, before: own.filter((e) => e.at >= now - 28 * DAY && e.at < now - 14 * DAY).length },
      lastAt: times[times.length - 1] ?? 0,
      skipped28: log.filter((e) => e.taskId === task.id && (e.kind === 'dismissed' || e.kind === 'rescheduled') && e.at >= now - 28 * DAY).length,
      legacy: !task.active,
    });
  }
  return out.sort((a, b) => b.n28 - a.n28 || b.nAll - a.nAll || (a.task.id < b.task.id ? -1 : 1));
}

export interface WeekRow { from: number; byUid: Record<string, number>; total: number }

/** Chores done per person in each of the last `weeks` weeks (Monday to Sunday), oldest first. */
export function weekly(log: LogEvent[], members: Member[], now: number, weeks = 8, tz = JST): WeekRow[] {
  const today = dayStart(now, tz);
  const dow = (local(today, tz).getUTCDay() + 6) % 7;      // 0 = Monday
  const monday = today - dow * DAY;
  return Array.from({ length: weeks }, (_, k) => {
    const from = monday - (weeks - 1 - k) * 7 * DAY;
    const byUid: Record<string, number> = Object.fromEntries(members.map((m) => [m.uid, 0]));
    for (const e of log) {
      if (e.kind !== 'done' || e.at < from || e.at >= from + 7 * DAY) continue;
      byUid[e.uid] = (byUid[e.uid] ?? 0) + 1;
    }
    return { from, byUid, total: Object.values(byUid).reduce((a, b) => a + b, 0) };
  });
}

export interface Summary { done28: number; byUid28: Record<string, number>; minutesByUid28: Record<string, number>; plannedShare: number | null; skipped28: number; activeDays28: number }

/** The household over the last 28 days: how much, by whom, and how much of it was the planned chore at its planned time. */
export function summary(log: LogEvent[], members: Member[], now: number, tz = JST): Summary {
  const recent = log.filter((e) => e.at >= now - 28 * DAY && e.at <= now);
  const done = recent.filter((e) => e.kind === 'done');
  const byUid28: Record<string, number> = Object.fromEntries(members.map((m) => [m.uid, 0]));
  const minutesByUid28: Record<string, number> = Object.fromEntries(members.map((m) => [m.uid, 0]));
  for (const e of done) {
    const parts = e.split?.length ? e.split : [{ uid: e.uid, minutes: e.minutes }];
    for (const p of parts) { byUid28[p.uid] = (byUid28[p.uid] ?? 0) + 1; minutesByUid28[p.uid] = (minutesByUid28[p.uid] ?? 0) + p.minutes; }
  }
  return {
    done28: done.length, byUid28, minutesByUid28,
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
      byUid[e.uid] = (byUid[e.uid] ?? 0) + 1;
    }
    return { from, byUid, total: Object.values(byUid).reduce((a, b) => a + b, 0) };
  });
}

/**
 * The adaptive schedule. His words, 2026-12-20 (nmxvvsfzn2d8): "we barely ever even follow the schedule! That means the schedule
 * selection is horribly inefficient", and on n-sug-chores-1221: "is supposed to decide automatically in a smart adaptative way that
 * makes sense! Not a lot of preschedules tasks that are never fulfilled as intended".
 *
 * So the chores that are not daily routines are no longer planned from the catalog's fixed frequencies. What is due is read from the
 * log: how often each chore is really done, on which weekdays and at what hour, and how many such chores the two of them really get
 * through in a day. Only that many are put on a day, the most overdue first, one occurrence per chore at a time, so a chore that is
 * not done is simply due again instead of piling up as overdue copies. Pure functions: the app, the service and the tests agree.
 */
import type { LogEvent, TaskType } from './model';
import { DAY, dayKey, JST, MIN } from './time';

const LOOKBACK = 90 * DAY;
/** The log has to cover this many days before the schedule follows it; before that the catalog's frequencies are used. */
export const ADAPT_AFTER_DAYS = 14;

/** Minutes after local midnight. */
function clock(ms: number, tz = JST): number {
  return Math.floor(((ms + tz * MIN) % DAY) / MIN);
}

function inRange(min: number, from: string, to: string): boolean {
  const [fh, fm] = from.split(':').map(Number);
  const [th, tm] = to.split(':').map(Number);
  const a = (fh ?? 0) * 60 + (fm ?? 0), b = (th ?? 0) * 60 + (tm ?? 0);
  return a <= b ? min >= a && min < b : min >= a || min < b;
}

/** Does this log event count as a doing of `task`? Its own id, or the chore it was split from, in the part of the day it covers. */
export function countsFor(e: LogEvent, task: TaskType, tz = JST): boolean {
  if (e.taskId === task.id) return true;
  const l = task.legacyOf;
  if (!l || e.taskId !== l.taskId) return false;
  return !l.from || !l.to || inRange(clock(e.start ?? e.at, tz), l.from, l.to);
}

/** When `task` was done, oldest first, including doings logged under the chore it was split from. */
export function doings(task: TaskType, log: LogEvent[], tz = JST): number[] {
  return log.filter((e) => e.kind === 'done' && countsFor(e, task, tz)).map((e) => e.at).sort((a, b) => a - b);
}

/** A chore that is planned by the adaptive schedule: repeats every few days, not a daily routine, not a follow-up of another chore. */
export function isFlex(task: TaskType): boolean {
  return task.active && !task.freq.adhoc && !task.once && !task.after && !task.morningAfter && task.freq.times > 0 && task.freq.perDays / task.freq.times > 1;
}

function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? (s[m] as number) : ((s[m - 1] as number) + (s[m] as number)) / 2;
}

/** The first day anything was logged: how long the household has been keeping a log. */
export function logSince(log: LogEvent[]): number {
  return log.reduce((m, e) => Math.min(m, e.at), Infinity);
}

export interface Cadence { days: number; source: 'log' | 'sparse' | 'catalog'; n: number }

/**
 * How many days really pass between two doings. Three doings or more: the median gap. Fewer: the time the log covers divided by the
 * doings, which is what a chore done once in a month really costs. Kept between half and four times the catalog's number, so one odd
 * week does not make a chore daily or vanish it for months.
 */
export function cadence(task: TaskType, log: LogEvent[], now: number, tz = JST): Cadence {
  const set = task.freq.perDays / Math.max(1, task.freq.times);
  const ds = doings(task, log, tz).filter((t) => t >= now - LOOKBACK && t <= now);
  const lo = set * 0.5, hi = set * 4;
  const clampD = (x: number) => Math.min(hi, Math.max(lo, x));
  if (ds.length >= 3) {
    const gaps = ds.slice(1).map((t, i) => (t - (ds[i] as number)) / DAY).filter((g) => g > 0.25);
    if (gaps.length >= 2) return { days: clampD(median(gaps)), source: 'log', n: ds.length };
  }
  const since = Math.max(now - LOOKBACK, logSince(log));
  const span = Number.isFinite(since) ? (now - since) / DAY : 0;
  if (span < 14) return { days: set, source: 'catalog', n: ds.length };
  return { days: clampD(Math.max(set, span / Math.max(1, ds.length))), source: 'sparse', n: ds.length };
}

export interface Habit { minute?: number; weekdays?: number[]; n: number }

/**
 * When a chore is really done: the median clock time and the weekdays it is done on. Taken from that chore when it has four doings,
 * otherwise from every repeating chore of the household, which says when the two of them have time for housework at all.
 */
export function habit(task: TaskType, tasks: TaskType[], log: LogEvent[], now: number, tz = JST): Habit {
  const own = log.filter((e) => e.kind === 'done' && e.at >= now - LOOKBACK && countsFor(e, task, tz));
  const flex = tasks.filter(isFlex);
  const pool = own.length >= 4 ? own : log.filter((e) => e.kind === 'done' && e.at >= now - LOOKBACK && flex.some((t) => countsFor(e, t, tz)));
  if (pool.length < 4) return { n: pool.length };
  const minute = Math.round(median(pool.map((e) => clock(e.start ?? e.at - e.minutes * MIN, tz))) / 15) * 15;
  const byDow = [0, 0, 0, 0, 0, 0, 0];
  for (const e of pool) byDow[new Date(e.at + tz * MIN).getUTCDay()]! += 1;
  const top = Math.max(...byDow);
  const weekdays = byDow.map((c, d) => (c >= Math.max(1, top * 0.5) ? d : -1)).filter((d) => d >= 0);
  return weekdays.length >= 7 ? { minute, n: pool.length } : { minute, weekdays, n: pool.length };
}

/**
 * How many repeating chores to put on one day for the whole household: what they really get through on a day they do any, rounded
 * up, between one and three. The point is a list they finish, not one they look at.
 */
export function dailyBudget(tasks: TaskType[], log: LogEvent[], now: number, tz = JST): number {
  const flex = tasks.filter(isFlex);
  const recent = log.filter((e) => e.kind === 'done' && e.at >= now - 28 * DAY && e.at <= now && flex.some((t) => countsFor(e, t, tz)));
  if (!recent.length) return 1;
  const perDay = new Map<string, number>();
  for (const e of recent) perDay.set(dayKey(e.at, tz), (perDay.get(dayKey(e.at, tz)) ?? 0) + 1);
  return Math.min(3, Math.max(1, Math.round(median([...perDay.values()]))));
}

/** How overdue a chore is, as a share of its own cadence: 1 is due today, 2 is a whole cadence late. Never done counts as 2. */
export function urgency(last: number, days: number, now: number): number {
  if (!last) return 2;
  return (now - last) / (days * DAY);
}

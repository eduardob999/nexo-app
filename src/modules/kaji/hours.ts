import type { LogEvent, TaskType } from './model';
import { DAY, dayStart, HOUR, JST, MIN, weekday } from './time';

/** When each person usually does chores, from what they did. Only chores with a free hour count: dinner says nothing about a habit. */

const WINDOW = 42 * DAY;
/** Fewer than this many doings say too little, and the planner's own idea of a good hour stands. */
export const ENOUGH = 12;
/** What the least usual hour costs, against the usual one. Below what a chore on the wrong day or an unfair split costs. */
export const HOURS_WEIGHT = 0.7;

/** 24 numbers from 0 to 1, the usual hour being 1, for weekdays and for weekends. */
export interface Usual { week: number[]; weekend: number[] }

function curve(hours: number[]): number[] {
  const n = Array.from({ length: 24 }, () => 0);
  for (const h of hours) for (const [d, w] of [[-2, 0.25], [-1, 0.6], [0, 1], [1, 0.6], [2, 0.25]] as const) { const k = h + d; if (k >= 0 && k < 24) n[k]! += w; }
  const top = Math.max(...n);
  return n.map((v) => v / top);
}

const hourOf = (ms: number, tz: number): number => Math.floor((ms - dayStart(ms, tz)) / HOUR);
const isWeekend = (ms: number, tz: number): boolean => [0, 6].includes(weekday(ms, tz));

export function usualHours(log: LogEvent[], tasks: TaskType[], uid: string, now: number, tz = JST): Usual | null {
  const flexible = new Set(tasks.filter((t) => t.mode === 'measured').map((t) => t.id));
  const at = log.filter((e) => e.kind === 'done' && flexible.has(e.taskId) && e.at > now - WINDOW && e.at <= now && (e.uid === uid || e.split?.some((p) => p.uid === uid)))
    .map((e) => e.start ?? e.at - e.minutes * MIN);
  if (at.length < ENOUGH) return null;
  const of = (weekend: boolean): number[] => {
    const own = at.filter((ms) => isWeekend(ms, tz) === weekend);
    return curve((own.length >= ENOUGH ? own : at).map((ms) => hourOf(ms, tz)));
  };
  return { week: of(false), weekend: of(true) };
}

/** What starting then costs this person, 0 at their usual hour. */
export function hoursTerm(u: Usual, start: number, tz = JST): number {
  return HOURS_WEIGHT * (1 - (isWeekend(start, tz) ? u.weekend : u.week)[hourOf(start, tz)]!);
}

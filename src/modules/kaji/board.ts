/**
 * The shared day board (his request, 2026-12-14): what there is to do each day, each with a suggested person that follows what the two
 * of them actually do. Anyone may take any of it; doing the one suggested to you counts extra (burden.ts).
 */
import { balance } from './burden';
import { estimateFor } from './adapt';
import { DEFAULT_SETTINGS, type LogEvent, type Member, type PlannedItem, type TaskType } from './model';
import { dayKey, dayStart, DAY, weekday } from './time';
import { isDone } from './view';

export interface Suggestion { uid: string; why: 'usually' | 'usuallyDay' | 'fairShare' }

const HABIT_DAYS = 60;
const HABIT_MIN = 3;
const HABIT_SHARE = 0.65;

function leader(events: LogEvent[], allowed: Member[]): string | null {
  if (events.length < HABIT_MIN) return null;
  const top = allowed.map((m) => ({ uid: m.uid, n: events.filter((e) => e.uid === m.uid).length })).sort((a, b) => b.n - a.n)[0];
  return top && top.n / events.length >= HABIT_SHARE ? top.uid : null;
}

/** Who to suggest for this chore on this day: the habit on that weekday, then the habit in general, then the plan's fair split. */
export function suggestFor(taskId: string, at: number, log: LogEvent[], tasks: TaskType[], members: Member[], plan: PlannedItem[]): Suggestion | null {
  const task = tasks.find((x) => x.id === taskId);
  if (!task) return null;
  const allowed = members.filter((m) => !task.who?.length || task.who.includes(m.uid));
  const today = dayStart(at);
  // days before this one only, so what was logged today does not change today's suggestion
  const past = log.filter((e) => e.taskId === taskId && e.kind === 'done' && e.at < today && e.at >= today - HABIT_DAYS * DAY);
  const sameDay = leader(past.filter((e) => weekday(e.at) === weekday(at)), allowed);
  if (sameDay) return { uid: sameDay, why: 'usuallyDay' };
  const overall = leader(past, allowed);
  if (overall) return { uid: overall, why: 'usually' };
  // a chore somebody moved by hand is pinned: taking it does not make it "suggested to you"
  const item = plan.find((i) => i.taskId === taskId && !i.pinned && dayKey(i.start) === dayKey(at));
  if (item) return { uid: item.uid, why: 'fairShare' };
  if (!task.once) return null;
  const est = Object.fromEntries(tasks.map((x) => [x.id, estimateFor(x, log, {}, members)]));
  const b = balance(log.filter((e) => e.at < today), tasks, est, members, today, DEFAULT_SETTINGS);
  const behind = [...allowed].sort((x, y) => (b.diff[x.uid] ?? 0) - (b.diff[y.uid] ?? 0))[0];
  return behind ? { uid: behind.uid, why: 'fairShare' } : null;
}

export interface BoardRow { key: string; task: TaskType; item: PlannedItem | null; suggestion: Suggestion | null }

/** Seven days from today. A one-off that was not done on its day stays on today. */
export function dayBoard(plan: PlannedItem[], tasks: TaskType[], log: LogEvent[], members: Member[], now: number): { day: string; at: number; rows: BoardRow[] }[] {
  const byId = new Map(tasks.map((x) => [x.id, x]));
  const d0 = dayStart(now);
  return Array.from({ length: 7 }, (_, n) => {
    const at = d0 + n * DAY + DAY / 2;
    const day = dayKey(at);
    const planned: BoardRow[] = plan.filter((i) => dayKey(i.start) === day && !isDone(i, log, now)).sort((a, b) => a.start - b.start)
      .flatMap((item) => { const task = byId.get(item.taskId); return task ? [{ key: item.id, task, item, suggestion: suggestFor(task.id, at, log, tasks, members, plan) }] : []; });
    const once: BoardRow[] = tasks.filter((x) => x.active && x.once && (x.once === day || (n === 0 && x.once < day)) && !log.some((e) => e.taskId === x.id && e.kind === 'done'))
      .map((task) => ({ key: task.id, task, item: null, suggestion: suggestFor(task.id, at, log, tasks, members, plan) }));
    return { day, at, rows: [...once, ...planned] };
  });
}

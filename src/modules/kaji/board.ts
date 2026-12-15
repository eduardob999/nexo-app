/**
 * The shared day board (his request, 2026-12-14): what there is to do each day, each with a suggested person that follows what the two
 * of them actually do. Anyone may take any of it; doing the one suggested to you counts extra (burden.ts).
 */
import { balance } from './burden';
import { estimateFor } from './adapt';
import { DEFAULT_SETTINGS, type LogEvent, type Member, type PlannedItem, type TaskType } from './model';
import { dayKey, dayStart, DAY } from './time';
import { isDone } from './view';

export interface Suggestion { uid: string; why: 'onlyOne' | 'yourTurn' | 'fairShare' }

const ROTATE_DAYS = 60;

/**
 * Who to suggest for this chore on this day. It used to be whoever usually did it, which handed a chore to the person who did it most;
 * his words, 2026-12-15 (nmxnw94wgzmm): "we want to keep variability in order to even out work". Now: the only person allowed, then the
 * plan's pick (which rotates, planner.ts), then whoever has done it fewer times lately, then whoever did it longest ago, then whoever is
 * behind on the fair split.
 */
export function suggestFor(taskId: string, at: number, log: LogEvent[], tasks: TaskType[], members: Member[], plan: PlannedItem[]): Suggestion | null {
  const task = tasks.find((x) => x.id === taskId);
  if (!task) return null;
  const allowed = members.filter((m) => !task.who?.length || task.who.includes(m.uid));
  if (allowed.length === 1) return { uid: allowed[0]!.uid, why: 'onlyOne' };
  if (allowed.length === 0) return null;
  const today = dayStart(at);
  // a chore somebody moved by hand is pinned: taking it does not make it "suggested to you"
  const item = plan.find((i) => i.taskId === taskId && !i.pinned && dayKey(i.start) === dayKey(at));
  if (item && allowed.some((m) => m.uid === item.uid)) return { uid: item.uid, why: 'fairShare' };
  // days before this one only, so what was logged today does not change today's suggestion
  const past = log.filter((e) => e.taskId === taskId && e.kind === 'done' && e.at < today && e.at >= today - ROTATE_DAYS * DAY);
  const did = (uid: string) => past.filter((e) => e.uid === uid || e.split?.some((p) => p.uid === uid));
  const est = Object.fromEntries(tasks.map((x) => [x.id, estimateFor(x, log, {}, members)]));
  const b = balance(log.filter((e) => e.at < today), tasks, est, members, today, DEFAULT_SETTINGS);
  const ranked = [...allowed].sort((x, y) => did(x.uid).length - did(y.uid).length
    || Math.max(0, ...did(x.uid).map((e) => e.at)) - Math.max(0, ...did(y.uid).map((e) => e.at))
    || (b.diff[x.uid] ?? 0) - (b.diff[y.uid] ?? 0));
  const pick = ranked[0];
  if (!pick) return null;
  return { uid: pick.uid, why: past.length ? 'yourTurn' : 'fairShare' };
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

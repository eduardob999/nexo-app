import { balance } from './burden';
import { SEASON_WEEKS, seasonOf, WEEK, weekStart } from './cycles';
import { awayDays } from './home';
import type { KajiData } from './ui';
import { DAY, dayKey } from './time';

/**
 * Weekly and season winners, with a medal drawn by the other person and a prize (card nmxyrste1m3r, 2026-12-22).
 * The winner is read from the same weekly balance the Balance tab shows: whoever did most above their fair part, karma taken off,
 * nothing carried in from the week before. A gap under one tama is even there, so it is even here.
 */
export interface Award { id: string; kind: 'week' | 'season'; start: number; winner: string;
  medal?: string; medalBy?: string; medalAt?: number; prize?: string; prizeAt?: number; usedAt?: number | null }
/** One finished period. `winner` is null when it was even. */
export interface Period { id: string; kind: 'week' | 'season'; start: number; end: number; season: number; week?: number; winner: string | null; gap: number }
export interface AwardLists { prizes?: string[]; rules?: string[]; /** Tama per person of each closed season, by its first day, saved once (store.ts closeSeason). */ seasons?: Record<string, Record<string, number>> }

/** The log on screen holds 120 days (store.ts watchLog); one day less, so a period half outside it is never judged on half its chores. */
const LOG_DAYS = 119;
/** Whether everything since `start` is still in the log on screen. */
export const inReach = (start: number, now: number): boolean => start >= now - LOG_DAYS * DAY;
const WEEKS_SHOWN = 12;

export const REST_PRIZE = 'A day with no chores';
/** The one prize on offer (Carla's idea, he agreed on 2026-12-31 and dropped the day with no chores). */
export const MOVIE_PRIZE = 'Two hours together on an anime, film or game the winner picks';
export const DEFAULT_PRIZES = [MOVIE_PRIZE];
/** The days taken off, read from the used prizes. */
export const restDaysOf = (saved: Award[]): string[] => saved.filter((a) => a.prize === REST_PRIZE && a.usedAt).map((a) => dayKey(a.usedAt as number));
/** The day off is for routine days only (his rule, 2026-12-23): not when the freezer meal prep is planned or done that day. */
export const HEAVY_PREP = ['congelar'];
export const heavyPrepDay = (d: { plan: { taskId: string; start: number }[]; log: { taskId: string; at: number; kind: string }[]; now: number }): boolean => {
  const day = dayKey(d.now);
  return d.plan.some((p) => HEAVY_PREP.includes(p.taskId) && dayKey(p.start) === day)
    || d.log.some((e) => e.kind === 'done' && HEAVY_PREP.includes(e.taskId) && dayKey(e.at) === day);
};

export const DEFAULT_RULES = [
  'Chores count in tama, not only in minutes. A chore you mind more counts more when you do it.',
  '100% is your fair part of the week. Above it you did more, below it you did less.',
  'The week runs from Monday to Sunday and starts from zero. Half of any gap carries into the next week.',
  'A season is 13 weeks. At its end the balance starts again from zero.',
  'Whoever did most above their fair part wins the week or the season. Less than 1 tama above it is even, with no winner.',
  'The other person draws the medal. The prize is the same for every winner: two hours together on an anime, film or game the winner picks.',
  'Doing the chore suggested to you counts 20% extra.',
  'Skipping a chore because you dislike it owes half its weight, doubling if you skip it again within 14 days. Doing it once clears it.',
  'If you do a chore together, its tama are split by the minutes each of you did.',
  'Anything you did can be logged afterwards, planned or not.',
];

type Src = Pick<KajiData, 'log' | 'tasks' | 'estimates' | 'members' | 'settings' | 'now'> & Partial<Pick<KajiData, 'presence'>>;

/** Every member's gap for the week starting at `ws`, or null when nothing was done in it. */
function weekGaps(d: Src, ws: number): Record<string, number> | null {
  const b = balance(d.log, d.tasks, d.estimates, d.members, ws + WEEK - 1, d.settings, awayDays(d.presence, d.members.map((m) => m.uid), d.now));
  return b.total > 0 ? b.weekDiff : null;
}
function best(gaps: Record<string, number>): { winner: string | null; gap: number } {
  const rows = Object.entries(gaps).sort((a, b) => b[1] - a[1]);
  const top = rows[0], next = rows[1];
  if (!top || !next) return { winner: null, gap: 0 };
  // `top` is the same number the Balance tab calls "ahead"; the comparison with the second person covers karma, which can leave both low
  const even = top[1] < 1 && top[1] - next[1] < 2;
  return { winner: even ? null : top[0], gap: top[1] };
}

/** Finished weeks (newest first) and the last finished season, with chores in them. The running week is never judged. */
export function finishedPeriods(d: Src): Period[] {
  const out: Period[] = [];
  const thisWeek = weekStart(d.now);
  const oldest = d.now - LOG_DAYS * DAY;
  const cur = seasonOf(d.now);
  const last = seasonOf(cur.start - 1);
  if (last.start >= oldest) {
    const sum: Record<string, number> = {};
    let any = false;
    for (let i = 0; i < SEASON_WEEKS; i++) {
      const g = weekGaps(d, last.start + i * WEEK);
      if (!g) continue;
      any = true;
      for (const [u, v] of Object.entries(g)) sum[u] = (sum[u] ?? 0) + v;
    }
    if (any) out.push({ id: `award-s-${dayKey(last.start)}`, kind: 'season', start: last.start, end: last.end, season: last.number, ...best(sum) });
  }
  for (let i = 1; i <= WEEKS_SHOWN; i++) {
    const ws = thisWeek - i * WEEK;
    if (ws < oldest) break;
    const g = weekGaps(d, ws);
    if (!g) continue;
    const s = seasonOf(ws);
    out.push({ id: `award-w-${dayKey(ws)}`, kind: 'week', start: ws, end: ws + WEEK, season: s.number, week: s.weekOfSeason, ...best(g) });
  }
  return out;
}

/** The computed periods joined with what was saved. A saved winner stands, so a medal never changes hands when the estimates move, and old awards stay. */
export function withAwards(periods: Period[], saved: Award[]): { p: Period; a: Award | undefined }[] {
  const by = new Map(saved.map((a) => [a.id, a]));
  const rows = periods.map((p) => { const a = by.get(p.id); return { p: a ? { ...p, winner: a.winner } : p, a: a as Award | undefined }; });
  for (const a of saved) {
    if (periods.some((p) => p.id === a.id)) continue;
    const s = seasonOf(a.start);
    rows.push({ p: { id: a.id, kind: a.kind, start: a.start, end: a.start + (a.kind === 'week' ? WEEK : SEASON_WEEKS * WEEK), season: s.number, ...(a.kind === 'week' ? { week: s.weekOfSeason } : {}), winner: a.winner, gap: 0 }, a });
  }
  return rows.sort((x, y) => y.p.end - x.p.end || (x.p.kind === 'season' ? -1 : 1));
}

/** One entry per line, blanks dropped. */
export const parseLines = (raw: string): string[] => raw.split('\n').map((x) => x.trim().slice(0, 300)).filter(Boolean).slice(0, 40);

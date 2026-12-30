import { dayKey } from './time';
import { CUSTOM_ID, customTask } from './quicklog';
import { karmaFor } from './karma';
import { carryPosition, CARRY, seasonOf, WEEK, weekStartsThrough } from './cycles';
import type { Estimate, LogEvent, Member, Settings, TaskType } from './model';


/** Weight of one doing of a chore, in tama. A fixed chore counts at its planned length; a measured one at what has been learned. */
export function weightOf(task: TaskType, est?: Estimate, minutes?: number): number {
  if (task.weightOverride !== undefined) return task.weightOverride;
  const m = minutes ?? (task.mode === 'fixed' ? task.priorMinutes : est && est.n > 0 ? est.meanMin : task.priorMinutes);
  return (m / 10) * (est?.difficulty ?? 1);
}

/** What it costs the person who does it: weight scaled by how much they mind it (dislike 1 to 5). */
export function burdenOf(weight: number, dislike: number, s: Pick<Settings, 'burdenA' | 'burdenB'>): number {
  return weight * (s.burdenA + s.burdenB * clamp(dislike, 1, 5));
}

export function clamp(x: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, x));
}

/** `karma`: tama owed for chores skipped only because they were disliked (karma.ts). Not part of `burden`, which is work done. */
export interface Share { uid: string; weight: number; burden: number; minutes: number; credit: number; karma: number }
export interface Balance {
  perUid: Record<string, Share>;
  total: number;
  /** Target share by uid, summing to 1. */
  target: Record<string, number>;
  /** Burden done minus burden owed (karma counted as owed), in tama. Positive: ahead of the target. */
  diff: Record<string, number>;
  /** 1 means exactly on target, 0 means one person carries everything. */
  evenness: number;
  /** Carry-over into this week: half of the previous week's position, per person. */
  carry: Record<string, number>;
  /** This week's gap alone, carry not included. `diff` is this plus the carry. */
  weekDiff: Record<string, number>;
  cycle: CycleInfo;
}

/** One person's part of one doing: their minutes, and who the tama goes to (shared between everybody on a day off). */
export function tamaParts(ev: LogEvent, task: TaskType, est: Estimate | undefined, members: Pick<Member, 'uid'>[], s: Settings,
  rest: ReadonlySet<string>): { uid: string; minutes: number; weight: number; own: number; got: Record<string, number> }[] {
  const parts = ev.split && ev.split.length ? ev.split : [{ uid: ev.uid, minutes: ev.minutes }];
  const sum = parts.reduce((a, p) => a + p.minutes, 0) || 1;
  const fullWeight = weightOf(task, est, task.mode === 'fixed' ? undefined : ev.minutes);
  return parts.filter((p) => members.some((m) => m.uid === p.uid)).map((p) => {
    const weight = fullWeight * (p.minutes / sum);
    const own = dislikeOf(ev, p.uid, est);
    // the bonus for doing what was suggested to you (the day board) goes to whoever logged it
    const tama = burdenOf(weight, own, s) * (ev.bonus && p.uid === ev.uid ? 1 + (s.pickBonus ?? 0.2) : 1);
    const got = rest.has(dayKey(ev.at)) ? Object.fromEntries(members.map((m) => [m.uid, tama / members.length])) : { [p.uid]: tama };
    return { uid: p.uid, minutes: p.minutes, weight, own, got };
  });
}

function dislikeOf(ev: LogEvent, uid: string, est: Estimate | undefined): number {
  if (ev.uid === uid && ev.dislike) return ev.dislike;
  return est?.dislike[uid] ?? 3;
}

/**
 * Weekly balance (Monday to Sunday, JST) nested in 13-week seasons (cycles.ts). The score and the target start from zero each week;
 * half of the gap carries into the next, so `diff` is this week's gap plus that carry. At a season's start the carry is zero.
 * `awayDays` shrinks a person's target for days they could not do anything, so time away is not a debt: per week (home.ts), or for this week only. Credit is the burden saved for
 * the other person by doing a chore they mind more.
 */
export function balance(log: LogEvent[], tasks: TaskType[], estimates: Record<string, Estimate>, members: Member[], now: number,
  s: Settings, awayDays: Record<string, number> | ((weekStart: number) => Record<string, number>) = {}): Balance {
  const season = seasonOf(now);
  const starts = weekStartsThrough(now);
  const inSeason = log.filter((e) => e.at >= season.start && e.at <= now);
  const seasonRaw: Record<string, number> = Object.fromEntries(members.map((m) => [m.uid, 0]));
  const pos: Record<string, number> = Object.fromEntries(members.map((m) => [m.uid, 0]));
  let cur: WeekBalance | undefined;
  for (const ws of starts) {
    const last = ws === season.weekStart;
    const wb = weekBalance(inSeason, tasks, estimates, members, now, s, ws, ws + WEEK, typeof awayDays === 'function' ? awayDays(ws) : last ? awayDays : {});
    for (const m of members) seasonRaw[m.uid] = (seasonRaw[m.uid] ?? 0) + (wb.perUid[m.uid]?.burden ?? 0);
    if (last) { cur = wb; break; }
    for (const m of members) pos[m.uid] = carryPosition(pos[m.uid] ?? 0, wb.diff[m.uid] ?? 0);
  }
  const wb = cur as WeekBalance;
  const carry = Object.fromEntries(members.map((m) => [m.uid, CARRY * (pos[m.uid] ?? 0)]));
  const diff = Object.fromEntries(members.map((m) => [m.uid, (wb.diff[m.uid] ?? 0) + (carry[m.uid] ?? 0)]));
  return { ...wb, diff, carry, weekDiff: wb.diff, cycle: { seasonNumber: season.number, weekOfSeason: season.weekOfSeason, weekStart: season.weekStart, seasonStart: season.start, seasonEnd: season.end, seasonRaw } };
}

/** Raw burden per person over a whole season, for the end-of-season total. Balance is not carried: it starts at zero after it. */
export function seasonTotals(log: LogEvent[], tasks: TaskType[], estimates: Record<string, Estimate>, members: Member[], inSeason: number,
  s: Settings): Record<string, number> {
  const season = seasonOf(inSeason);
  const out: Record<string, number> = Object.fromEntries(members.map((m) => [m.uid, 0]));
  const slice = log.filter((e) => e.at >= season.start && e.at < season.end);
  for (let ws = season.start; ws < season.end; ws += WEEK) {
    const wb = weekBalance(slice, tasks, estimates, members, season.end, s, ws, ws + WEEK, {});
    for (const m of members) out[m.uid] = (out[m.uid] ?? 0) + (wb.perUid[m.uid]?.burden ?? 0);
  }
  return out;
}

export interface CycleInfo {
  seasonNumber: number;
  weekOfSeason: number;
  weekStart: number;
  seasonStart: number;
  seasonEnd: number;
  /** Raw burden done by each person across the season so far, carry not included. */
  seasonRaw: Record<string, number>;
}

type WeekBalance = Omit<Balance, 'carry' | 'weekDiff' | 'cycle'>;

/** One week's balance: score and target from zero at `from`, nothing before it counted. `to` is exclusive and capped at `now`. */
function weekBalance(log: LogEvent[], tasks: TaskType[], estimates: Record<string, Estimate>, members: Member[], now: number,
  s: Settings, from: number, to: number, awayDays: Record<string, number>): WeekBalance {
  const end = Math.min(to - 1, now);
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const rest = new Set(s.restDays ?? []);
  // a chore left undone on a day off owes nothing
  const owing = rest.size ? log.filter((e) => e.kind === 'done' || !rest.has(dayKey(e.at))) : log;
  const perUid: Record<string, Share> = Object.fromEntries(members.map((m) => [m.uid, { uid: m.uid, weight: 0, burden: 0, minutes: 0, credit: 0, karma: karmaFor(owing, tasks, (t) => weightOf(t, estimates[t.id]), m.uid, end, s, from).total }]));
  for (const ev of log) {
    if (ev.kind !== 'done' || ev.at < from || ev.at > end) continue;
    const task = byId.get(ev.taskId) ?? (ev.taskId === CUSTOM_ID ? customTask(ev.custom ?? '') : undefined);
    if (!task) continue;
    const est = estimates[ev.taskId];
    for (const p of tamaParts(ev, task, est, members, s, rest)) {
      const row = perUid[p.uid];
      if (!row) continue;
      row.weight += p.weight;
      row.minutes += p.minutes;
      for (const [uid, got] of Object.entries(p.got)) { const r = perUid[uid]; if (r) r.burden += got; }
      for (const other of members) {
        if (other.uid === p.uid) continue;
        const theirs = est?.dislike[other.uid] ?? 3;
        if (theirs > p.own) row.credit += p.weight * (theirs - p.own) * s.burdenB;
      }
    }
  }
  const total = Object.values(perUid).reduce((a, r) => a + r.burden, 0);
  const raw = Object.fromEntries(members.map((m) => [m.uid, (s.targets?.[m.uid] ?? m.share ?? 1) * clamp(1 - (awayDays[m.uid] ?? 0) / 7, 0.05, 1)]));
  const rawSum = Object.values(raw).reduce((a, b) => a + b, 0) || 1;
  const target = Object.fromEntries(members.map((m) => [m.uid, (raw[m.uid] ?? 0) / rawSum]));
  const diff = Object.fromEntries(members.map((m) => [m.uid, (perUid[m.uid]?.burden ?? 0) - (perUid[m.uid]?.karma ?? 0) - total * (target[m.uid] ?? 0)]));
  const off = members.reduce((a, m) => a + Math.abs((total ? (perUid[m.uid]?.burden ?? 0) / total : (target[m.uid] ?? 0)) - (target[m.uid] ?? 0)), 0);
  return { perUid, total, target, diff, evenness: clamp(1 - off / 2, 0, 1) };
}

/**
 * The running chore timer, shared between a person's devices and visible to the other person. Pure: no Firebase, no React.
 *
 * One document per person: `households/{hid}/settings/timer-{uid}` (the subcollection the rules already open to both). It holds the
 * person's recent runs by id, and every change writes only the fields of its own run (a merge). So a write that waited offline can end
 * or pause the run it belongs to and nothing else: it never overwrites a newer timer, and `ended` is never taken away again.
 *
 * Nothing here may put a `start` field at the top of the document: `settings` documents with one are read as awards (store.watchAwards).
 *
 * Exactly one log entry per run: the entry's id comes from the run (`logIdOf`) and is written in the same batch as `ended`. The rules
 * let an existing entry change only its ratings and minutes, so a second finish from another device is refused whole.
 */
import type { LogEvent } from './model';
import { pauseTimer, resumeTimer, type Running } from './timer';

export const TIMER_KIND = 'kaji-timer';
export const timerDocId = (uid: string) => `timer-${uid}`;

/** Times are epoch ms, corrected for the device's clock error when it is known (`skewFrom`). */
export interface Run {
  /** '' while the chore is not chosen yet (the + button). */
  taskId: string;
  itemId?: string | null;
  createdAt: number;
  /** Moves forward by the length of each break, so elapsed = (pausedAt ?? now) - startedAt. */
  startedAt: number;
  pausedAt?: number | null;
  ended?: 'done' | 'cancelled';
  endedAt?: number;
  changedAt: number;
  /** The device that changed it last, e.g. `phone-k3x9`. */
  device: string;
}
export interface TimerDoc { id: string; kind: typeof TIMER_KIND; uid: string; v: 1; runs: Record<string, Partial<Run>> }
/** A merge: `undefined` for a run means "remove it" (old finished runs only). */
export type RunPatch = Record<string, Partial<Run> | undefined>;

/** Finished runs stay this long, so a device that was offline still learns they are over. */
export const KEEP_ENDED = 7 * 86_400_000;
/** The rules accept 1 to 1440 minutes when an entry is rated later. */
export const MAX_MIN = 1440;
/** Past this the other person's timer was most likely forgotten, and the line about it is left out. */
export const OTHERS_MAX = 12 * 3_600_000;

export const newRunId = (now: number, rand = Math.random) => `${now.toString(36)}${Math.floor(rand() * 36 ** 5).toString(36).padStart(5, '0')}`;
export const logIdOf = (runId: string, extraTask?: string) => `t-${runId}${extraTask ? `-${extraTask}` : ''}`;
export const capMinutes = (m: number) => Math.min(MAX_MIN, Math.max(1, Math.round(m)));

const whole = (r: Partial<Run> | undefined): r is Run => !!r && typeof r.taskId === 'string' && typeof r.startedAt === 'number' && typeof r.createdAt === 'number';

/** A run left behind by a late write to one already tidied away has no chore and no start: it is not a timer. */
export function openRuns(doc: TimerDoc | null | undefined): [string, Run][] {
  return Object.entries(doc?.runs ?? {}).filter((e): e is [string, Run] => whole(e[1]) && !e[1].ended)
    .sort((a, b) => b[1].createdAt - a[1].createdAt || (a[0] < b[0] ? 1 : -1));
}

export function toRunning(id: string, r: Run, uid: string, synced: boolean): Running {
  return { taskId: r.taskId, ...(r.itemId ? { itemId: r.itemId } : {}), start: r.startedAt, ...(typeof r.pausedAt === 'number' ? { pausedAt: r.pausedAt } : {}), run: id, uid, created: r.createdAt, synced };
}

export function applyPatch(doc: TimerDoc | null | undefined, uid: string, patch: RunPatch): TimerDoc {
  const runs = { ...(doc?.runs ?? {}) };
  for (const [id, p] of Object.entries(patch)) { if (p) runs[id] = { ...runs[id], ...p }; else delete runs[id]; }
  return { id: timerDocId(uid), kind: TIMER_KIND, uid, v: 1, runs };
}

/** The snapshot as it was before this device's finish was refused, until the listener says what really holds. */
export function unfinish(snap: Snap | null, uid: string, runId: string): Snap | null {
  return snap && { ...snap, docs: snap.docs.map((d) => {
    const run = d.uid === uid ? d.runs[runId] : undefined;
    if (!run) return d;
    const { ended: _e, endedAt: _a, ...rest } = run;
    return { ...d, runs: { ...d.runs, [runId]: rest } };
  }) };
}

/** The second half of a double tap on Start: the button under the finger has just become Finish. */
export const isStartEcho = (r: Running, now: number): boolean => r.pausedAt === undefined && Math.abs(now - (r.created ?? r.start)) < 800;

// ---- the four changes
const mark = (now: number, device: string) => ({ changedAt: now, device });

/** The whole run, for a start or for one the server has never seen. Tidies away runs that ended long ago. */
export function startPatch(r: Running, doc: TimerDoc | null | undefined, now: number, device: string): RunPatch {
  const old = Object.entries(doc?.runs ?? {}).filter(([, x]) => (x.ended || !whole(x)) && (x.endedAt ?? x.changedAt ?? 0) < now - KEEP_ENDED).map(([id]) => [id, undefined] as const);
  return { ...Object.fromEntries(old), [r.run as string]: { taskId: r.taskId, itemId: r.itemId ?? null, createdAt: r.created ?? r.start, startedAt: r.start, pausedAt: r.pausedAt ?? null, ...mark(now, device) } };
}
export const pausePatch = (r: Running, now: number, device: string): RunPatch => ({ [r.run as string]: { pausedAt: now, ...mark(now, device) } });
export const resumePatch = (r: Running, now: number, device: string): RunPatch => ({ [r.run as string]: { startedAt: resumeTimer(r, now).start, pausedAt: null, ...mark(now, device) } });
export const endPatch = (runId: string, how: 'done' | 'cancelled', now: number, device: string): RunPatch => ({ [runId]: { ended: how, endedAt: now, ...mark(now, device) } });
export function toggle(r: Running, now: number, device: string): { next: Running; patch: RunPatch } {
  return r.pausedAt === undefined ? { next: pauseTimer(r, now), patch: pausePatch(r, now, device) } : { next: resumeTimer(r, now), patch: resumePatch(r, now, device) };
}

/** Logged already: by another device, or by an older app version, which logs under its own id but keeps the start. */
export function isLogged(runId: string, r: { start: number; taskId: string }, uid: string, log: LogEvent[]): boolean {
  const id = logIdOf(runId);
  return log.some((e) => e.id === id || (e.uid === uid && e.kind === 'done' && e.start !== undefined && Math.abs(e.start - r.start) < 1500 && (r.taskId === '' || e.taskId === r.taskId)));
}

// ---- what this device shows
export interface Snap {
  docs: TimerDoc[];
  /** Answered by the server, not from the saved copy. */
  fromServer: boolean;
  /** No write of this device is still waiting, so everything in `docs` is known to the server. */
  settled: boolean;
}
export interface Settled {
  running: Running | null;
  /** A timer the server never got (started by an older app version, or its saved writes were lost): write it once. */
  upload: Running | null;
  /** Runs already in the log but still open: close them. */
  close: string[];
}

/** The offline copy when nothing has been read yet; the shared document from then on. */
export function settle(uid: string, local: Running | null, snap: Snap | null, log: LogEvent[], now: number): Settled {
  const mine = local && (!local.uid || local.uid === uid) ? local : null;
  if (!snap) return { running: mine, upload: null, close: [] };
  const doc = snap.docs.find((d) => d.uid === uid);
  const open = openRuns(doc);
  const logged = open.filter(([id, r]) => isLogged(id, { start: r.startedAt, taskId: r.taskId }, uid, log)).map(([id]) => id);
  const list = open.filter(([id]) => !logged.includes(id)).map(([id, r]) => toRunning(id, r, uid, snap.settled || (mine?.run === id && mine.synced === true)));
  let upload: Running | null = null;
  const here = mine?.run ? doc?.runs[mine.run] : undefined;
  if (mine?.run && !whole(here) && !here?.ended && !isLogged(mine.run, mine, uid, log)) {
    // Known to the server once and gone now means finished elsewhere and tidied away since.
    const gone = snap.fromServer && (mine.synced === true || (!mine.legacy && (mine.created ?? mine.start) < now - KEEP_ENDED));
    if (!gone) { list.push(mine); if (snap.fromServer) upload = mine; }
  }
  list.sort((a, b) => (b.created ?? b.start) - (a.created ?? a.start));
  return { running: list[0] ?? null, upload, close: snap.fromServer ? logged : [] };
}

export interface OtherRun { uid: string; taskId: string; minutes: number; paused: boolean }
/** What the other people of the house are timing now. Read only. */
export function othersRunning(uid: string, snap: Snap | null, log: LogEvent[], now: number): OtherRun[] {
  return (snap?.docs ?? []).filter((d) => d.uid !== uid).flatMap((d) => {
    const top = openRuns(d).find(([id, r]) => !isLogged(id, { start: r.startedAt, taskId: r.taskId }, d.uid, log));
    if (!top) return [];
    const r = top[1];
    if (now - r.startedAt > OTHERS_MAX) return [];
    return [{ uid: d.uid, taskId: r.taskId, minutes: Math.max(0, Math.floor(((r.pausedAt ?? now) - r.startedAt) / 60_000)), paused: typeof r.pausedAt === 'number' }];
  });
}

// ---- clocks
/** How far this device's clock is ahead of the server's, from one answer's Date header (whole seconds). Null when the answer was too slow to say. */
export function skewFrom(sent: number, got: number, dateHeader: string | null): number | null {
  const d = Date.parse(dateHeader ?? '');
  if (!Number.isFinite(d) || got - sent > 5_000 || got < sent) return null;
  const skew = Math.round((sent + got) / 2 - (d + 500));
  return Math.abs(skew) < 3_000 ? 0 : skew;      // a healthy clock: leave the times as they are
}

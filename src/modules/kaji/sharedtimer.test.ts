import { describe, expect, it } from 'vitest';
import type { LogEvent } from './model';
import { applyPatch, capMinutes, endPatch, isLogged, isStartEcho, KEEP_ENDED, logIdOf, newRunId, openRuns, othersRunning, settle, skewFrom, startPatch, toggle, unfinish, type RunPatch, type Snap, type TimerDoc } from './sharedtimer';
import { elapsedMin, endAt, type Running } from './timer';

const MIN = 60_000, T0 = 1_800_000_000_000;

/** A server that merges like Firestore and applies the household rules for `log`: an existing entry may change only its ratings and minutes. */
class Server {
  docs = new Map<string, TimerDoc>();
  log = new Map<string, LogEvent>();
  commit(w: Write): boolean {
    for (const e of w.events) {
      const old = this.log.get(e.id) as unknown as Record<string, unknown> | undefined;
      if (!old) continue;
      const now = e as unknown as Record<string, unknown>;
      const changed = [...new Set([...Object.keys(old), ...Object.keys(now)])].filter((k) => old[k] !== now[k]);
      if (changed.some((k) => !['effort', 'dislike', 'enjoyment', 'note', 'ratedAt', 'minutes'].includes(k))) return false;     // the batch is refused whole
    }
    w.events.forEach((e) => this.log.set(e.id, e));
    this.docs.set(w.uid, applyPatch(this.docs.get(w.uid), w.uid, w.patch));
    return true;
  }
}
interface Write { uid: string; patch: RunPatch; events: LogEvent[] }

/** One device: its saved copy, its waiting writes, and what the screen would show. Same steps as useTimer. */
class Device {
  local: Running | null = null;
  queue: Write[] = [];
  base: { docs: TimerDoc[]; log: LogEvent[] } | null = null;
  online = true;
  constructor(readonly server: Server, readonly name: string, readonly uid = 'a', readonly skew = 0) {}
  view(): { snap: Snap | null; log: LogEvent[] } {
    if (!this.base) return { snap: null, log: [] };
    let docs = this.base.docs;
    const log = new Map(this.base.log.map((e) => [e.id, e]));
    for (const w of this.queue) {
      docs = [...docs.filter((d) => d.uid !== w.uid), applyPatch(docs.find((d) => d.uid === w.uid), w.uid, w.patch)];
      w.events.forEach((e) => log.set(e.id, e));
    }
    return { snap: { docs, fromServer: this.online, settled: this.queue.length === 0 }, log: [...log.values()] };
  }
  shown(now: number): Running | null {
    const v = this.view();
    const s = settle(this.uid, this.local, v.snap, v.log, now + this.skew);
    if (v.snap) this.local = s.running;
    if (s.upload) this.send(startPatch(s.upload, v.snap?.docs.find((d) => d.uid === this.uid), now + this.skew, this.name));
    s.close.forEach((id) => this.send(endPatch(id, 'done', now + this.skew, this.name)));
    return s.running;
  }
  others(now: number) { const v = this.view(); return othersRunning(this.uid, v.snap, v.log, now + this.skew); }
  send(patch: RunPatch, events: LogEvent[] = []) { this.queue.push({ uid: this.uid, patch, events }); if (this.online) this.sync(); }
  sync() {
    if (!this.online) return;
    while (this.queue.length) this.server.commit(this.queue.shift() as Write);
    this.base = structuredClone({ docs: [...this.server.docs.values()], log: [...this.server.log.values()] });
  }
  go(online: boolean) { this.online = online; this.sync(); }
  /** The app is closed and opened: only the saved copies survive. */
  reload() { this.local = this.local && (JSON.parse(JSON.stringify(this.local)) as Running); }
  start(taskId: string, at: number) {
    const now = at + this.skew;
    const r: Running = { taskId, start: now, run: newRunId(now), uid: this.uid, created: now, synced: false };
    this.local = r;
    this.send(startPatch(r, this.view().snap?.docs.find((d) => d.uid === this.uid), now, this.name));
  }
  toggle(at: number) { const r = this.shown(at); if (!r) return; const x = toggle(r, at + this.skew, this.name); this.local = x.next; this.send(x.patch); }
  cancel(at: number) { const r = this.shown(at); if (!r?.run) return; this.local = null; this.send(endPatch(r.run, 'cancelled', at + this.skew, this.name)); }
  finish(at: number, r = this.shown(at)) {
    if (!r?.run) return;
    const now = at + this.skew;
    this.local = null;
    this.send(endPatch(r.run, 'done', now, this.name), [{ id: logIdOf(r.run), taskId: r.taskId, uid: this.uid, kind: 'done', at: now, start: r.start, minutes: capMinutes(elapsedMin(r.start, endAt(r, now))), planned: true }]);
  }
}
function pair(skewB = 0) { const s = new Server(); const a = new Device(s, 'phone-1'); const b = new Device(s, 'computer-1', 'a', skewB); a.sync(); b.sync(); return { s, a, b }; }
const done = (s: Server) => [...s.log.values()].filter((e) => e.kind === 'done');

describe('one timer on two devices', () => {
  it('start, pause and resume on one show on the other', () => {
    const { a, b } = pair();
    a.start('platos', T0); b.sync();
    expect(b.shown(T0 + MIN)).toMatchObject({ taskId: 'platos', start: T0 });
    b.toggle(T0 + 10 * MIN); a.sync();
    expect(a.shown(T0 + 11 * MIN)?.pausedAt).toBe(T0 + 10 * MIN);
    a.toggle(T0 + 15 * MIN); b.sync();
    const r = b.shown(T0 + 20 * MIN) as Running;
    expect(r.pausedAt).toBeUndefined();
    expect(elapsedMin(r.start, T0 + 20 * MIN)).toBe(15);
  });
  it('both press Finish before either hears of the other: one entry, the first', () => {
    const { s, a, b } = pair();
    a.start('platos', T0); b.sync();
    const seenByB = b.shown(T0 + MIN) as Running;
    a.finish(T0 + 12 * MIN);
    b.finish(T0 + 12 * MIN + 400, seenByB);
    expect(done(s)).toHaveLength(1);
    expect(done(s)[0]?.at).toBe(T0 + 12 * MIN);
    a.sync(); b.sync();
    expect([a.shown(T0 + 13 * MIN), b.shown(T0 + 13 * MIN)]).toEqual([null, null]);
  });
  it('one finishes offline, the other online: one entry, and it does not come back', () => {
    const { s, a, b } = pair();
    a.start('platos', T0); b.sync(); b.shown(T0);
    b.go(false);
    b.finish(T0 + 10 * MIN);
    expect(b.shown(T0 + 10 * MIN)).toBeNull();
    a.finish(T0 + 30 * MIN);
    b.go(true); a.sync();
    expect(done(s)).toHaveLength(1);
    expect(a.shown(T0 + 31 * MIN)).toBeNull();
    expect(b.shown(T0 + 31 * MIN)).toBeNull();
  });
  it('a finish that waited offline does not touch the timer started since', () => {
    const { s, a, b } = pair();
    a.start('platos', T0); b.sync(); b.shown(T0);
    b.go(false); b.finish(T0 + 10 * MIN);
    a.finish(T0 + 11 * MIN); a.start('ropa', T0 + 12 * MIN);
    b.go(true); a.sync();
    expect(a.shown(T0 + 13 * MIN)?.taskId).toBe('ropa');
    expect(b.shown(T0 + 13 * MIN)?.taskId).toBe('ropa');
    expect(done(s).map((e) => e.taskId)).toEqual(['platos']);
  });
  it('an offline pause of a timer finished elsewhere does not bring it back, even once tidied away', () => {
    const { s, a, b } = pair();
    a.start('platos', T0); b.sync(); b.shown(T0);
    b.go(false); b.toggle(T0 + 5 * MIN);
    a.finish(T0 + 10 * MIN);
    a.start('ropa', T0 + KEEP_ENDED + 20 * MIN);
    expect(Object.keys(s.docs.get('a')?.runs ?? {})).toHaveLength(1);
    b.go(true); a.sync();
    expect(b.shown(T0 + KEEP_ENDED + 21 * MIN)?.taskId).toBe('ropa');
    expect(openRuns(s.docs.get('a'))).toHaveLength(1);
  });
  it('starts and finishes offline, across a reload, then settles', () => {
    const { s, a, b } = pair();
    a.go(false); a.start('platos', T0); a.shown(T0); a.reload();
    expect(a.shown(T0 + MIN)?.taskId).toBe('platos');
    a.finish(T0 + 9 * MIN);
    expect(done(s)).toHaveLength(0);
    a.go(true); b.sync();
    expect(done(s)).toHaveLength(1);
    expect(b.shown(T0 + 10 * MIN)).toBeNull();
  });
  it('discarded on one while finished offline on the other: the finish is kept, once', () => {
    const { s, a, b } = pair();
    a.start('platos', T0); b.sync(); b.shown(T0);
    b.go(false); b.finish(T0 + 10 * MIN); a.cancel(T0 + 11 * MIN); b.go(true); a.sync();
    expect(done(s)).toHaveLength(1);
    expect(a.shown(T0 + 12 * MIN)).toBeNull();
  });
  it('two started apart while offline: both are kept, the newer first', () => {
    const { a, b } = pair();
    b.go(false); a.start('platos', T0); b.start('ropa', T0 + MIN); b.go(true); a.sync();
    expect(a.shown(T0 + 2 * MIN)?.taskId).toBe('ropa');
    expect(b.shown(T0 + 2 * MIN)?.taskId).toBe('ropa');
    b.finish(T0 + 3 * MIN); a.sync();
    expect(a.shown(T0 + 4 * MIN)?.taskId).toBe('platos');
  });
  it('any order of taps and lost signal: each run logged at most once, and all devices agree at the end', () => {
    let x = 7;
    const rnd = () => { x = (x * 48271) % 2147483647; return x / 2147483647; };
    for (let round = 0; round < 400; round++) {
      const s = new Server();
      const ds = [new Device(s, 'phone-1'), new Device(s, 'computer-1', 'a', 3 * MIN), new Device(s, 'phone-2', 'a', -4 * MIN)];
      ds.forEach((d) => d.sync());
      const finished = new Set<string>();
      let at = T0;
      for (let i = 0; i < 40; i++) {
        at += Math.floor(rnd() * 5 * MIN) + 1;
        const d = ds[Math.floor(rnd() * 3)] as Device;
        const r = d.shown(at), k = rnd();
        if (k < 0.2) d.go(!d.online);
        else if (k < 0.35) d.sync();
        else if (k < 0.4) d.reload();
        else if (!r) d.start(rnd() < 0.5 ? 'platos' : 'ropa', at);
        else if (k < 0.65) d.toggle(at);
        else if (k < 0.9) { finished.add(r.run as string); d.finish(at, r); } else d.cancel(at);
      }
      ds.forEach((d) => d.go(true)); ds.forEach((d) => d.sync());
      const views = ds.map((d) => d.shown(at + MIN)?.run ?? null);
      expect(new Set(views).size).toBe(1);
      expect(new Set(done(s).map((e) => e.id))).toEqual(new Set([...finished].map((id) => logIdOf(id))));
      if (views[0]) expect(finished.has(views[0])).toBe(false);
      done(s).forEach((e) => { expect(e.minutes).toBeGreaterThanOrEqual(1); expect(e.minutes).toBeLessThanOrEqual(1440); });
    }
  });
});

describe('older app versions and saved copies', () => {
  const none: Snap = { docs: [], fromServer: true, settled: true };
  it('a timer from an older version is shown and shared once', () => {
    const old: Running = { taskId: 'platos', start: T0, run: 'r1', uid: 'a', created: T0, legacy: true };
    expect(settle('a', old, null, [], T0)).toEqual({ running: old, upload: null, close: [] });
    expect(settle('a', old, none, [], T0 + 30 * KEEP_ENDED).upload).toEqual(old);
    expect(settle('a', old, { ...none, fromServer: false }, [], T0)).toMatchObject({ running: old, upload: null });
  });
  it('a synced copy missing on the server is over, but not on the word of the saved copy', () => {
    const r: Running = { taskId: 'platos', start: T0, run: 'r1', uid: 'a', created: T0, synced: true };
    expect(settle('a', r, none, [], T0).running).toBeNull();
    expect(settle('a', r, { ...none, fromServer: false }, [], T0).running).toEqual(r);
  });
  it("never takes another person's copy on the same phone", () => {
    expect(settle('b', { taskId: 'platos', start: T0, run: 'r1', uid: 'a' }, none, [], T0)).toEqual({ running: null, upload: null, close: [] });
  });
  it('a run an older version logged under its own id is closed, not logged again', () => {
    const doc = applyPatch(null, 'a', startPatch({ taskId: 'platos', start: T0, run: 'r1' }, null, T0, 'd'));
    const log: LogEvent[] = [{ id: 'other', taskId: 'platos', uid: 'a', kind: 'done', at: T0 + 9 * MIN, start: T0, minutes: 9, planned: true }];
    expect(settle('a', null, { ...none, docs: [doc] }, log, T0 + 10 * MIN)).toEqual({ running: null, upload: null, close: ['r1'] });
    expect(isLogged('r2', { start: T0 + MIN, taskId: 'platos' }, 'a', log)).toBe(false);
    expect(isLogged('r1', { start: T0, taskId: 'platos' }, 'b', log)).toBe(false);
  });
  it('has nothing at the top that the awards or other settings readers would take for theirs', () => {
    const doc = applyPatch(null, 'a', startPatch({ taskId: 'platos', start: T0, run: 'r1' }, null, T0, 'd'));
    expect(Object.keys(doc).sort()).toEqual(['id', 'kind', 'runs', 'uid', 'v']);
  });
});

describe('a finish the server refuses', () => {
  const r: Running = { taskId: 'platos', start: T0, run: 'r1', uid: 'a', created: T0 };
  const ended = applyPatch(applyPatch(null, 'a', startPatch(r, null, T0, 'd')), 'a', endPatch('r1', 'done', T0 + MIN, 'd'));
  const snap: Snap = { docs: [ended], fromServer: true, settled: true };
  it('puts the timer back, also when the start was never stored', () => {
    expect(settle('a', r, unfinish(snap, 'a', 'r1'), [], T0 + MIN).running).toMatchObject({ run: 'r1', taskId: 'platos' });
    expect(settle('a', r, unfinish({ ...snap, docs: [] }, 'a', 'r1'), [], T0 + MIN)).toMatchObject({ running: r, upload: r });
    expect(unfinish(null, 'a', 'r1')).toBeNull();
  });
  it('leaves it ended when another device had finished it', () => {
    expect(settle('a', r, snap, [], T0 + MIN)).toMatchObject({ running: null, upload: null });
    expect(unfinish(snap, 'b', 'r1')).toEqual(snap);
  });
});

describe('a double tap on Start', () => {
  const r: Running = { taskId: 'platos', start: T0, run: 'r1', created: T0 };
  it('does not finish the chore it has just started', () => {
    expect(isStartEcho(r, T0 + 300)).toBe(true);
    expect(isStartEcho(r, T0 + 900)).toBe(false);
    expect(isStartEcho({ ...r, start: T0 + 5 * MIN }, T0 + 5 * MIN + 100)).toBe(false);
  });
});

describe("the other person's line", () => {
  const snapOf = (doc: TimerDoc): Snap => ({ docs: [doc], fromServer: true, settled: true });
  const doc = applyPatch(null, 'b', startPatch({ taskId: 'platos', start: T0, run: 'r1' }, null, T0, 'd'));
  it('gives the chore and whole minutes, never negative when this clock is behind', () => {
    expect(othersRunning('a', snapOf(doc), [], T0 + 12.9 * MIN)).toEqual([{ uid: 'b', taskId: 'platos', minutes: 12, paused: false }]);
    expect(othersRunning('a', snapOf(doc), [], T0 - 3 * MIN)[0]?.minutes).toBe(0);
    expect(othersRunning('b', snapOf(doc), [], T0 + MIN)).toEqual([]);
  });
  it('stops at the pause, and leaves out a timer that was forgotten', () => {
    const p = applyPatch(doc, 'b', { r1: { pausedAt: T0 + 5 * MIN } });
    expect(othersRunning('a', snapOf(p), [], T0 + 50 * MIN)[0]).toMatchObject({ minutes: 5, paused: true });
    expect(othersRunning('a', snapOf(doc), [], T0 + 13 * 60 * MIN)).toEqual([]);
  });
});

describe('clock error', () => {
  const date = new Date(T0).toUTCString();
  it('is read from the Date header, and a healthy clock is left alone', () => {
    expect(skewFrom(T0 + 400, T0 + 700, date)).toBe(0);
    expect(skewFrom(T0 + 180_400, T0 + 180_600, date)).toBe(180_000);
    expect(skewFrom(T0 - 239_600, T0 - 239_400, date)).toBe(-240_000);
  });
  it('is unknown without a header or after a slow answer', () => {
    expect(skewFrom(T0, T0 + 100, null)).toBeNull();
    expect(skewFrom(T0, T0 + 9_000, date)).toBeNull();
  });
  it('a device behind shows zero and logs at least one minute', () => {
    const { s, a, b } = pair(-3 * MIN);
    a.start('platos', T0); b.sync(); b.finish(T0 + 2 * MIN);
    expect(done(s)[0]?.minutes).toBe(1);
  });
});

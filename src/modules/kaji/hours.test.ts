import { describe, expect, it } from 'vitest';
import { SEED } from './catalog';
import { ENOUGH, hoursTerm, HOURS_WEIGHT, usualHours } from './hours';
import { DEFAULT_SETTINGS as S, type LogEvent, type Member } from './model';
import { findCollisions, plan } from './planner';
import { atHm, dayStart, DAY, HOUR, JST, MIN } from './time';

const NOW = Date.parse('2026-11-20T12:00:00+09:00');   // a Friday
const tasks = SEED.map(({ who: _who, ...t }) => t);
const free = tasks.filter((t) => t.mode === 'measured' && t.active);
const done = (uid: string, hhmm: string, n: number): LogEvent[] => Array.from({ length: n }, (_, i) => {
  const start = atHm(dayStart(NOW) - (i + 1) * DAY, hhmm);
  return { id: `${uid}${hhmm}${i}`, taskId: free[i % free.length]!.id, uid, kind: 'done' as const, start, at: start + 10 * MIN, minutes: 10, planned: false };
});
const members: Member[] = [{ uid: 'a', name: 'Ann', lang: 'en', role: 'owner' }, { uid: 'b', name: 'Mia', lang: 'en', role: 'member' }];
const run = (log: LogEvent[]) => plan({ now: NOW, horizonDays: 7, tasks, members, estimates: {}, log, busy: { a: [], b: [] }, existing: [], settings: S });
const hour = (ms: number) => Math.floor((ms - dayStart(ms)) / HOUR);

describe('the hours each person usually does chores', () => {
  it('says nothing on little evidence, or from chores with a set hour', () => {
    expect(usualHours(done('a', '21:30', ENOUGH - 1), tasks, 'a', NOW)).toBeNull();
    const fixed = tasks.find((t) => t.mode === 'fixed')!;
    expect(usualHours(done('a', '21:30', 20).map((e) => ({ ...e, taskId: fixed.id })), tasks, 'a', NOW)).toBeNull();
    expect(usualHours(done('b', '21:30', 20), tasks, 'a', NOW)).toBeNull();
  });
  it('costs nothing at the usual hour and most far from it', () => {
    const u = usualHours(done('a', '21:30', 20), tasks, 'a', NOW)!;
    const day = dayStart(NOW);
    expect(hoursTerm(u, atHm(day, '21:00'), JST)).toBe(0);
    expect(hoursTerm(u, atHm(day, '09:00'), JST)).toBe(HOURS_WEIGHT);
    expect(hoursTerm(u, atHm(day, '20:00'), JST)).toBeLessThan(HOURS_WEIGHT / 2);
  });
  it('leaves a chore that another one waits for, and who does what, as they were', () => {
    const linked = new Set(tasks.filter((t) => t.active).flatMap((t) => (t.after ? [t.id, t.after.taskId] : [])));
    expect(linked.size).toBeGreaterThan(1);
    const o = run([...done('a', '21:00', 20), ...done('b', '21:00', 20)]);
    for (const c of tasks.filter((t) => t.active && t.after)) expect(o.unplaced.filter((u) => u.taskId === c.id)).toEqual([]);
  }, 60_000);
  it('moves the plan to those hours, breaks no hard rule and places as much', () => {
    const late = (log: LogEvent[]) => { const o = run(log); const mine = o.items.filter((i) => free.some((t) => t.id === i.taskId)); expect(findCollisions(o.items, { a: [], b: [] }, S.bufferMin)).toEqual([]); return { n: o.items.length, share: mine.filter((i) => hour(i.start) >= 19).length / mine.length }; };
    const evening = late([...done('a', '21:00', 20), ...done('b', '21:00', 20)]), morning = late([...done('a', '09:30', 20), ...done('b', '09:30', 20)]);
    expect(evening.share).toBeGreaterThan(morning.share * 1.5);
    expect(Math.abs(evening.n - morning.n)).toBeLessThanOrEqual(3);
  }, 60_000);
});

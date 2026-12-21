import { describe, expect, it } from 'vitest';
import { SEED } from './catalog';
import { balance, seasonTotals } from './burden';
import { DEFAULT_SETTINGS as S, type LogEvent, type Member } from './model';

const jst = (iso: string) => Date.parse(`${iso}+09:00`);
const A: Member = { uid: 'a', name: 'A', lang: 'en', role: 'owner' };
const B: Member = { uid: 'b', name: 'B', lang: 'es', role: 'member' };
const done = (id: string, uid: string, at: string): LogEvent => ({ id, taskId: 'aspirar', uid, kind: 'done', at: jst(at), minutes: 20, planned: true });
const bal = (log: LogEvent[], now: string) => balance(log, SEED, {}, [A, B], jst(now), S);

describe('weekly balance with carry-over', () => {
  it('starts every week from zero: last week is not in this week\'s score', () => {
    const b = bal([done('1', 'a', '2027-02-02T10:00:00')], '2027-02-10T12:00:00');
    expect(b.total).toBe(0);
    expect(b.perUid.a?.burden).toBe(0);
  });
  it('counts Sunday 23:59 in the old week and Monday 00:00 in the new one', () => {
    const log = [done('1', 'a', '2027-02-07T23:59:00'), done('2', 'a', '2027-02-08T00:00:00')];
    const sun = bal(log, '2027-02-07T23:59:30');
    expect(sun.cycle.weekOfSeason).toBe(1);
    expect(sun.perUid.a?.burden).toBeGreaterThan(0);
    const mon = bal(log, '2027-02-08T00:00:30');
    expect(mon.cycle.weekOfSeason).toBe(2);
    expect(mon.perUid.a?.burden).toBeCloseTo(sun.perUid.a?.burden ?? 0);
  });
  it('carries half of the gap into the next week, and half of that on', () => {
    const log = [done('1', 'a', '2027-02-02T10:00:00')];
    const g = bal(log, '2027-02-03T10:00:00').weekDiff.a as number;
    expect(g).toBeGreaterThan(0);
    const w2 = bal(log, '2027-02-10T10:00:00');
    expect(w2.carry.a).toBeCloseTo(0.5 * g);
    expect(w2.diff.a).toBeCloseTo(0.5 * g);
    expect(w2.carry.b).toBeCloseTo(-0.5 * g);
    const w3 = bal(log, '2027-02-17T10:00:00');
    expect(w3.carry.a).toBeCloseTo(0.25 * g);
  });
  it('a steady weekly gap g settles at 2g (this week\'s g plus carry g)', () => {
    // one doing by a in each of the 12 weeks, none by b
    const weekly: LogEvent[] = Array.from({ length: 12 }, (_, w) => ({ ...done(`w${w}`, 'a', '2027-02-02T10:00:00'), at: jst('2027-02-02T10:00:00') + w * 7 * 86_400_000 }));
    const g = bal(weekly.slice(0, 1), '2027-02-03T10:00:00').weekDiff.a as number;
    const b = bal(weekly, '2027-04-22T10:00:00'); // week 12, 11 full weeks behind it
    expect(b.cycle.weekOfSeason).toBe(12);
    expect(b.diff.a).toBeCloseTo(2 * g, 1);
  });
  it('resets the balance, carry included, when a new season starts, and keeps the raw total', () => {
    const log = [done('1', 'a', '2027-04-27T10:00:00')]; // week 13 of season 1
    const last = bal(log, '2027-05-02T20:00:00');
    expect(last.cycle.weekOfSeason).toBe(13);
    const next = bal(log, '2027-05-03T09:00:00');
    expect(next.cycle).toMatchObject({ seasonNumber: 2, weekOfSeason: 1 });
    expect(next.carry.a).toBe(0);
    expect(next.diff.a).toBe(0);
    const raw = seasonTotals(log, SEED, {}, [A, B], jst('2027-04-27T10:00:00'), S);
    expect(raw.a).toBeCloseTo(last.perUid.a?.burden ?? 0);
    expect(raw.b).toBe(0);
  });
  it('never deletes history: the log is untouched', () => {
    const log = [done('1', 'a', '2027-02-02T10:00:00')];
    const copy = JSON.stringify(log);
    bal(log, '2027-06-01T10:00:00');
    expect(JSON.stringify(log)).toBe(copy);
  });
});

import { seasonWeekly } from './stats';
describe('seasonWeekly', () => {
  it('lists the weeks of the season so far, Monday first', () => {
    const rows = seasonWeekly([done('1', 'a', '2027-02-02T10:00:00'), done('2', 'b', '2027-02-09T10:00:00')], [A, B], jst('2027-02-10T12:00:00'));
    expect(rows.map((r) => r.total)).toEqual([1, 1]);
    expect(rows[0]?.byUid.a).toBe(1);
  });
});

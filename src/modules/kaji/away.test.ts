import { describe, expect, it } from 'vitest';
import { finishedPeriods } from './awards';
import { balance } from './burden';
import { SEED } from './catalog';
import { WEEK, weekStart } from './cycles';
import { AWAY_LOG, awayDays, openSpan, type Presences } from './home';
import { DEFAULT_SETTINGS, type LogEvent, type Member } from './model';

const A: Member = { uid: 'a', name: 'Alex', lang: 'en', role: 'owner' }, B: Member = { uid: 'b', name: 'Mia', lang: 'en', role: 'member' };
const at = (s: string) => Date.parse(`${s}+09:00`);
const D = 86_400_000;
const mon = at('2030-01-07T00:00:00');           // a Monday
const log: LogEvent[] = Array.from({ length: 7 }, (_, i) => ({ id: `e${i}`, taskId: 'platos', uid: 'a', kind: 'done', at: mon + i * D + 12 * 3_600_000, minutes: 20, planned: true }));
const trip: Presences = { [AWAY_LOG]: { until: 0, spans: { x: { uid: 'b', from: mon, to: mon + 7 * D } } } };
const bal = (p: Presences, now: number) => balance(log, SEED, {}, [A, B], now, DEFAULT_SETTINGS, awayDays(p, ['a', 'b'], now));

describe('time away is not a debt', () => {
  it('stands on a Monday, which is what these weeks start on', () => expect(weekStart(mon)).toBe(mon));
  it('counts the same on every day of the week away, and nothing much is owed the Monday after', () => {
    const during = { ...trip, b: { until: mon + 7 * D } };
    const share = [0.5, 3, 6.5].map((d) => bal(during, mon + d * D).target.b);
    for (const s of share) expect(s).toBeCloseTo(share[0]!, 5);
    expect(share[0]).toBeLessThan(0.06);
    const after = bal(trip, mon + 7 * D + 3_600_000);
    expect(after.target.b).toBeCloseTo(0.5, 5);
    expect(after.diff.b).toBeGreaterThan(-0.5);
    expect(balance(log, SEED, {}, [A, B], mon + 7 * D + 3_600_000, DEFAULT_SETTINGS).diff.b).toBeLessThan(-3);      // as it was
  });
  it('does not make the one who stayed the winner of that week', () => {
    const run = (presence: Presences) => finishedPeriods({ log, tasks: SEED, estimates: {}, members: [A, B], settings: DEFAULT_SETTINGS, presence, now: mon + 8 * D }).find((x) => x.kind === 'week')?.winner;
    expect(run({})).toBe('a');
    expect(run(trip)).toBeNull();
  });
  it('splits a stretch over the weeks it touches and never counts a day twice', () => {
    const p: Presences = { [AWAY_LOG]: { until: 0, spans: { x: { uid: 'b', from: mon + 5 * D, to: mon + 9 * D }, y: { uid: 'b', from: mon + 6 * D, to: mon + 8 * D } } }, b: { until: mon + 9 * D } };
    const f = awayDays(p, ['a', 'b'], mon + 6 * D);
    expect([f(mon - WEEK), f(mon), f(mon + WEEK)]).toEqual([{ a: 0, b: 0 }, { a: 0, b: 2 }, { a: 0, b: 2 }]);
  });
  it('reads a stretch from an older app, an outing of some hours, and a return pressed early', () => {
    const now = mon + 2 * D;
    expect(awayDays({ b: { until: now + 3 * D } }, ['b'], now)(mon).b).toBe(3);          // only "until": from now on, as before
    expect(awayDays({ b: { until: now + 4 * 3_600_000, out: true, at: now } }, ['b'], now)(mon).b).toBe(0);
    const spans = { x: { uid: 'b', from: mon, to: mon + 6 * D } };
    expect(awayDays({ [AWAY_LOG]: { until: 0, spans }, b: { until: 0, home: true, at: mon + D } }, ['b'], now)(mon).b).toBe(1);
    expect(awayDays({ [AWAY_LOG]: { until: 0, spans } }, ['b'], now)(mon).b).toBe(2);
    expect(openSpan({ [AWAY_LOG]: { until: 0, spans } }, 'b', now)?.[0]).toBe('x');
    expect(openSpan({ [AWAY_LOG]: { until: 0, spans } }, 'a', now)).toBeUndefined();
  });
});

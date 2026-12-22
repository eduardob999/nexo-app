import { describe, expect, it } from 'vitest';
import { DEFAULT_RULES, finishedPeriods, parseLines, withAwards } from './awards';
import { SEED } from './catalog';
import { DEFAULT_SETTINGS as settings, type LogEvent, type Member } from './model';

const jst = (iso: string) => Date.parse(`${iso}+09:00`);
const members: Member[] = [{ uid: 'a', name: 'A', lang: 'en', role: 'owner' }, { uid: 'b', name: 'B', lang: 'en', role: 'member' }];
const done = (uid: string, at: string): LogEvent => ({ id: uid + at, taskId: 'aspirar', uid, kind: 'done', at: jst(at), minutes: 20, planned: true });
const run = (log: LogEvent[], now: string) => finishedPeriods({ log, tasks: SEED, estimates: {}, members, settings, now: jst(now) });

describe('awards', () => {
  it('judges a week only once it is over', () => {
    const log = [done('b', '2027-02-02T10:00:00')];
    expect(run(log, '2027-02-07T23:59:00')).toEqual([]);
    expect(run(log, '2027-02-08T00:00:00')).toMatchObject([{ id: 'award-w-2027-02-01', winner: 'b', week: 1, season: 1 }]);
  });
  it('does not let the carry from the week before decide the winner', () => {
    const log = [done('a', '2027-02-02T10:00:00'), done('a', '2027-02-03T10:00:00'), done('a', '2027-02-04T10:00:00'), done('b', '2027-02-09T10:00:00')];
    expect(run(log, '2027-02-16T10:00:00').map((p) => p.winner)).toEqual(['b', 'a']);
  });
  it('has no winner when even', () => {
    expect(run([done('a', '2027-02-02T10:00:00'), done('b', '2027-02-03T10:00:00')], '2027-02-09T10:00:00')[0]?.winner).toBeNull();
  });
  it('gives the season once its 13 weeks are over, and only while the whole log is there', () => {
    const log = [done('a', '2027-02-02T10:00:00'), done('b', '2027-04-06T10:00:00'), done('b', '2027-04-13T10:00:00')];
    const season = (now: string) => run(log, now).filter((p) => p.kind === 'season');
    expect(season('2027-05-02T23:00:00')).toEqual([]);
    expect(season('2027-05-03T00:00:00')).toMatchObject([{ season: 1, winner: 'b' }]);
    expect(season('2027-07-01T00:00:00')).toEqual([]);
  });
  it('keeps a saved winner and shows awards older than the log', () => {
    const p = run([done('b', '2027-02-02T10:00:00')], '2027-02-08T00:00:00');
    const old = { id: 'award-w-2026-11-02', kind: 'week' as const, start: jst('2026-11-02T00:00:00'), winner: 'a' };
    const rows = withAwards(p, [{ id: 'award-w-2027-02-01', kind: 'week', start: jst('2027-02-01T00:00:00'), winner: 'a' }, old]);
    expect(rows.map((r) => [r.p.id, r.p.winner])).toEqual([['award-w-2027-02-01', 'a'], [old.id, 'a']]);
  });
  it('parses edited lines and seeds rules without em dashes', () => {
    expect(parseLines(' one \n\n two')).toEqual(['one', 'two']);
    expect(DEFAULT_RULES.join('')).not.toContain('—');
  });
});

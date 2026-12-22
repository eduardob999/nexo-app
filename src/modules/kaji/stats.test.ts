import { describe, expect, it } from 'vitest';
import type { LogEvent, Member, TaskType } from './model';
import { findings, lateEffects, partMetrics, personMetrics, soloMinutes } from './stats';

const NOW = Date.parse('2026-12-20T12:00:00+09:00');
const task = (id: string, x: Partial<TaskType> = {}): TaskType => ({ id, names: { en: id, es: id, ja: id }, icon: '', category: 'kitchen', freq: { times: 1, perDays: 1 }, mode: 'measured', priorMinutes: 10, active: true, ...x });
const members: Member[] = [{ uid: 'a', name: 'A', lang: 'en', role: 'owner' }, { uid: 'b', name: 'B', lang: 'en', role: 'member' }];
let n = 0;
const ev = (taskId: string, uid: string, hm: string, minutes: number, x: Partial<LogEvent> = {}): LogEvent => ({ id: `e${n++}`, taskId, uid, kind: 'done', at: Date.parse(`2026-12-10T${hm}:00+09:00`), minutes, planned: true, ...x });
const times = (k: number, f: () => LogEvent) => Array.from({ length: k }, f);

describe('time and liking', () => {
  it('leaves shared and untimed minutes out', () => {
    expect(soloMinutes(ev('x', 'a', '10:00', 20, { split: [{ uid: 'a', minutes: 10 }, { uid: 'b', minutes: 10 }] }), task('x'))).toBeNull();
    expect(soloMinutes(ev('x', 'a', '10:00', 10), task('x', { mode: 'fixed' }))).toBeNull();
    expect(soloMinutes(ev('x', 'a', '10:00', 14), task('x', { mode: 'fixed' }))).toBe(14);
  });
  it('averages per person, counting only the doings that were rated', () => {
    const m = personMetrics([task('x')], [ev('x', 'a', '10:00', 10, { enjoyment: 4 }), ev('x', 'a', '10:00', 20), ev('x', 'b', '10:00', 30, { kind: 'dismissed' })], NOW);
    expect(m.x?.a).toMatchObject({ n: 2, minutes: { n: 2, mean: 15 }, enjoyment: { n: 1, mean: 4 }, effort: { n: 0, mean: null } });
    expect(m.x?.b).toBeUndefined();
  });
  it('puts each doing in the Japanese part of the day it started in', () => {
    const p = partMetrics([task('x')], [ev('x', 'a', '22:10', 20, { start: Date.parse('2026-12-10T21:50:00+09:00') }), ev('x', 'a', '23:00', 10), ev('x', 'a', '01:00', 10)], NOW);
    expect(p.map((x) => x.n)).toEqual([1, 0, 0, 0, 1, 1]);
  });
  it('names who is faster only with three doings each', () => {
    const a = times(3, () => ev('x', 'a', '10:00', 10));
    expect(findings([task('x')], [...a, ...times(2, () => ev('x', 'b', '10:00', 20))], members, NOW)).toEqual([]);
    expect(findings([task('x')], [...a, ...times(3, () => ev('x', 'b', '10:00', 20))], members, NOW)).toEqual([{ kind: 'faster', taskId: 'x', uid: 'a', other: 'b', value: 10, otherValue: 20, n: 3, otherN: 3 }]);
  });
  it('compares late with the rest within one chore and one person', () => {
    // a long chore only done late and a short one only done by day say nothing about the hour
    const mix = [...times(5, () => ev('long', 'a', '23:00', 60)), ...times(5, () => ev('short', 'a', '10:00', 5))];
    expect(lateEffects([task('long'), task('short')], mix, NOW)).toEqual([]);
    const same = [...times(3, () => ev('x', 'a', '23:00', 12, { enjoyment: 2 })), ...times(4, () => ev('x', 'a', '10:00', 12, { enjoyment: 4 }))];
    expect(findings([task('x')], [...mix, ...same], members, NOW)).toEqual([{ kind: 'late', metric: 'enjoyment', late: 2, rest: 4, nLate: 3, nRest: 4 }]);
  });
});

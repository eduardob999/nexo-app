import { describe, expect, it } from 'vitest';
import type { LogEvent, PlannedItem, SwapRecord } from './model';
import { dateRange, freqText, groupByDay, isDone, latestSwap, memberColor, recentDone, screenNow, shortDate, swapButtonState, todayFor } from './view';
import { DAY, MIN } from './time';

const NOW = Date.parse('2026-11-20T18:00:00+09:00');
const it_ = (id: string, taskId: string, uid: string, startMin: number): PlannedItem => ({ id, taskId, uid, start: NOW + startMin * MIN, end: NOW + (startMin + 20) * MIN });
const done = (taskId: string, at: number): LogEvent => ({ id: 'l' + at, taskId, uid: 'a', kind: 'done', at, minutes: 10, planned: true });

describe('view helpers', () => {
  it("lists one person's chores for today in time order and hides finished ones", () => {
    const items = [it_('3', 'poceta', 'a', 120), it_('1', 'basura', 'a', 30), it_('2', 'platos', 'b', 60), it_('4', 'cena', 'a', 24 * 60)];
    expect(todayFor(items, 'a', [], NOW).map((i) => i.id)).toEqual(['1', '3']);
    expect(todayFor(items, 'a', [done('basura', NOW - 10 * MIN)], NOW).map((i) => i.id)).toEqual(['3']);
  });
  it('does not count an old log entry as finishing a later chore', () => {
    expect(isDone(it_('1', 'basura', 'a', 30), [done('basura', NOW - DAY)], NOW)).toBe(false);
  });
  it('groups by local day', () => {
    const g = groupByDay([it_('1', 'x', 'a', 30), it_('2', 'x', 'a', 24 * 60 + 30), it_('3', 'x', 'b', 45)]);
    expect(g.map((x) => [x.day, x.items.length])).toEqual([['2026-11-20', 2], ['2026-11-21', 1]]);
  });
  it('lists what she finished in the last two weeks, newest first, and whether it was rated', () => {
    const log = [{ ...done('a', NOW - 3 * 3600_000), id: 'e1' }, { ...done('b', NOW - MIN), id: 'e2', effort: 3 }, { ...done('c', NOW - 15 * DAY), id: 'e3' }, { ...done('d', NOW - 5 * 3600_000), id: 'e4', note: 'tired' }, { ...done('e', NOW - 2 * 3600_000), id: 'e5', uid: 'b' }];
    const got = recentDone(log, 'a', NOW);
    expect(got.map((g) => g.event.id)).toEqual(['e2', 'e1', 'e4']);
    expect(got.map((g) => g.rated)).toEqual([true, false, true]);
  });
  it('gives each member a different colour', () => {
    expect(memberColor(0)).not.toBe(memberColor(1));
  });
});

describe('swap button state', () => {
  const item = it_('i1', 'aspirar', 'a', 60);
  const sw = (over: Partial<SwapRecord>): SwapRecord => ({ id: 's', itemId: 'i1', taskId: 'aspirar', fromUid: 'a', toUid: 'b', state: 'open', at: 1, start: item.start, ...over });
  it('shows idle, waiting and declined from the stored request, not from a flag that never resets', () => {
    expect(swapButtonState(latestSwap([], 'a', item), false)).toBe('idle');
    expect(swapButtonState(latestSwap([sw({})], 'a', item), false)).toBe('open');
    expect(swapButtonState(latestSwap([sw({ state: 'declined' })], 'a', item), false)).toBe('declined');
    expect(swapButtonState(undefined, true)).toBe('sending');
  });
  it('uses the newest request, ignores other people and other chores, and finds the chore after its id changed', () => {
    const old = sw({ id: 'old', state: 'declined', at: 1 }), fresh = sw({ id: 'new', state: 'open', at: 2 });
    expect(latestSwap([old, fresh], 'a', item)?.id).toBe('new');
    expect(latestSwap([sw({ fromUid: 'b' })], 'a', item)).toBeUndefined();
    expect(latestSwap([sw({ taskId: 'cena', itemId: 'zz' })], 'a', item)).toBeUndefined();
    expect(latestSwap([sw({ itemId: 'gone' })], 'a', item)?.id).toBe('s');
  });
});

describe('withNames', () => {
  it('names the chores a planned item carries', async () => {
    const { withNames } = await import('./view');
    const sink = { id: 's', names: { en: 'Clean kitchen sink', es: 'Limpiar el fregadero', ja: 'シンク' }, icon: '', category: 'kitchen' as const, freq: { times: 1, perDays: 7 }, mode: 'measured' as const, priorMinutes: 15, active: true };
    const item = { id: 'x', taskId: 'platos', uid: 'a', start: 0, end: 1, with: [{ taskId: 's', minutes: 15 }] };
    expect(withNames(item, new Map([['s', sink]]), 'en', 'with')).toBe(' with Clean kitchen sink');
    expect(withNames({ ...item, with: [] }, new Map(), 'en', 'with')).toBe('');
  });
});

describe('words for how often and when', () => {
  it('says a frequency as a person would', () => {
    const f = (times: number, perDays: number) => freqText({ times, perDays });
    expect([f(1, 1), f(3, 1), f(1, 7), f(2, 7), f(1, 14), f(1, 10), f(2, 14), f(3, 30)]).toEqual(['Every day', '3 times a day', 'Once a week', 'Twice a week', 'Every 2 weeks', 'Every 10 days', 'Twice every 2 weeks', '3 times every 30 days']);
  });
  it('writes days as days, in Japan, also across a month', () => {
    const at = (s: string) => Date.parse(`${s}:00+09:00`);
    expect(shortDate(at('2026-11-18T00:30'))).toBe('18 Nov');
    expect(dateRange(at('2026-11-16T00:00'), at('2026-11-22T23:59'))).toBe('16 to 22 Nov');
    expect(dateRange(at('2026-11-30T00:00'), at('2026-12-06T23:59'))).toBe('30 Nov to 6 Dec');
  });
});

describe('the time the screens count with', () => {
  it('follows the newest entry, never the future', () => {
    expect(screenNow(1000, [], 5000)).toBe(1000);
    expect(screenNow(1000, [{ at: 400 }, { at: 3000 }, { at: 2000 }], 5000)).toBe(3000);
    expect(screenNow(1000, [{ at: 9000 }], 5000)).toBe(1000);
  });
});

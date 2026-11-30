import { describe, expect, it } from 'vitest';
import { SEED } from './catalog';
import { historyLine, learnedLine , activityDays } from './history';
import { isDone, recentDone } from './view';

const M = [{ uid: 'a', name: 'Eduardo' }, { uid: 'b', name: 'Carla' }];

describe('history lines', () => {
  it('reads an edit, an add and a settings change in English', () => {
    expect(historyLine({ by: 'b', what: 'edit platos', at: 1 }, SEED, M, 'en')).toBe('Carla edited 🍽️ Wash the dishes');
    expect(historyLine({ by: 'a', what: 'add platos', at: 1 }, SEED, M, 'en')).toBe('Eduardo added 🍽️ Wash the dishes');
    expect(historyLine({ by: 'a', what: 'settings', at: 1 }, SEED, M, 'en')).toBe('Eduardo changed the settings');
  });
  it('never drops an entry it does not know, nor a chore that was deleted', () => {
    expect(historyLine({ by: 'a', what: 'weird thing', at: 1 }, SEED, M, 'en')).toBe('Eduardo: weird thing');
    expect(historyLine({ by: 'zz', what: 'edit gone-id', at: 1 }, SEED, M, 'en')).toBe('? edited gone-id');
  });
  it('reads a learned shift in English', () => {
    expect(learnedLine({ taskId: 'basura', kind: 'window', value: 30, n: 3 }, SEED, 'en')).toBe('🗑️ Take out the rubbish: window 30 min later, from 3 moves');
    expect(learnedLine({ taskId: 'basura', kind: 'window', value: -45, n: 3 }, SEED, 'en')).toBe('🗑️ Take out the rubbish: window 45 min earlier, from 3 moves');
    expect(learnedLine({ taskId: 'basura', kind: 'freq', value: 1.3, n: 4 }, SEED, 'en')).toBe('🗑️ Take out the rubbish: interval 1.3x longer, from 4 dismissals');
  });
});

describe('activity of both people', () => {
  const slot = Date.parse('2026-11-30T22:10:00+09:00'); // the screens' rounded-down now
  const ev = (id: string, uid: string, at: string, kind: 'done' | 'dismissed' = 'done') => ({ id, taskId: 'cena', uid, kind, at: Date.parse(at), minutes: 45, planned: false });
  const log = [ev('1', 'a', '2026-11-30T09:42:00+09:00'), ev('2', 'b', '2026-11-30T22:11:00+09:00'), ev('3', 'b', '2026-11-29T20:00:00+09:00', 'dismissed')];
  it('shows a chore logged a moment ago, grouped by day, newest first', () => {
    expect(activityDays(log, slot).map((d) => [d.day, d.events.map((e) => e.id)])).toEqual([['2026-11-30', ['2', '1']], ['2026-11-29', ['3']]]);
    expect(recentDone(log, 'b', slot).map((r) => r.event.id)).toEqual(['2']);
    expect(isDone({ id: 'x', taskId: 'cena', uid: 'b', start: Date.parse('2026-11-30T19:00:00+09:00'), end: 0 } as never, [log[1]!], slot)).toBe(true);
  });
  it('can show one person only', () => {
    expect(activityDays(log, slot, 14, 'a').flatMap((d) => d.events.map((e) => e.id))).toEqual(['1']);
  });
});

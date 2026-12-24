import { describe, expect, it } from 'vitest';
import { DEFAULT_PREFS } from './alarm';
import { addDays, bedDate, hhmm, isoLocal, learnedBed, planSleep, pullsWake, wakeDate, type SleepRec } from './sleepmodel';
import type { Card } from './types';

// His own pattern, from the nights recorded up to 2026-12-19: lies down about 23:30, gets up about 09:15.
const now = new Date(2026, 11, 20, 21, 0);      // a Sunday evening, planning the night before Monday
const night = (n: number, bed: [number, number], wake: [number, number], rating = 3): SleepRec =>
  ({ night: addDays('2026-12-20', -n), bed: isoLocal(bedDate(addDays('2026-12-20', -n), ...bed)), wake: isoLocal(wakeDate(addDays('2026-12-20', -n), ...wake)), rating });
const his = Array.from({ length: 10 }, (_, i) => night(i + 1, [23, 20 + (i % 3) * 5], [9, 10 + (i % 3) * 5]));
const card = (over: Partial<Card>): Card => ({ id: 'x', title: 'Thing', status: 'open', ...over } as Card);

describe('sleep target from his own nights (nmxvw14jrwy5)', () => {
  it('learns when he lies down, across midnight', () => {
    expect(learnedBed(his, false)).toBe(11 * 60 + 25);         // 23:25, as minutes after noon
    expect(learnedBed([night(1, [0, 30], [9, 0]), night(2, [0, 20], [9, 0]), night(3, [0, 40], [9, 0])], false)).toBe(12 * 60 + 30);
    expect(learnedBed(his.slice(0, 2), false)).toBeNull();
  });
  it('aims one small step earlier than what he really does, never hours earlier', () => {
    const p = planSleep({ recs: his, cards: [], now, prefs: DEFAULT_PREFS });
    expect(hhmm(p.wakeAt)).toBe('09:00');                     // his median 09:15 less 15 minutes
    expect(hhmm(p.bedAt)).toBe('23:10');                      // his 23:25 less 15: one step toward his 23:00 limit
    expect(p.reason).toContain('usually lie down at 23:25 and get up at 09:15');
  });
  it('an INFO card or a home task with a clock time does not wake him early', () => {
    const cards = [card({ id: 'i', title: 'Info: MEXT scholarship payment', type: 'INFO', due: '2026-12-21T09:00', place: 'Anywhere' }),
      card({ id: 'l', title: 'Change contact lenses', type: 'TASK', due: '2026-12-21T08:00', place: 'Home' })];
    expect(cards.some(pullsWake)).toBe(false);
    expect(hhmm(planSleep({ recs: his, cards, now, prefs: DEFAULT_PREFS }).wakeAt)).toBe('09:00');
  });
  it('a place to be still sets the wake-up, and pulls bedtime at most an hour earlier', () => {
    const lab = card({ id: 'lab', title: 'Lab meeting', due: '2026-12-21T08:00', place: 'Uji campus' });
    expect(pullsWake(lab)).toBe(true);
    const p = planSleep({ recs: his, cards: [lab], now, prefs: DEFAULT_PREFS });
    expect(hhmm(p.wakeAt)).toBe('06:30');
    // earlier than usual to fit the need before 06:30, but never before 22:25 (his 23:25 less an hour)
    expect(hhmm(p.bedAt) >= '22:25' && hhmm(p.bedAt) < '23:00').toBe(true);
  });
});

describe('what tomorrow really holds', () => {
  const card = (x: Partial<Card>): Card => ({ id: 'x', status: 'open', for: 'you', ...x });
  const wake = (cards: Card[]) => hhmm(planSleep({ recs: [], cards, now, prefs: DEFAULT_PREFS }).wakeAt);
  const call = { type: 'INFO', title: 'Call with friends', due: '2026-12-21T08:00:00+09:00', place: 'Online' };
  it('a call he accepted counts even on an INFO card, news does not', () => {
    expect(wake([card({ ...call, calEvent: [{ start: '2026-12-21T08:00:00+09:00' }] })])).toBe('07:15');
    expect(wake([card(call)])).toBe('07:30');
    expect(wake([card({ ...call, title: 'Info: call with friends', calEvent: [{ start: '2026-12-21T08:00:00+09:00' }] })])).toBe('07:30');
  });
  it('the day a card must be settled by is not the day of its event', () => {
    const dinner = { type: 'TASK', title: 'Dinner: pick a place', due: '2026-12-21T06:30:00+09:00', place: 'City centre' };
    expect(wake([card({ ...dinner, calEvent: { start: '2026-12-31T20:00:00+09:00' } })])).toBe('07:30');
    expect(wake([card({ ...dinner, calEvent: { start: '2026-12-21T06:30:00+09:00' } })])).toBe('05:00');
  });
});

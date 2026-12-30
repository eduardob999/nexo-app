import { describe, expect, it } from 'vitest';
import { canMoveTomorrow, tomorrowDue } from './overdue';
import type { Card } from './types';

const now = new Date(2026, 10, 5, 12, 30);
const task = (over: Partial<Card> = {}): Card => ({ id: 'x', status: 'open', for: 'you', type: 'TASK', title: 'Buy tape', due: '2026-11-03', ...over });

describe('one tap to tomorrow', () => {
  it('takes a task from an earlier day, urgent or not', () => {
    expect(canMoveTomorrow(task(), now)).toBe(true);
    expect(canMoveTomorrow(task({ prio: 'high' }), now)).toBe(true);
    expect(canMoveTomorrow(task({ type: undefined } as unknown as Partial<Card>), now)).toBe(true);
  });
  it('leaves out trips, classes, meetings and assignments', () => {
    for (const type of ['TRIP', 'CLASS', 'MEETING', 'ASSIGNMENT', 'TRIP CHECK']) expect(canMoveTomorrow(task({ type }), now)).toBe(false);
    expect(canMoveTomorrow(task({ trip: true }), now)).toBe(false);
    expect(canMoveTomorrow(task({ plan: { from: 'A', to: 'B' } }), now)).toBe(false);
    expect(canMoveTomorrow(task({ place: 'https://example.zoom.us/j/1' }), now)).toBe(false);
  });
  it('leaves out today, later, undated and done cards', () => {
    expect(canMoveTomorrow(task({ due: '2026-11-05' }), now)).toBe(false);
    expect(canMoveTomorrow(task({ due: '2026-11-09' }), now)).toBe(false);
    expect(canMoveTomorrow(task({ due: null } as unknown as Partial<Card>), now)).toBe(false);
    expect(canMoveTomorrow(task({ status: 'done' }), now)).toBe(false);
  });
  it('keeps the hour of a timed card and the bare date of an untimed one', () => {
    expect(tomorrowDue(task(), now)).toBe('2026-11-06');
    expect(tomorrowDue(task({ due: '2026-11-03T09:30:00+09:00' }), now)).toMatch(/^2026-11-06T/);
    expect(new Date(tomorrowDue(task({ due: new Date(2026, 10, 3, 9, 30).toISOString() }), now)).getTime()).toBe(new Date(2026, 10, 6, 9, 30).getTime());
    expect(tomorrowDue(task(), new Date(2026, 11, 31, 23, 0))).toBe('2027-01-01');
  });
});

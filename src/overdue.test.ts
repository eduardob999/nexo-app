import { describe, expect, it } from 'vitest';
import { canMoveTomorrow, stillMoved, tomorrowDue } from './overdue';
import type { Card } from './types';
import { bandOf, underWay } from './urgency';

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

describe('something that runs past midnight', () => {
  const party = task({ due: '2026-12-31T23:30:00+09:00', dueEnd: '01:00' } as Partial<Card>);
  it('is not overdue until it ends', () => {
    expect(bandOf(party, new Date('2027-01-01T00:05:00+09:00'))).toBe('today');
    expect(canMoveTomorrow({ ...party, prio: 'high' }, new Date('2027-01-01T00:05:00+09:00'))).toBe(false);
    expect(underWay(party, new Date('2027-01-01T01:00:00+09:00'))).toBe(false);
    expect(underWay({ ...party, dueEnd: '23:50' }, new Date('2027-01-01T00:05:00+09:00'))).toBe(false);
  });
});

describe('Undo of a move', () => {
  const a = task({ id: 'a' }), b = task({ id: 'b' });
  const moved = [{ card: a, to: '2026-11-06' }, { card: b, to: '2026-11-06' }];
  it('puts back what is still where the move put it', () => {
    expect(stillMoved(moved, [{ ...a, due: '2026-11-06' }, { ...b, due: '2026-11-06' }])).toEqual([a, b]);
  });
  it('leaves a card that another device moved again, or that is gone', () => {
    expect(stillMoved(moved, [{ ...a, due: '2026-11-09' }, { ...b, due: '2026-11-06' }])).toEqual([b]);
    expect(stillMoved(moved, [])).toEqual([]);
  });
  it('has no day to go back to for a card that had none', () => {
    const { due: _none, ...bare } = a;
    expect(stillMoved([{ card: bare as Card, to: '2026-11-06' }], [{ ...a, due: '2026-11-06' }])).toEqual([]);
  });
});

import { describe, expect, it } from 'vitest';
import { bandOf, isQA, countdownText, isEasyToMiss, isIncoming, meetingLink, minutesToStart, onTodayBoard, postpone, sortQueue, isGetReady } from './urgency';
import type { Card } from './types';

const now = new Date('2026-11-02T12:00:00+09:00');
const c = (id: string, extra: Partial<Card> = {}): Card => ({ id, status: 'open', for: 'you', ...extra });

describe('bandOf', () => {
  it('puts an assignment on top however far off', () => {
    expect(bandOf(c('a', { type: 'ASSIGNMENT', due: '2027-01-01' }), now)).toBe('assignment');
  });
  it('treats a high card undated or due by tonight as urgent', () => {
    expect(bandOf(c('a', { prio: 'high' }), now)).toBe('urgent');
    expect(bandOf(c('b', { prio: 'high', due: '2026-11-02' }), now)).toBe('urgent');
    expect(bandOf(c('c', { prio: 'high', due: '2026-10-30' }), now)).toBe('urgent');
  });
  it('lets a high card dated later fall back to its date', () => {
    expect(bandOf(c('a', { prio: 'high', due: '2026-11-05', type: 'TASK' }), now)).toBe('prep');
  });
  it('separates overdue from today', () => {
    expect(bandOf(c('a', { due: '2026-11-01' }), now)).toBe('overdue');
    expect(bandOf(c('b', { due: '2026-11-02T18:00:00+09:00' }), now)).toBe('today');
    expect(bandOf(c('c', { due: '2026-11-02T08:00:00+09:00' }), now)).toBe('today');
  });
  it('puts things to anticipate in the next seven days under preparation', () => {
    expect(bandOf(c('a', { due: '2026-11-04', type: 'TASK' }), now)).toBe('prep');
    expect(bandOf(c('b', { due: '2026-11-07', type: 'TRIP' }), now)).toBe('prep');
    expect(bandOf(c('c', { due: '2026-11-06', type: 'INFO', bring: [{ t: 'ID card' }] }), now)).toBe('prep');
    expect(bandOf(c('d', { due: '2026-11-09', type: 'TASK' }), now)).toBe('prep');
  });
  it('shows planned things two weeks ahead and plain tasks only one', () => {
    expect(bandOf(c('a', { due: '2026-11-16', type: 'TRIP' }), now)).toBe('prep');
    expect(bandOf(c('b', { due: '2026-11-17', type: 'TRIP' }), now)).toBe('other');
    expect(bandOf(c('c', { due: '2026-11-12', type: 'TASK' }), now)).toBe('other');
  });
  it('lets a card set its own lead time', () => {
    expect(bandOf(c('a', { due: '2026-11-20', type: 'INFO', lead: 20 }), now)).toBe('prep');
    expect(bandOf(c('b', { due: '2026-11-20', type: 'INFO', lead: 10 }), now)).toBe('other');
    expect(bandOf(c('c', { due: '2026-11-12', type: 'TASK', lead: 14 }), now)).toBe('prep');
  });
  it('shows a class or holiday shortly before, and a class on the day', () => {
    expect(bandOf(c('x', { due: '2026-11-04T10:30:00+09:00', type: 'INFO' }), now)).toBe('prep');
    expect(bandOf(c('a', { due: '2026-11-03T10:30:00+09:00', type: 'INFO' }), now)).toBe('prep');
    expect(bandOf(c('b', { due: '2026-11-03T00:00:00+09:00', type: 'HOLIDAY' }), now)).toBe('prep');
    expect(bandOf(c('c', { due: '2026-11-02T14:45:00+09:00', type: 'INFO' }), now)).toBe('today');
  });
  it('keeps notices two days off, passed notices, today holiday and undated cards out of Today', () => {
    expect(bandOf(c('a', { due: '2026-11-05', type: 'INFO' }), now)).toBe('other');
    expect(bandOf(c('b', { due: '2026-10-28', type: 'INFO' }), now)).toBe('other');
    expect(bandOf(c('c', { due: '2026-11-02T00:00:00+09:00', type: 'HOLIDAY' }), now)).toBe('other');
    expect(bandOf(c('d', { type: 'INFO' }), now)).toBe('other');
  });
  it('shows an undated task under Today so a missing date cannot hide it', () => {
    expect(bandOf(c('a'), now)).toBe('today');
    expect(bandOf(c('b', { type: 'TASK' }), now)).toBe('today');
  });
});

describe('sortQueue', () => {
  it('orders by band, then due, undated last', () => {
    const out = sortQueue(
      [c('undated'), c('prep', { due: '2026-11-04', type: 'TASK' }), c('today', { due: '2026-11-02T20:00:00+09:00' }),
       c('overdue', { due: '2026-11-01' }), c('urgent', { prio: 'high' }), c('hw', { type: 'ASSIGNMENT', due: '2026-12-01' })],
      now,
    ).map((x) => x.id);
    expect(out).toEqual(['hw', 'urgent', 'overdue', 'today', 'undated', 'prep']);
  });
});

describe('onTodayBoard', () => {
  it('lists all of his cards', () => {
    expect(onTodayBoard(c('a', { due: '2027-02-01' }), now)).toBe(true);
  });
  it('lists Nexo-lane cards only when urgent or due today', () => {
    expect(onTodayBoard(c('a', { for: 'nexo', prio: 'high' }), now)).toBe(true);
    expect(onTodayBoard(c('b', { for: 'nexo', due: '2026-11-02T18:00:00+09:00' }), now)).toBe(true);
    expect(onTodayBoard(c('c', { for: 'nexo', due: '2026-11-04', type: 'TASK' }), now)).toBe(false);
    expect(onTodayBoard(c('d', { for: 'nexo', due: '2026-11-01' }), now)).toBe(false);
  });
});

describe('postpone', () => {
  it('moves a future date-only due one day on', () => {
    expect(postpone('2026-11-05', now)).toBe('2026-11-06');
  });
  it('keeps the time of day', () => {
    expect(postpone('2026-11-05T15:00:00+09:00', now)).toBe('2026-11-06T15:00:00+09:00');
  });
  it('sends a past or undated card to tomorrow', () => {
    expect(postpone('2026-10-30', now)).toBe('2026-11-03');
    expect(postpone(null, now)).toBe('2026-11-03');
  });
});

describe('questions and answers', () => {
  it('pins a QUESTION or ANSWER card on Today whatever its date or lane', () => {
    const q = c('q', { for: 'nexo', type: 'QUESTION', due: '2027-03-01' });
    const a = c('a', { for: 'nexo', type: 'ANSWER', due: '2027-03-01' });
    const asked = c('s', { for: 'nexo', ask: 'Which one?' });
    for (const card of [q, a, asked]) {
      expect(bandOf(card, now)).toBe('qa');
      expect(onTodayBoard(card, now)).toBe(true);
    }
  });
  it('lists them after assignments and before urgent', () => {
    const order = sortQueue([c('u', { prio: 'high' }), c('q', { type: 'QUESTION' }), c('s', { type: 'ASSIGNMENT', due: '2026-12-01' })], now).map((x) => x.id);
    expect(order).toEqual(['s', 'q', 'u']);
  });
  it('leaves a finished one alone', () => {
    expect(bandOf(c('d', { status: 'done', type: 'ANSWER', due: '2026-11-02' }), now)).toBe('today');
  });
});

describe('incoming', () => {
  const at = (min: number) => new Date(now.getTime() + min * 60_000).toISOString();
  const cls = (min: number, extra: Partial<Card> = {}) => c('k', { title: 'Japanese class', due: at(min), ...extra });

  it('isEasyToMiss follows the flag first', () => {
    expect(isEasyToMiss(cls(5, { incoming: false }))).toBe(false);
    expect(isEasyToMiss(c('x', { title: 'Buy milk', due: at(5), incoming: true }))).toBe(true);
    expect(isEasyToMiss(c('x', { title: 'Buy milk', incoming: true }))).toBe(true);
  });
  it('isEasyToMiss needs a clock time for the heuristic', () => {
    expect(isEasyToMiss(c('x', { title: 'Zoom class', due: '2026-11-02' }))).toBe(false);
    expect(isEasyToMiss(c('x', { title: 'Zoom class', due: '2026-11-02T00:00:00' }))).toBe(false);
    expect(isEasyToMiss(c('x', { title: 'Zoom class' }))).toBe(false);
  });
  it('isEasyToMiss reads type, words and links', () => {
    expect(isEasyToMiss(c('x', { type: 'meeting', title: 'Alpha', due: at(5) }))).toBe(true);
    expect(isEasyToMiss(c('x', { title: 'ゼミ', due: at(5) }))).toBe(true);
    expect(isEasyToMiss(c('x', { title: 'Seminar', due: at(5) }))).toBe(true);
    expect(isEasyToMiss(c('x', { title: 'Bank', due: at(5), last: { by: 'nexo', text: 'Link https://us02web.zoom.us/j/123', ts: '' } }))).toBe(true);
    expect(isEasyToMiss(c('x', { title: 'Bank', due: at(5), place: 'meet.google.com/abc' }))).toBe(true);
    expect(isEasyToMiss(c('x', { title: 'Dentist', due: at(5), place: 'Hillside' }))).toBe(false);
    expect(isEasyToMiss(c('x', { title: 'Recall the form', due: at(5) }))).toBe(false);
  });
  it('an alarm card is its own band, above everything, until it is done', () => {
    const alarm = c('mail', { title: 'Mail from Mamitsuka-sensei', alarm: true, prio: 'normal', due: '2027-03-01' });
    expect(bandOf(alarm, now)).toBe('alarm');
    expect(bandOf(c('x', { alarm: true, status: 'done' }), now)).not.toBe('alarm');
    const urgent = c('u', { title: 'Urgent', prio: 'high' });
    const inc = cls(5);
    const order = sortQueue([urgent, inc, alarm], now).map((x) => x.id);
    expect(order[0]).toBe('mail');
  });
  it('minutesToStart rounds up before and down after', () => {
    expect(minutesToStart(cls(8), now)).toBe(8);
    expect(minutesToStart(cls(0), now)).toBe(0);
    expect(minutesToStart(cls(-3), now)).toBe(-3);
    expect(minutesToStart(c('x', { due: '2026-11-02' }), now)).toBeNull();
  });
  it('isIncoming covers an hour before to 15 minutes after, open cards only', () => {
    expect(isIncoming(cls(60), now)).toBe(true);
    expect(isIncoming(cls(61), now)).toBe(false);
    expect(isIncoming(cls(-14), now)).toBe(true);
    expect(isIncoming(cls(-15), now)).toBe(false);
    expect(isIncoming(cls(5, { status: 'done' }), now)).toBe(false);
    expect(isIncoming(cls(5, { incoming: false }), now)).toBe(false);
    expect(isIncoming(c('x', { title: 'Buy milk', due: at(5) }), now)).toBe(false);
  });
  it('puts an incoming card above an assignment and out of other bands', () => {
    const inc = cls(8, { prio: 'high', ask: 'Ready?' });
    const asg = c('asg', { type: 'ASSIGNMENT', due: '2026-11-03' });
    expect(bandOf(inc, now)).toBe('incoming');
    expect(sortQueue([asg, inc], now).map((x) => x.id)).toEqual(['k', 'asg']);
    expect(bandOf(cls(90), now)).toBe('today');
  });
  it('counts what happens at a time: trips, deadlines and calendar tasks, never a question', () => {
    expect(isEasyToMiss(c('x', { type: 'TRIP', title: 'a', due: at(5) }))).toBe(true);
    expect(isEasyToMiss(c('x', { type: 'ASSIGNMENT', title: 'a', due: at(5) }))).toBe(true);
    expect(isEasyToMiss(c('x', { type: 'TASK', title: 'a', due: at(5), calEvent: [{ eventId: 'e' }] }))).toBe(true);
    expect(isEasyToMiss(c('x', { type: 'TASK', title: 'a', due: at(5), calEvent: [] }))).toBe(false);
    expect(isEasyToMiss(c('x', { type: 'QUESTION', title: 'Call?', due: at(5) }))).toBe(false);
  });
  it('extracts the first https meeting link and words the countdown', () => {
    expect(meetingLink(c('x', { place: 'Room 3', last: { by: 'nexo', text: 'Join: https://us02web.zoom.us/j/99?pwd=a), ok', ts: '' } }))).toBe('https://us02web.zoom.us/j/99?pwd=a');
    expect(meetingLink(c('x', { place: 'Hillside' }))).toBeNull();
    expect([countdownText(12), countdownText(0), countdownText(-3)]).toEqual(['in 12 min', 'starting now', 'started 3 min ago']);
  });
});

describe('isQA after he replies', () => {
  const base = { id: 'q', status: 'open', for: 'nexo', type: 'QUESTION', ask: 'Which day?' } as unknown as Card;
  it('pins a question he has not answered', () => {
    expect(isQA({ ...base, last: { by: 'nexo', text: 'Which day?', ts: '2026-11-09T00:00:00Z' } } as Card)).toBe(true);
  });
  it('drops a question once his reply is the newest entry', () => {
    expect(isQA({ ...base, last: { by: 'eduardo', text: 'Friday', ts: '2026-11-09T01:00:00Z' } } as Card)).toBe(false);
  });
  it('takes an ANSWER card off his list once he has written last, and pins it again when Nexo answers', () => {
    expect(isQA({ ...base, type: 'ANSWER', last: { by: 'eduardo', text: 'what time?', ts: '2026-11-09T01:00:00Z' } } as Card)).toBe(false);
    expect(isQA({ ...base, type: 'ANSWER', last: { by: 'nexo', text: '10:00', ts: '2026-11-09T01:05:00Z' } } as Card)).toBe(true);
  });
});

describe('Preparation in two levels', () => {
  it('puts the next day first', () => {
    expect(isGetReady(c('a', { due: '2026-11-03', type: 'TASK' }), now)).toBe(true);
    expect(isGetReady(c('b', { due: '2026-11-04', type: 'TASK' }), now)).toBe(false);
  });
  it('brings an important or unprepared thing forward', () => {
    expect(isGetReady(c('h', { due: '2026-11-07', prio: 'high' }), now)).toBe(true);
    expect(isGetReady(c('l', { due: '2026-11-12', lead: 14 }), now)).toBe(true);
    expect(isGetReady(c('t', { due: '2026-11-05', type: 'TRIP', bring: [{ t: 'ID' }] }), now)).toBe(true);
    expect(isGetReady(c('u', { due: '2026-11-06', type: 'TRIP', bring: [{ t: 'ID' }] }), now)).toBe(false);
    expect(isGetReady(c('v', { due: '2026-11-05', type: 'TRIP', bring: [{ t: 'ID', got: true }] }), now)).toBe(false);
  });
});

describe('ready', () => {
  const now = new Date('2026-12-14T13:00:00+09:00');
  const c = (x: Partial<Card>): Card => ({ id: 'r', status: 'open', for: 'you', type: 'TASK', prio: 'high', due: '2026-12-14', ...x });

  it('leaves the high bands, and an assignment keeps its own', () => {
    expect(bandOf(c({ ready: { at: now.toISOString() } }), now)).toBe('progress');
    expect(bandOf(c({ alarm: true, ready: { at: now.toISOString() } }), now)).toBe('progress');
    expect(bandOf(c({ type: 'ASSIGNMENT', ready: { at: now.toISOString() } }), now)).toBe('assignment');
  });

  // nmxvituy9jtc (2026-12-20): a Ready card never leaves by itself, whatever its time or an old `until` says.
  it('stays on Today after its time, even with an old until on it', () => {
    const later = new Date('2026-12-16T09:00:00+09:00');
    const old = c({ due: '2026-12-14T14:00:00+09:00', ready: { at: now.toISOString(), until: '2026-12-14T15:00:00+09:00' } });
    expect(onTodayBoard(old, later)).toBe(true);
    expect(bandOf(old, later)).toBe('progress');
  });

  it('stays on Today when it is Nexo\'s move, until it is done', () => {
    const r = c({ for: 'nexo', last: { by: 'eduardo', text: 'ok', ts: '' }, ready: { at: now.toISOString() } });
    expect(onTodayBoard(r, now)).toBe(true);
    expect(onTodayBoard({ ...r, status: 'done' }, now)).toBe(false);
  });

  it('keeps a trip card on Today before, during and long after the trip until he closes it', () => {
    const trip = c({ type: 'TASK', trip: true, prio: 'normal', due: '2026-12-20T16:13:00+09:00', for: 'nexo', last: { by: 'eduardo', text: 'on my way', ts: '' } });
    for (const t of ['2026-12-19T20:00:00+09:00', '2026-12-20T16:30:00+09:00', '2026-12-22T09:00:00+09:00']) {
      expect(onTodayBoard(trip, new Date(t))).toBe(true);
      expect(onTodayBoard({ ...trip, ready: { at: '2026-12-20T15:00:00+09:00' } }, new Date(t))).toBe(true);
    }
    expect(onTodayBoard({ ...trip, status: 'done' }, now)).toBe(false);
  });
});

describe('ready and about to start', () => {
  it('is not an alarm once he is ready', () => {
    const now = new Date('2026-12-14T13:40:00+09:00');
    const card: Card = { id: 'x', status: 'open', for: 'you', type: 'TASK', due: '2026-12-14T14:00:00+09:00', incoming: true };
    expect(bandOf(card, now)).toBe('incoming');
    expect(bandOf({ ...card, ready: { at: now.toISOString() } }, now)).toBe('progress');
  });
});

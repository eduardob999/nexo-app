import { describe, expect, it } from 'vitest';
import { newsOf, type Asked } from './news';
import type { Card } from './types';

const now = new Date('2026-11-10T12:00:00+09:00');
const ago = (h: number) => new Date(now.getTime() - h * 3_600_000).toISOString();
const card = (id: string, h: number, more: Partial<Card> = {}): Card => ({ id, status: 'open', for: 'you', type: 'INFO', last: { by: 'nexo', text: 't', ts: ago(h) }, ...more });
const asked = (id: string, h: number, more: Partial<Asked> = {}): Asked => ({ ...card(id, h, { status: 'done' }), askedAt: ago(h + 1), ...more });
const ids = (open: Card[], answered: Asked[] = [], seen: Record<string, string> = {}, at = now) => newsOf(open, answered, seen, at).map((c) => c.id);

describe('newsOf', () => {
  it('holds a notice for two days, and one due today however old', () => {
    expect(ids([card('a', 1), card('b', 47), card('old', 49), card('day', 400, { due: '2026-11-10' })])).toEqual(['a', 'b', 'day']);
  });
  it('leaves tasks, questions, assignments, lists and alarms where they are', () => {
    const last = { by: 'nexo', text: 'https://zoom.us/j/1', ts: ago(1) };
    expect(ids([card('t', 1, { type: 'TASK' }), card('q', 1, { type: 'QUESTION' }), card('s', 1, { type: 'ASSIGNMENT' }), card('k', 1, { ask: 'Which?' }),
      card('l', 1, { bring: [{ t: 'Key' }] }), card('x', 1, { alarm: true }), card('z', 1, { due: '2026-11-10T12:30:00+09:00', last })])).toEqual([]);
  });
  it('reports a request Nexo closed, newest first, for two days', () => {
    expect(ids([card('a', 3)], [asked('old', 49), asked('r2', 20), asked('r1', 2, { for: 'nexo' })])).toEqual(['r1', 'a', 'r2']);
    expect(ids([], [asked('r', 2)], {}, new Date(now.getTime() + 47 * 3_600_000))).toEqual([]);
  });
  it('does not report what he closed or discarded himself, or what still waits on Nexo', () => {
    expect(ids([], [asked('his', 2, { doneAt: ago(1) }), asked('dis', 2, { discarded: { at: ago(1), reason: 'x' } }), asked('wait', 2, { last: { by: 'eduardo', text: 't', ts: ago(2) } })])).toEqual([]);
  });
  it('reports an answer on an open card only when Today would not show it', () => {
    const far = card('far', 2, { type: 'TASK', due: '2027-01-20' });
    const near = card('near', 2, { type: 'TASK', due: '2026-11-10' });
    const open = (c: Card, h = 3): Asked => ({ ...c, askedAt: ago(h) });
    expect(ids([far, near], [open(far), open(near)])).toEqual(['far']);
    expect(ids([far], [open(far, 60)])).toEqual([]);
  });
  it('trusts the open list over an older copy, and never lists a card twice', () => {
    const n = card('n', 1, { due: '2027-01-20' });
    expect(ids([n], [{ ...n, askedAt: ago(2) }])).toEqual(['n']);
    expect(ids([card('re', 1, { type: 'TASK', due: '2026-11-10' })], [asked('re', 1)])).toEqual([]);
    expect(ids([], [{ ...card('gone', 1), askedAt: ago(2) }])).toEqual([]);
  });
  it('drops what he has seen until Nexo writes again; a notice due today comes back on its day', () => {
    expect(ids([card('a', 5)], [asked('r', 5)], { a: ago(1), r: ago(1) })).toEqual([]);
    expect(ids([card('a', 5)], [asked('r', 5)], { a: ago(6), r: ago(6) })).toEqual(['a', 'r']);
    const day = card('day', 100, { due: '2026-11-10' });
    expect(ids([day], [], { day: ago(30) })).toEqual(['day']);
    expect(ids([day], [], { day: ago(1) })).toEqual([]);
  });
});

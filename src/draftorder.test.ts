import { describe, expect, it } from 'vitest';
import { draftName, newestFirst } from './draftorder';
import type { Draft } from './types';

const d = (id: string, extra: Partial<Draft> = {}): Draft => ({ id, status: 'drafted', ...extra });

describe('newestFirst', () => {
  it('puts the newest draft first', () => {
    const out = newestFirst([d('a', { ts: '2026-12-01T10:00:00Z' }), d('b', { ts: '2026-12-03T10:00:00Z' }), d('c', { ts: '2026-12-02T10:00:00Z' })]);
    expect(out.map((x) => x.id)).toEqual(['b', 'c', 'a']);
  });
  it('counts a revision by Nexo as new', () => {
    const out = newestFirst([d('a', { ts: '2026-12-03T10:00:00Z' }), d('b', { ts: '2026-12-01T10:00:00Z', revisedAt: '2026-12-04T10:00:00Z' })]);
    expect(out.map((x) => x.id)).toEqual(['b', 'a']);
  });
  it('keeps undated drafts last, in their given order', () => {
    const out = newestFirst([d('x'), d('a', { ts: '2026-12-01T10:00:00Z' }), d('y', { ts: 'not a date' })]);
    expect(out.map((x) => x.id)).toEqual(['a', 'x', 'y']);
  });
  it('does not change the input', () => {
    const list = [d('a', { ts: '2026-12-01T10:00:00Z' }), d('b', { ts: '2026-12-02T10:00:00Z' })];
    newestFirst(list);
    expect(list.map((x) => x.id)).toEqual(['a', 'b']);
  });
});

describe('draftName', () => {
  it('is the subject, then the topic, then who it goes to', () => {
    expect(draftName({ subject: 'Lease form', topic: 'lease' })).toBe('Lease form');
    expect(draftName({ subject: ' ', topic: 'lease' })).toBe('lease');
    expect(draftName({ to: ['tanaka@example.org'] })).toBe('Mail to tanaka@example.org');
    expect(draftName({ to: [], contact: 'the front desk' })).toBe('Mail to the front desk');
  });
  it('never shows the id', () => {
    expect(draftName(d('dq81x0'))).toBe('Mail with no subject');
  });
});

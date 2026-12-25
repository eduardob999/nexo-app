import { describe, expect, it } from 'vitest';
import { normDoc, normSet, whole } from './norm';
import { works } from './shelf';

describe('records that are not whole', () => {
  it('leaves a whole record as it was', () => {
    const d = { title: 'Bridges', profile: 'p', mode: 'plain', text: 'x', due: '2026-11-05', cardId: 'c', createdAt: 'a', updatedAt: 'b', facts: 'f' };
    expect(normDoc('d', d)).toEqual({ ...d, id: 'd' });
    const s = { title: 'L1', photos: [], items: {}, createdAt: 'a', updatedAt: 'b', confirmed: true };
    expect(normSet('s', s)).toEqual({ ...s, id: 's' });
  });
  it('leaves out what a late write brought back, and never fails the list', () => {
    const docs = [{ id: 'late', data: () => ({ review: { status: 'ready' } }) }, { id: 'half', data: () => ({ title: 'Half', due: null }) }, { id: 'none', data: () => undefined }];
    const sets = [{ id: 's', data: () => ({ title: 'L2' }) }, { id: 'gone', data: () => ({ checkRequest: {} }) }];
    const d = whole(docs, normDoc), s = whole(sets, normSet);
    expect([d.map((x) => x.id), s.map((x) => x.id)]).toEqual([['half'], ['s']]);
    expect(() => works(s, d, new Date('2026-11-05T10:00:00+09:00'))).not.toThrow();
  });
});

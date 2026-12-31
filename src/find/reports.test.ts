import { describe, expect, it } from 'vitest';
import { reportsFrom } from './saved';

const at = '2026-12-24T05:00:00.000Z';
const index = { v: 1, updatedAt: at, docs: [
  { id: 'a', title: 'A', updatedAt: '2026-12-20T00:00:00.000Z', text: 'begins' },
  { id: 'b', title: 'B', updatedAt: '2026-12-22T00:00:00.000Z', text: 'begins' },
  { id: 'c', title: 'C', updatedAt: '2026-12-22T00:00:00.000Z', deleted: true }] };

describe('reports in the search', () => {
  it('has the whole text where the phone holds it, else how it begins', () => {
    const kept = [{ id: 'a', title: 'A', text: 'the whole text', updatedAt: '2026-12-20T00:00:00.000Z' }, { id: 'b', title: 'Old B', text: 'old', updatedAt: '2026-12-21T00:00:00.000Z' }];
    expect(reportsFrom(index, kept)?.map((r) => [r.id, r.title, r.text])).toEqual([['a', 'A', 'the whole text'], ['b', 'B', 'begins'], ['c', 'C', undefined]]);
  });
  it('adds one written since, and not one that was removed', () => {
    const kept = [{ id: 'new', title: 'N', updatedAt: '2026-12-24T05:01:00.000Z' }, { id: 'gone', title: 'G', updatedAt: '2026-12-01T00:00:00.000Z' }];
    expect(reportsFrom(index, kept)?.map((r) => r.id)).toEqual(['a', 'b', 'c', 'new']);
  });
  it('is null without a list, so the documents are read', () => { expect(reportsFrom(undefined, [])).toBeNull(); });
});

import { describe, expect, it } from 'vitest';
import { changedSince, listed, readIndex, type Row } from './doclist';
import { newDoc, type FudeDoc } from './documents';
import { works } from './shelf';

const NOW = new Date('2026-12-24T15:00:00+09:00');
const doc = (id: string, o: Partial<FudeDoc> = {}): FudeDoc => ({ ...newDoc(id, 'report-en', new Date('2026-12-23T00:00:00Z')), id, title: id, ...o });
const row = (id: string, o: Partial<Row> = {}): Row => ({ id, title: id, updatedAt: '2026-12-23T00:00:00.000Z', ...o });
const at = '2026-12-24T05:00:00.000Z';

describe('the list without the documents', () => {
  it('says the same as the documents would', () => {
    const pairs: [FudeDoc, Row][] = [
      [doc('a', { text: 'one two three' }), row('a', { words: 3, text: 'one two three' })],
      [doc('b', { text: '\u66f8\u304f\u3053\u3068', due: '2026-12-26' }), row('b', { chars: 4, due: '2026-12-26' })],
      [doc('c'), row('c')],
      [doc('d', { text: 'x', flow: { v: 2, step: 8 } as NonNullable<FudeDoc['flow']> }), row('d', { words: 1, step: 8 })],
      [doc('e', { text: 'x', flow: { v: 2, step: 10, submittedAt: at } as NonNullable<FudeDoc['flow']> }), row('e', { words: 1, step: 11, submittedAt: at })],
      [doc('f', { flow: { v: 2, step: 1 } as NonNullable<FudeDoc['flow']> }), row('f', { step: 1, composer: { stage: 'prepare', done: 0, total: 0 } })],
      [doc('g', { deleted: true }), row('g', { deleted: true })],
      [doc('h', { text: 'x', mode: 'suggest' }), row('h', { words: 1, mode: 'suggest' })],
    ];
    for (const [d, r] of pairs) {
      const words = (w: ReturnType<typeof works>) => JSON.stringify(w).replaceAll('1 words', '1 word');
      expect(words(works([], [r], NOW)), d.id).toBe(words(works([], [d], NOW)));
    }
  });
  it('is refused when it is missing, of another version or broken, and keeps the good rows', () => {
    for (const x of [undefined, {}, { v: 2, updatedAt: at, docs: [] }, { v: 1, updatedAt: 'soon', docs: [] }, { v: 1, updatedAt: at }]) expect(readIndex(x)).toBeNull();
    expect(readIndex({ v: 1, updatedAt: at, docs: [row('a'), null, { id: 'b' }] })?.rows.map((r) => r.id)).toEqual(['a']);
  });
  it('puts what this phone wrote over it, and adds a document made since', () => {
    const index = { updatedAt: at, rows: [row('a'), row('b')] };
    const fresh = doc('a', { text: 'new words', updatedAt: '2026-12-24T05:01:00.000Z' });
    expect(listed(index, [fresh, doc('n')], []).map((d) => [d.id, 'profile' in d])).toEqual([['a', true], ['b', false], ['n', true]]);
    expect(Date.parse(changedSince(index))).toBeLessThan(Date.parse(at));
  });
  it('trusts a document he had open until the PC has written the list again', () => {
    const v = [{ doc: doc('a', { text: 'x' }), at: Date.parse(at) + 60_000 }];
    expect('profile' in (listed({ updatedAt: at, rows: [row('a')] }, [], v)[0] ?? {})).toBe(true);
    expect('profile' in (listed({ updatedAt: '2026-12-24T06:00:00.000Z', rows: [row('a')] }, [], v)[0] ?? {})).toBe(false);
  });
});

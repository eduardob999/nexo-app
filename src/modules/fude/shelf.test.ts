import { describe, expect, it } from 'vitest';
import { newDoc, type FudeDoc } from './documents';
import { newSet } from './model';
import { leftShort, shortTitle, works } from './shelf';

const NOW = new Date('2026-12-24T15:00:00+09:00');
const doc = (id: string, o: Partial<FudeDoc>): FudeDoc => ({ ...newDoc(id, 'report-en', new Date('2026-12-20T00:00:00Z')), id, ...o });

describe("Fude's first screen", () => {
  it('keeps only the thing itself from a card title', () => {
    expect([
      'Submit the Rivera report (17 Nov lecture) in KULMS by Tue', 'Report on the 6 Nov lecture (Sato), due midnight', 'Assignment: write the 7 Dec meeting summary',
      'Write the Mori report (9 Dec lecture), submit on KULMS', 'Slides for class: upload one PDF', 'Homework 3', 'Do it',
    ].map(shortTitle)).toEqual(['Rivera report (17 Nov lecture)', 'Report on the 6 Nov lecture (Sato)', '7 Dec meeting summary', 'Mori report (9 Dec lecture)', 'Slides for class', 'Homework 3', 'Do it']);
  });
  it('puts the nearest deadline first and folds what is sent or long past', () => {
    const { open, past } = works([newSet('L24', new Date('2026-12-23T00:00:00Z'), '2026-12-27T23:59')], [
      doc('far', { due: '2027-01-13T23:59:00+09:00' }), doc('near', { due: '2026-12-28T12:00:00+09:00' }), doc('late', { due: '2026-12-24T09:00:00+09:00' }),
      doc('old', { due: '2026-12-21T12:00:00+09:00' }), doc('sent', { due: '2026-12-25T00:00:00+09:00', flow: { submittedAt: '2026-12-24T03:00:00Z' } }),
      doc('gone', { deleted: true }), doc('loose', {}), doc('idle', { updatedAt: '2026-11-01T00:00:00Z' }),
    ], NOW);
    expect(open.map((w) => w.title)).toEqual(['Late', 'L24', 'Near', 'Far', 'Loose'].map((x, i) => (i === 1 ? x : expect.stringMatching(new RegExp(x, 'i')) as unknown as string)));
    expect(past.map((w) => [w.id, w.past])).toEqual([['sent', 'Submitted 24 Dec'], ['old', 'Was due 21 Dec'], ['idle', 'Last opened 1 Nov']]);
    expect(open[0]?.heat?.level).toBe('overdue');
    expect(leftShort(open[2]!.heat!)).toBe('3 days left');
    expect(open[4]?.heat).toBeNull();
  });
  it('lists a homework card that was never begun here, once', () => {
    const cards = [{ id: 'c1', title: 'Homework 7: upload by Mon', due: '2026-12-28T10:00:00+09:00' }, { id: 'c2', title: 'Near report', due: '2026-12-28T12:00:00+09:00' }, { id: 'c3', title: 'Long gone', due: '2026-11-01T12:00:00+09:00' }];
    const { open } = works([], [doc('near', { due: '2026-12-28T12:00:00+09:00', cardId: 'c2' })], NOW, cards);
    expect(open.map((w) => [w.id, w.card, w.stage])).toEqual([['c1', 'c1', 'Not started'], ['near', undefined, 'Not started']]);
  });
  it('keeps a late report in sight until its card is closed', () => {
    const late = doc('late', { due: '2026-12-20T12:00:00+09:00', cardId: 'c1' });
    const card = { id: 'c1', title: 'Late report', due: '2026-12-20T12:00:00+09:00' };
    expect(works([], [late], NOW, [card]).open.map((w) => w.id)).toEqual(['late']);
    expect(works([], [], NOW, [card]).open.map((w) => [w.id, w.stage])).toEqual([['c1', 'Not started']]);
    expect(works([], [late], NOW).past.map((w) => w.past)).toEqual(['Was due 20 Dec']);
    expect(works([], [{ ...late, flow: { submittedAt: '2026-12-20T02:00:00Z' } }], NOW, [card]).open).toEqual([]);
  });
  it('says where each kind of document stands', () => {
    const c = { v: 3 as const, stage: 'dictate' as const, slots: [{ id: 'h', kind: 'heading' as const, text: 'A' }, { id: 'a', kind: 'para' as const, text: 'x' }, { id: 'b', kind: 'para' as const, text: 'y' }], keep: ['a'] };
    const at = (o: Partial<FudeDoc>) => { const w = works([], [doc('d', { due: '2026-12-28T12:00:00+09:00', ...o })], NOW).open[0]!; return [w.part, w.stage, w.words]; };
    expect(at({ flow: {}, compose: c })).toEqual([1, 'Write, 1 of 2 paragraphs', '']);
    expect(at({ flow: {}, compose: { v: 3 } })).toEqual([0, 'Prepare', '']);
    expect(at({ flow: { step: 9, v: 2 }, text: 'one two three' })).toEqual([2, 'Translation check', '3 words']);
    expect(at({ text: '講義の内容' })).toEqual([1, 'Writing', '5 characters']);
    expect(at({})).toEqual([0, 'Not started', '']);
  });
});

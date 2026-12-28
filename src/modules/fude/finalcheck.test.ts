import { describe, expect, it } from 'vitest';
import type { Compose } from './compose';
import { fixPatch, lastCheck, looksLikePage, type FinalTurn } from './finalcheck';

const c: Compose = { v: 3, talk: true, yours: { a: 'My words are here.' }, slots: [{ id: 'h', kind: 'heading', text: 'Summary' }, { id: 'a', kind: 'para', text: 'Draft a.' }, { id: 'b', kind: 'para', text: 'Draft b costs $5.' }] };
const t = (x: Partial<FinalTurn>): FinalTurn => ({ id: 'f', order: 1, said: '', text: 'T', status: 'ready', at: '', ...x });

describe('a fix from the final check', () => {
  it('goes into the paragraph that holds the words, his or the draft\'s', () => {
    expect(fixPatch(c, undefined, 'words are', 'words stay')).toEqual({ compose: { 'yours.a': 'My words stay here.' } });
    expect((fixPatch(c, undefined, 'costs $5', 'is $& free')!.compose!.slots as { text: string }[])[2]!.text).toBe('Draft b is $& free.');
    expect((fixPatch(c, undefined, 'Summary', 'Part 1')!.compose!.slots as { text: string }[])[0]!.text).toBe('Part 1');
  });
  it('is refused when the words are gone or stand in two places', () => {
    expect(fixPatch(c, undefined, 'Draft a', 'x')).toBeNull();          // the draft under his words is not the report
    expect(fixPatch(c, undefined, 'r', 'x')).toBeNull();
    expect(fixPatch(c, 'ああ', 'あ', 'x')).toBeNull();
  });
  it('changes the Japanese when that is what he hands in', () => { expect(fixPatch(c, '胸腺で成立する。', '胸腺', '胸腺と末梢')).toEqual({ ja: '胸腺と末梢で成立する。' }); });
});

it('knows whether the check still speaks of this text', () => {
  const doc = { finalChat: { a: t({ id: 'a', verdict: 'fix' }), b: t({ id: 'b', order: 2, verdict: 'answer', text: 'U' }) } };
  expect(lastCheck(doc, 'T ')).toMatchObject({ turn: { id: 'a' }, current: true });
  expect(lastCheck(doc, 'U')!.current).toBe(false);
  expect(lastCheck({}, 'T')).toBeUndefined();
});
it('tells a page from a question', () => { expect([looksLikePage('can I submit this in English?'), looksLikePage('word '.repeat(200))]).toEqual([false, true]); });

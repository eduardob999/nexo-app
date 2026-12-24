import { describe, expect, it } from 'vitest';
import { parseTags, pickMemos, splitNote, tagCounts } from './notes';
import type { Memo } from './types';

const m = (id: string, text: string, tags: string[], ts: string): Memo => ({ id, text, tags, ts });

describe('parseTags', () => {
  it('lowercases, strips #, dedupes and keeps three', () => {
    expect(parseTags('Research, #japan research  a b')).toEqual(['research', 'japan', 'a']);
    expect(parseTags('  ')).toEqual([]);
  });
});

describe('notes', () => {
  const memos = [m('1', 'dft idea', ['research'], '2026-11-01'), m('2', 'learn kanji', ['japan'], '2026-11-02'), m('3', 'second dft', ['research'], '2026-11-03'), m('4', 'no tag', [], '2026-11-04')];
  it('reads tags out of the words and drops the ones at the end', () => {
    expect(splitNote('Try the gradient trick #research #ofdft')).toEqual({ text: 'Try the gradient trick', tags: ['research', 'ofdft'] });
    expect(splitNote('Ask #sato about the slot')).toEqual({ text: 'Ask #sato about the slot', tags: ['sato'] });
    expect(splitNote('Room C#4, page 3')).toEqual({ text: 'Room C#4, page 3', tags: [] });
    expect(splitNote('漢字を練習 #japan')).toEqual({ text: '漢字を練習', tags: ['japan'] });
    expect(splitNote('#idea')).toEqual({ text: '#idea', tags: ['idea'] });
    expect(splitNote('see https://example.org/#part')).toEqual({ text: 'see https://example.org/#part', tags: [] });
  });
  it('lists newest first, by tag and by every word searched', () => {
    expect(pickMemos(memos, '', '').map((m) => m.ts)).toEqual([...memos].map((m) => m.ts).sort().reverse());
    expect(pickMemos(memos, '', 'kanji').map((m) => m.id)).toEqual(['2']);
    expect(pickMemos(memos, 'research', '').map((m) => m.id).sort()).toEqual(['1', '3']);
    expect(pickMemos(memos, 'research', 'zzz')).toEqual([]);
    expect(tagCounts(memos)[0]).toEqual({ tag: 'research', n: 2 });
  });
});

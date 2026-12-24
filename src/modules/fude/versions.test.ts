import { describe, expect, it } from 'vitest';
import { Keeper, listVersions, versionId, versionLine, versionSize, type Version } from './versions';

const T = Date.parse('2026-12-24T10:00:00Z');
const at = (min: number) => new Date(T + min * 60_000);
const iso = (min: number) => at(min).toISOString();
function setup(text = 'one') {
  const out: Version[] = [];
  const k = new Keeper((doc, v) => { expect(doc).toBe('d'); out.push(v); });
  k.stored('d', 'text', text, iso(-60));
  return { k, out, texts: () => out.map((v) => v.text) };
}

describe('earlier versions', () => {
  it('keeps what was there before he starts, with the time it was written', () => {
    const { k, out } = setup();
    k.writing('d', 'text', 'one two', at(0));
    k.writing('d', 'text', 'one two three', at(1));
    expect(out).toEqual([{ id: versionId('text', 'one'), kind: 'text', text: 'one', at: iso(-60) }]);
  });
  it('keeps one every ten minutes and one when he leaves, once', () => {
    const { k, texts } = setup();
    k.writing('d', 'text', 'a', at(0));
    k.writing('d', 'text', 'b', at(9));
    k.writing('d', 'text', 'c', at(10));
    k.leave(); k.leave();
    expect(texts()).toEqual(['one', 'b', 'c']);
  });
  it('keeps the text before a large part goes, and before a button replaces it', () => {
    const long = 'word '.repeat(100);
    const { k, texts } = setup(long);
    k.writing('d', 'text', long + 'x', at(0));
    k.writing('d', 'text', 'gone', at(1));
    k.writing('d', 'text', 'back', at(2), true);
    expect(texts()).toEqual([long, long + 'x', 'gone']);
  });
  it('keeps his words when another device replaces them, and not when they are his own coming back', () => {
    const { k, texts } = setup();
    k.writing('d', 'text', 'mine', at(0));
    k.writing('d', 'text', 'mine more', at(0));
    k.stored('d', 'text', 'mine', iso(0));
    k.stored('d', 'text', 'mine more', iso(0));
    expect(texts()).toEqual(['one']);
    k.stored('d', 'text', 'from the phone', iso(3));
    expect(texts()).toEqual(['one', 'mine more']);
    k.stored('d', 'text', 'phone again', iso(4));
    k.leave();
    expect(texts()).toEqual(['one', 'mine more']);
  });
  it('keeps nothing for an empty text or an unchanged one', () => {
    const { k, texts } = setup('');
    k.writing('d', 'text', '', at(0));
    k.writing('d', 'text', 'first words', at(0));
    expect(texts()).toEqual([]);
  });
  it('keeps the Japanese apart from the English', () => {
    const { k, out } = setup();
    k.stored('d', 'ja', '前の訳', iso(-5));
    k.writing('d', 'ja', '新しい訳', at(0));
    expect(out.map((v) => [v.kind, v.text])).toEqual([['ja', '前の訳']]);
    expect(versionId('ja', 'x')).not.toBe(versionId('text', 'x'));
  });
  it('shows the words that tell a version apart', () => {
    const now = 'The lecture explained how glass is made strong and thin.';
    expect(versionLine('The lecture explained how glass is made weak.', now)).toBe('… weak.');
    expect(versionLine('Glass is strong.', now)).toBe('Glass is strong.');
    expect(versionLine('The lecture explained how glass is made', now)).toBe('The lecture explained how glass is made');
    expect(versionLine('', now)).toBe('');
  });
  it('lists the newest first without the text he has now', () => {
    const v = (kind: Version['kind'], text: string, m: number): Version => ({ id: versionId(kind, text), kind, text, at: iso(m) });
    expect(listVersions([v('text', 'a', 0), v('text', 'now', 5), v('ja', '今', 6), v('ja', '前', 7)], 'now', '今').map((x) => x.text)).toEqual(['前', 'a']);
    expect(versionSize(v('text', 'one two', 0))).toBe('2 words');
    expect(versionSize(v('ja', '短い 文です。', 0))).toBe('6 characters');
  });
});

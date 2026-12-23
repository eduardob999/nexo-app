import { describe, expect, it } from 'vitest';
import { fold, foldHay, foldMap, marks, score, snippet, tokens, wordStart } from './rank';

const s = (title: string, q: string, extra: { alias?: string; text?: string } = {}) => score(foldHay({ title, ...extra }), tokens(q), fold(q).trim());
const marked = (text: string, q: string) => marks(text, tokens(q)).filter((p) => p.on).map((p) => p.t);

describe('folding', () => {
  it('ignores case, accents and width, and reads katakana as hiragana', () => {
    expect(fold('Póliza AÑO')).toBe('poliza ano');
    expect(fold('ＫＡＪＩ１２')).toBe('kaji12');
    expect(fold('カード')).toBe(fold('ｶｰﾄﾞ'));
    expect(fold('かーど')).toBe(fold('カード'));
  });
  it('keeps a voiced kana voiced', () => {
    expect(fold('が')).toBe('が');
    expect(fold('か')).not.toBe(fold('が'));
  });
  it('maps every folded character back to where it was', () => {
    const m = foldMap('ｶﾞス Póliza');
    expect(m.f).toBe('がす poliza');
    expect('ｶﾞス Póliza'.slice(m.at[0], m.end[0])).toBe('ｶﾞ');
    expect(m.at.length).toBe(m.f.length);
  });
});

describe('ranking', () => {
  it('needs every word somewhere', () => {
    expect(s('Reply to the housing office', 'housing seminar')).toBe(0);
    expect(s('Reply to the housing office', 'office reply')).toBeGreaterThan(0);
    expect(s('Seminar', '')).toBe(0);
  });
  it('puts the start of the title over the start of a word over the middle of one', () => {
    const start = s('Form for the lease', 'form'); const word = s('Lease form to sign', 'form'); const mid = s('Platform tickets', 'form');
    expect(start).toBeGreaterThan(word);
    expect(word).toBeGreaterThan(mid);
    expect(mid).toBeGreaterThan(0);
  });
  it('puts the title over other names, and those over the messages', () => {
    const t = s('Money', 'money'); const a = s('Budget', 'money', { alias: 'money dinero' }); const x = s('Card', 'money', { text: 'the money arrived' });
    expect(t).toBeGreaterThan(a);
    expect(a).toBeGreaterThan(x);
    expect(x).toBeGreaterThan(0);
  });
  it('prefers the words together, and the exact title most', () => {
    expect(s('Lab visit time', 'lab visit')).toBeGreaterThan(s('Visit the new lab', 'lab visit'));
    expect(s('Today', 'today')).toBeGreaterThan(s('Today: send the form', 'today'));
  });
  it('finds Japanese inside a run of characters', () => {
    expect(s('京都大学の書類', '大学')).toBeGreaterThan(0);
    expect(s('家賃の支払い', '支払')).toBeGreaterThan(0);
    expect(s('ゼミの資料', 'ぜみ')).toBeGreaterThan(0);
    expect(s('家賃の支払い', '会')).toBe(0);
  });
  it('finds Spanish with or without accents', () => {
    expect(s('Póliza del seguro', 'poliza')).toBeGreaterThan(0);
    expect(s('Poliza del seguro', 'póliza')).toBeGreaterThan(0);
  });
  it('does not match one letter inside a word', () => {
    expect(s('Seminar', 'm')).toBe(0);
    expect(s('Seminar', 's')).toBeGreaterThan(0);
  });
  it('starts words after spaces, punctuation and a change of script, not inside n3', () => {
    expect(wordStart('a-b', 2)).toBe(true);
    expect(wordStart('n3', 1)).toBe(false);
    expect(wordStart('l21文型', 3)).toBe(true);
  });
});

describe('highlighting', () => {
  it('marks what matched, in the text as written', () => {
    expect(marked('Póliza del seguro', 'poliza seg')).toEqual(['Póliza', 'seg']);
    expect(marked('ｶﾞス料金', 'ガス')).toEqual(['ｶﾞス']);
    expect(marks('plain', tokens('zzz'))).toEqual([{ t: 'plain', on: false }]);
    expect(marks('Lease form', tokens('form')).map((p) => p.t).join('')).toBe('Lease form');
  });
  it('shows the message around a word the title lacks, and nothing otherwise', () => {
    const text = 'They wrote on Monday that the office moved to the second floor, next to the blue counter by the stairs.';
    expect(snippet(text, 'Housing', tokens('counter'))).toContain('counter');
    expect(snippet(text, 'Housing', tokens('counter')).startsWith('…')).toBe(true);
    expect(snippet(text, 'Housing', tokens('housing'))).toBe('');
  });
});

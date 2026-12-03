import { describe, expect, it } from 'vitest';
import { jaRuns } from './ja';

describe('jaRuns', () => {
  it('leaves plain English as one run', () => {
    expect(jaRuns('Seminar at 15:00')).toEqual([{ text: 'Seminar at 15:00', ja: false }]);
    expect(jaRuns('')).toEqual([{ text: '', ja: false }]);
  });
  it('marks kanji, kana and Japanese punctuation as Japanese', () => {
    expect(jaRuns('Line 京阪本線: 遅延 15分')).toEqual([
      { text: 'Line ', ja: false }, { text: '京阪本線', ja: true }, { text: ': ', ja: false },
      { text: '遅延', ja: true }, { text: ' 15', ja: false }, { text: '分', ja: true },
    ]);
    expect(jaRuns('ありがとう。（はい）')).toEqual([{ text: 'ありがとう。（はい）', ja: true }]);
  });
  it('keeps every character, in order', () => {
    const s = 'Ask 山本さん about the ｶﾀｶﾅ form, then 送信.';
    expect(jaRuns(s).map((r) => r.text).join('')).toBe(s);
  });
});

describe('Linkified', () => {
  it('wraps Japanese runs in lang="ja", in text and in link labels', async () => {
    const { renderToStaticMarkup } = await import('react-dom/server');
    const { createElement } = await import('react');
    const { Linkified } = await import('../Linkified');
    const html = renderToStaticMarkup(createElement(Linkified, { text: 'Ask 山本さん: [申請書](https://example.org/f) today' }));
    expect(html).toContain('Ask <span lang="ja">山本さん</span>: ');
    expect(html).toContain('<span lang="ja">申請書</span></a>');
    expect(renderToStaticMarkup(createElement(Linkified, { text: 'plain' }))).toBe('<span>plain</span>');
  });
});

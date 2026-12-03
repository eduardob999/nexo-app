/**
 * Japanese runs inside mixed text, so each can be marked `lang="ja"` and the phone picks Japanese glyph forms for kanji
 * that Chinese fonts draw differently (直, 骨, 誤). Kana, kanji, CJK punctuation and full-width forms count as Japanese.
 */
const JA = /[　-〿぀-ヿㇰ-ㇿ㐀-䶿一-鿿豈-﫿！-ﾟ]+/gu;

export interface Run { text: string; ja: boolean }

export function jaRuns(text: string): Run[] {
  const out: Run[] = [];
  let at = 0;
  for (const m of text.matchAll(JA)) {
    const i = m.index ?? 0;
    if (i > at) out.push({ text: text.slice(at, i), ja: false });
    out.push({ text: m[0], ja: true });
    at = i + m[0].length;
  }
  if (at < text.length || out.length === 0) out.push({ text: text.slice(at), ja: false });
  return out;
}

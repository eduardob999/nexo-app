/**
 * Matching for the one search box. Pure: no React, no Firestore.
 *
 * Text is folded before comparing, so case, accents, full or half width and hiragana or katakana do not matter:
 * "ＫＡＪＩ" finds Kaji, "poliza" finds Póliza, "かーど" finds カード. Japanese has no spaces, so it matches by substring, and a
 * change of script (大学 after a Latin word, a kanji after kana) counts as the start of a word.
 */

const KATA = /[\u30a1-\u30f6]/g;
const MARKS = /[\u0300-\u036f]/g;
const PLAIN = /^[\x20-\x7e]*$/;

export function fold(s: string): string {
  if (PLAIN.test(s)) return s.toLowerCase();
  return s.normalize('NFKC').toLowerCase().normalize('NFD').replace(MARKS, '').normalize('NFC')
    .replace(KATA, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));
}

/** The folded text plus, for each folded character, where it came from in the original. For highlighting only. */
export function foldMap(s: string): { f: string; at: number[]; end: number[] } {
  let f = '';
  const at: number[] = [];
  const end: number[] = [];
  const chars = [...s];
  let i = 0;
  for (let k = 0; k < chars.length; k += 1) {
    let c = chars[k] as string;
    const start = i;
    i += c.length;
    // A voiced mark written apart (half-width ｶﾞ, or a decomposed が) belongs to the character before it.
    while (k + 1 < chars.length && /[\u3099\u309a\uff9e\uff9f\u0300-\u036f]/.test(chars[k + 1] as string)) { k += 1; c += chars[k]; i += (chars[k] as string).length; }
    const g = fold(c);
    f += g;
    for (let j = 0; j < g.length; j += 1) { at.push(start); end.push(i); }
  }
  return { f, at, end };
}

export function tokens(query: string): string[] {
  return fold(query).split(/\s+/).filter(Boolean);
}

function kind(c: string): number {
  if (/[a-z]/.test(c)) return 1;
  if (/[0-9]/.test(c)) return 2;
  if (/[\u3040-\u309f\u30fc]/.test(c)) return 3;
  if (/[\u3400-\u9fff々]/.test(c)) return 4;
  return /\p{L}/u.test(c) ? 1 : 0;
}

/** Whether a word starts at i. A digit after a letter does not start one: "n3" is one word. */
export function wordStart(s: string, i: number): boolean {
  if (i === 0) return true;
  const a = kind(s[i - 1] as string);
  const b = kind(s[i] as string);
  if (a === 0) return true;
  if (a <= 2 && b <= 2) return false;
  return a !== b;
}

/** 3 at the very start, 2 at the start of a word, 1 inside one, 0 absent. `exact` when it is a whole word. */
export function hit(hay: string, t: string): { level: 0 | 1 | 2 | 3; at: number; exact: boolean } {
  let best: { level: 0 | 1 | 2 | 3; at: number; exact: boolean } = { level: 0, at: -1, exact: false };
  for (let i = hay.indexOf(t); i !== -1; i = hay.indexOf(t, i + 1)) {
    const level = i === 0 ? 3 : wordStart(hay, i) ? 2 : 1;
    const e = i + t.length;
    const exact = level >= 2 && (e === hay.length || wordStart(hay, e) || kind(hay[e] as string) === 0);
    if (level > best.level || (level === best.level && exact && !best.exact)) best = { level, at: i, exact };
    if (level === 3 && exact) break;
  }
  // One Latin letter or digit inside a word matches nearly everything and means nothing.
  if (best.level === 1 && t.length === 1 && kind(t) <= 2) return { level: 0, at: -1, exact: false };
  return best;
}

export interface Hay {
  title: string;
  /** Other names it answers to: the same thing in Spanish and Japanese, the place, the type. */
  alias?: string;
  /** Long text: the newest messages. Weakest evidence. */
  text?: string;
  /** What it was called before. Counts as the title. */
  was?: string;
  /** An id or an address: found by any piece of it of three letters or more, last of all. */
  code?: string;
}
export interface Folded { t: string; a: string; x: string; w: string; c: string }
export const foldHay = (h: Hay): Folded => ({ t: fold(h.title), a: fold(h.alias ?? ''), x: fold(h.text ?? ''), w: fold(h.was ?? ''), c: fold(h.code ?? '') });

const TITLE = [0, 45, 80, 100] as const;
const ALIAS = [0, 0, 60, 70] as const;   // "form" inside "informe" is noise in a list of other names
const TEXT = [0, 8, 20, 22] as const;

/** 0 when any word of the query is missing; otherwise higher is better. */
export function score(h: Folded, ts: readonly string[], whole: string): number {
  if (ts.length === 0) return 0;
  let sum = 0;
  for (const t of ts) {
    const a = hit(h.t, t);
    let best = TITLE[a.level] + (a.exact ? 12 : 0);
    if (h.w) { const w = hit(h.w, t); best = Math.max(best, TITLE[w.level] + (w.exact ? 12 : 0)); }
    if (best < 100) {
      const b = hit(h.a, t);
      best = Math.max(best, ALIAS[b.level] + (b.exact ? 8 : 0), b.level === 1 && kind(t) > 2 ? 24 : 0);
      if (best < 20 && t.length > 1) best = Math.max(best, TEXT[hit(h.x, t).level]);
      else if (best === 0 && kind(t) === 4) best = TEXT[hit(h.x, t).level];
    }
    if (best === 0 && t.length > 2 && h.c.includes(t)) best = 6;
    if (best === 0) return 0;
    sum += best;
  }
  let s = sum / ts.length;
  if (h.t === whole || h.w === whole) s += 45;
  else if (ts.length > 1) { const p = h.t.indexOf(whole); if (p === 0) s += 30; else if (p > 0) s += 18; }
  // Between equals, the shorter title is the closer one.
  return s - Math.min(6, h.t.length / 40);
}

export interface Part { t: string; on: boolean }

/** The text in pieces, matched ones marked. */
export function marks(text: string, ts: readonly string[]): Part[] {
  if (ts.length === 0 || !text) return text ? [{ t: text, on: false }] : [];
  const m = foldMap(text);
  const on = new Uint8Array(text.length);
  let any = false;
  for (const t of ts) {
    const single = t.length === 1 && kind(t) <= 2;
    for (let i = m.f.indexOf(t); i !== -1; i = m.f.indexOf(t, i + t.length)) {
      if (single && !wordStart(m.f, i)) continue;
      on.fill(1, m.at[i], m.end[i + t.length - 1]);
      any = true;
    }
  }
  if (!any) return [{ t: text, on: false }];
  const out: Part[] = [];
  let from = 0;
  for (let i = 1; i <= text.length; i += 1) {
    if (i === text.length || on[i] !== on[from]) { out.push({ t: text.slice(from, i), on: on[from] === 1 }); from = i; }
  }
  return out;
}

/** A piece of a long text around the first match that the title does not already show, or '' when there is none. */
export function snippet(text: string, title: string, ts: readonly string[], width = 90): string {
  if (!text) return '';
  const ft = fold(title);
  const missing = ts.filter((t) => hit(ft, t).level === 0);
  if (missing.length === 0) return '';
  const m = foldMap(text);
  let i = -1;
  for (const t of missing) { const h = hit(m.f, t); if (h.level) { i = m.at[h.at] as number; break; } }
  if (i < 0) return '';
  let from = Math.max(0, i - 24);
  if (from > 0) { const sp = text.indexOf(' ', from); if (sp !== -1 && sp < i) from = sp + 1; }
  const cut = text.slice(from, from + width).trim();
  return `${from > 0 ? '…' : ''}${cut}${from + width < text.length ? '…' : ''}`;
}

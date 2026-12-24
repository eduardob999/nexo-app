/**
 * What was heard, made readable: hours said as words become digits, and a long note gets a title of its first words.
 * Runs on the PC (cli.ts), after the sound has become text.
 */
import { compose, type Hand, type NewCard } from '../addmodel';
import { asTyped, nameOf } from './said';

const ES: Record<string, number> = { una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10, once: 11, doce: 12, quince: 15, veinte: 20, treinta: 30, cuarenta: 40, cincuenta: 50, sesenta: 60, noventa: 90 };
const EN: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, fifteen: 15, twenty: 20, thirty: 30, forty: 40, 'forty-five': 45, 'forty five': 45, fifty: 50, sixty: 60, ninety: 90 };
const words = (o: Record<string, number>, max: number) => Object.keys(o).filter((k) => (o[k] as number) <= max).sort((a, b) => b.length - a.length).join('|');
const esH = words(ES, 12); const enH = words(EN, 12); const esM = words(ES, 90); const enM = words(EN, 90);
const JA: Record<string, number> = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
const kanji = (s: string): number => { const [a, b] = s.includes('十') ? s.split('十') : ['0', s]; return (s.includes('十') ? (a ? JA[a] ?? 0 : 1) * 10 : 0) + (b ? JA[b] ?? 0 : 0); };
const e = (w: string) => ES[w.toLowerCase()] ?? w;
const n = (w: string) => EN[w.toLowerCase()] ?? w;
const B = '(?<![\\p{L}\\p{N}])'; const Z = '(?![\\p{L}\\p{N}])';
const rx = (s: string) => new RegExp(s, 'giu');

/** Only where an hour or a length of time is being said; every other number stays as he said it. */
export function hoursToDigits(text: string): string {
  return text
    // "de 3 a 4, y media, en": the commas are breaths
    .replace(rx(`${B}(\\d{1,2}|${esH}),?\\s+y,?\\s+(media|cuarto)${Z}(,(?=\\s+(?:en|con)${Z}))?`), '$1 y $2')
    // de tres a cuatro y media, a las tres y cuarto, hasta las diez
    .replace(rx(`${B}(de|desde|entre)(\\s+las?)?\\s+(${esH})(\\s+y\\s+(?:media|cuarto))?\\s+(a|hasta|y)(\\s+las?)?\\s+(${esH}|\\d{1,2})(?=\\s+(?:y\\s+(?:media|cuarto)|de\\s+la)|\\s*[,.;]|\\s*$|\\s+(?:en|con|el|para|por|ma[nñ]ana|hoy)${Z})`),
      (_m, a, b = '', h1, q = '', c, d = '', h2) => `${a}${b} ${e(h1)}${q} ${c}${d} ${e(h2)}`)
    .replace(rx(`${B}(las?)\\s+(${esH})${Z}(?!\\s+(?:cosas|personas|veces))`), (_m, a, h) => `${a} ${e(h)}`)
    .replace(rx(`${B}(\\d{1,2})\\s+y\\s+(media|cuarto)${Z}`), (_m, h, q) => `${h}:${q.toLowerCase() === 'media' ? '30' : '15'}`)
    .replace(rx(`${B}(durante|por)\\s+(${esM})\\s+(minutos?|horas?)${Z}`), (_m, a, k, u) => `${a} ${e(k)} ${u}`)
    .replace(rx(`${B}(durante|por)\\s+cuarenta\\s+y\\s+cinco\\s+minutos`), (_m, a) => `${a} 45 minutos`)
    // at three thirty, from three to four pm, for forty five minutes
    .replace(rx(`${B}(at|from|by|to|until|till|between|and)\\s+(${enH})[\\s-]+(fifteen|thirty|forty[\\s-]five)${Z}`), (_m, a, h, q) => `${a} ${n(h)}:${n(q.replace('-', ' '))}`)
    .replace(rx(`${B}(from|between)\\s+(${enH})\\s+(to|until|till|and)\\s+(${enH}|\\d{1,2})(?=\\s*(?:[ap]\\.?m|[:,.;]|$|\\s(?:on|at|in|today|tomorrow|with)${Z}))`), (_m, a, h1, c, h2) => `${a} ${n(h1)} ${c} ${n(h2)}`)
    .replace(rx(`${B}(${enH})\\s*([ap]\\.?m\\.?|o['’]?clock)${Z}`), (_m, h, u) => (/^o/i.test(u) ? `${n(h)}:00` : `${n(h)} ${u}`))
    .replace(rx(`${B}(at)\\s+(${enH})(?=\\s*(?:[,.;]|$|\\s(?:on|in|today|tomorrow|with|for|at)${Z}))`), (_m, a, h) => `${a} ${n(h)}`)
    .replace(rx(`${B}(for)\\s+(${enM})\\s+(minutes?|hours?)${Z}`), (_m, a, k, u) => `${a} ${n(k)} ${u}`)
    // 三時半, 十二月三日, 四十五分
    .replace(/([一二三四五六七八九十]{1,3})(?=時|分(?!野|析|類|子|布)|月[一二三四五六七八九十\d]|日[(（のにまで、 ])/gu, (m) => String(kanji(m)))
    .replace(/(\d月)([一二三四五六七八九十]{1,3})日/gu, (_m, a, d) => `${a}${kanji(d)}日`);
}

const TITLE_MAX = 80;
/** A name for a card made from a long note: its first sentence, or as many first words as fit. */
export function shortTitle(title: string): string {
  const t = title.replace(/\s+/g, ' ').trim();
  const one = t.replace(/[.。]$/u, '');
  if (one.length <= TITLE_MAX) return one;
  const stop = /^.{12,80}?[.!?。！？](?=\s|$|[^\d\s])/u.exec(t)?.[0];
  if (stop) return stop.replace(/[.。]$/u, '');
  const cut = t.slice(0, TITLE_MAX);
  const space = cut.lastIndexOf(' ');
  return `${cut.slice(0, space > 40 ? space : TITLE_MAX).replace(/[,;、:]$/u, '')}…`;
}

export interface SpokenInput { text: string; now: string; hand?: Hand; day?: string; places?: string[] }
export function spokenCard({ text, now, hand, day, places }: SpokenInput): NewCard {
  const heard = hoursToDigits(text.replace(/\s+/g, ' ').trim());
  const { card } = compose({ text: asTyped(heard, new Date(now)), now: new Date(now), ...(hand ? { hand } : {}), ...(places ? { places } : {}), day });
  return { ...card, text: heard, title: shortTitle(nameOf(card.title)) };
}

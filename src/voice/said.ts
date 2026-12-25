/**
 * Ways of saying a day or an hour that nobody types: "half past two", "in two hours", "the fifth of January", "from
 * three to five". Turned into the forms the add sheet reads. Only the reading uses this; the card keeps his words.
 */
const B = '(?<![\\p{L}\\p{N}:])'; const Z = '(?![\\p{L}\\p{N}])';
const rx = (s: string) => new RegExp(s, 'giu');
const pad = (n: number) => String(n).padStart(2, '0');

const HOURS = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
const UNA = ['una', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve', 'diez', 'once', 'doce'];
const UPTO: Record<string, number> = { fifteen: 15, quince: 15, twenty: 20, veinte: 20, thirty: 30, treinta: 30, forty: 40, cuarenta: 40, 'forty-five': 45, 'forty five': 45, 'cuarenta y cinco': 45, fifty: 50, cincuenta: 50 };
const num = (w: string): number => {
  const s = w.toLowerCase();
  if (/^\d+$/.test(s)) return Number(s);
  if (s === 'un' || s === 'a' || s === 'an') return 1;
  return (HOURS.indexOf(s) + 1) || (UNA.indexOf(s) + 1) || UPTO[s] || 0;
};
const H = `\\d{1,2}|${[...HOURS].sort((a, b) => b.length - a.length).join('|')}`;
const N = `\\d{1,3}|${[...Object.keys(UPTO), ...HOURS, ...UNA, 'un', 'an', 'a'].sort((a, b) => b.length - a.length).join('|')}`;

const ORD = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth', 'eleventh', 'twelfth', 'thirteenth', 'fourteenth', 'fifteenth', 'sixteenth', 'seventeenth', 'eighteenth', 'nineteenth', 'twentieth',
  'twenty-first', 'twenty-second', 'twenty-third', 'twenty-fourth', 'twenty-fifth', 'twenty-sixth', 'twenty-seventh', 'twenty-eighth', 'twenty-ninth', 'thirtieth', 'thirty-first'];
const DIA = ['uno', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve', 'diez', 'once', 'doce', 'trece', 'catorce', 'quince', 'dieciséis', 'diecisiete', 'dieciocho', 'diecinueve', 'veinte',
  'veintiuno', 'veintidós', 'veintitrés', 'veinticuatro', 'veinticinco', 'veintiséis', 'veintisiete', 'veintiocho', 'veintinueve', 'treinta', 'treinta y uno'];
const longest = (l: string[]) => [...l].sort((a, b) => b.length - a.length).join('|');
const dayOf = (l: string[], w: string) => l.indexOf(w.toLowerCase().replace(/\s(?!y)/g, '-')) + 1 || l.indexOf(w.toLowerCase()) + 1;
const MES = 'enero|febrero|marzo|abril|mayo|junio|julio|agosto|sep?tiembre|octubre|noviembre|diciembre';
const MONTH = 'january|february|march|april|may|june|july|august|september|october|november|december';

const HALF = '\\s*(?:[ap]\\.?m|in\\s+the\\s+morning|(?:de|por)\\s+la\\s+(?:ma[nñ]ana|madrugada))';
/** From one to six with nothing said is the afternoon, as with a bare hour. */
const later = (h: number) => (h >= 1 && h <= 6 ? h + 12 : h);
/** What may follow a stretch of hours. Anything else ("from three to five people") is a count. */
const DONE = '(?=\\s*(?:$|[,.;!?]|(?:on|at|in|for|with|today|tomorrow|this|next|en|con|para|hoy|ma[nñ]ana|el|la)(?![\\p{L}\\p{N}])))';

/** An hour some minutes from now, with its day when that is tomorrow. */
function from(now: Date, minutes: number): string {
  const t = new Date(now.getTime() + minutes * 60000);
  return `${t.getDate() === now.getDate() ? 'today' : 'tomorrow'} at ${pad(t.getHours())}:${pad(t.getMinutes())}`;
}

export function asTyped(text: string, now: Date): string {
  let t = text
    .replace(rx(`${B}(?:(at|by|before)\\s+)?half\\s+past\\s+(${H})${Z}(?!${HALF})`), (_m, a, h) => `${a ?? 'at'} ${later(num(h))}:30`)
    .replace(rx(`${B}(?:(at|by|before)\\s+)?half\\s+past\\s+(${H})${Z}`), (_m, a, h) => `${a ?? 'at'} ${num(h)}:30`)
    .replace(rx(`${B}(?:(at|by|before)\\s+)?(?:a\\s+)?quarter\\s+(past|to)\\s+(${H})${Z}`), (_m, a, w, h) => {
      const k = later(num(h));
      return `${a ?? 'at'} ${/past/i.test(w) ? `${k}:15` : `${pad((k + 23) % 24)}:45`}`;
    })
    // in two hours, en media hora, 2時間後
    .replace(rx(`${B}(?:in|en|dentro\\s+de)\\s+(?:half\\s+an\\s+hour|media\\s+hora)${Z}`), () => from(now, 30))
    .replace(rx(`${B}(?:in|en|dentro\\s+de)\\s+(?:an\\s+hour\\s+and\\s+a\\s+half|una\\s+hora\\s+y\\s+media)${Z}`), () => from(now, 90))
    .replace(rx(`${B}(?:in|en|dentro\\s+de)\\s+(${N})\\s+(minutes?|minutos?|hours?|horas?)${Z}`), (m, k, u) => {
      const mins = num(k) * (/^h/i.test(u) ? 60 : 1);
      return mins >= 1 && mins <= 720 ? from(now, mins) : m;
    })
    .replace(/(\d{1,2})時間後に?/gu, (_m, k) => `${from(now, Number(k) * 60)} `)
    .replace(/(\d{1,3})分後に?/gu, (_m, k) => `${from(now, Number(k))} `)
    // the fifth of January, January fifth, cinco de enero
    .replace(rx(`${B}(?:the\\s+)?(${longest(ORD).replace(/-/g, '[-\\s]')})\\s+of\\s+(${MONTH})${Z}`), (_m, d, mo) => `${dayOf(ORD, d)} ${mo}`)
    .replace(rx(`${B}(${MONTH})\\s+(?:the\\s+)?(${longest(ORD).replace(/-/g, '[-\\s]')})${Z}`), (_m, mo, d) => `${dayOf(ORD, d)} ${mo}`)
    .replace(rx(`${B}(${longest(DIA)})\\s+de\\s+(${MES})${Z}`), (_m, d, mo) => `${dayOf(DIA, d)} de ${mo}`)
    // el primero de enero
    .replace(rx(`${B}primero\\s+de\\s+(${MES})${Z}`), (_m, mo) => `1 de ${mo}`)
    // on the first at nine: a day of the month. "On the first try" and "the second one" are not.
    .replace(rx(`${B}(by|on|due|before|until)\\s+the\\s+(${longest(ORD).replace(/-/g, '[-\\s]')})(?=\\s*(?:$|[,.;!?]|(?:at|for|with|from)${Z}))`), (_m, p, d) => { const n = dayOf(ORD, d); return `${p} the ${n}${n % 10 === 1 && n !== 11 ? 'st' : n % 10 === 2 && n !== 12 ? 'nd' : n % 10 === 3 && n !== 13 ? 'rd' : 'th'}`; })
    // from 3 to 5
    .replace(rx(`${B}(?:from|between|de|entre)\\s+(?:las?\\s+)?(\\d{1,2})\\s+(?:to|until|till|and|a|hasta|y)\\s+(?:las?\\s+)?(\\d{1,2})${DONE}`), (m, a, b) => {
      const s = later(Number(a)); let end = Number(b);
      if (s > 23 || end > 24 || !s || !end) return m;
      if (end <= s && end <= 12) end += 12;
      return end > s && end <= 24 ? `${pad(s)}:00-${pad(end % 24)}:00` : m;
    })
    // a las 5:30, at 3:15
    .replace(rx(`${B}(at|by|before|las?)\\s+([1-6]):([0-5]\\d)${Z}(?!${HALF})`), (_m, a, h, q) => `${a} ${Number(h) + 12}:${q}`);
  // "tomorrow evening at 8", "Saturday morning": the part of the day sets the half, and is not part of the title.
  const DAY = 'today|tomorrow|sunday|monday|tuesday|wednesday|thursday|friday|saturday|hoy|ma[nñ]ana|domingo|lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bado';
  t = t.replace(rx(`${B}(${DAY})\\s+(?:(?:in\\s+the|por\\s+la|en\\s+la|a\\s+la)\\s+)?(morning|afternoon|evening|night|ma[nñ]ana|tarde|noche)${Z}(\\s+(?:at|a\\s+las?)\\s+(\\d{1,2})(:[0-5]\\d)?${Z}(?!${HALF}))?`),
    (_m, d, part, at, h, q) => {
      if (!at) return d;
      const am = /^(mor|ma)/i.test(part); const k = Number(h);
      return `${d} at ${pad(am || k > 12 ? k : (k % 12) + 12)}:${(q ?? ':00').slice(1)}`;
    });
  return t.replace(rx(`[,.;]?\\s*(?:and\\s+|y\\s+)?(?:it['’]?s|it\\s+is|this\\s+is|es)\\s+((?:very\\s+|muy\\s+|not\\s+)?urgente?)${Z}`), ' $1');
}

/** The name of a card says what to do, without "remind me to" before it. */
export function nameOf(title: string): string {
  const cut = title.replace(/^(?:please\s+|por\s+favor,?\s+)?(?:remind\s+me\s+(?:to|that|about)?|i\s+(?:have|need)\s+to|don['’]?t\s+(?:let\s+me\s+)?forget\s+to|rec[uú][eé]rdame(?:\s+(?:que|de))?|tengo\s+que|hay\s+que)\s+(?=\S)/iu, '').replace(/^[\s,;:]+|[\s,;:]+$/gu, '');
  const s = cut || title;
  return s.replace(/^\p{Ll}/u, (c) => c.toUpperCase());
}

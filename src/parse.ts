/**
 * What the add sheet reads out of a sentence as he types it: a day, a clock time or a stretch of time, a place, how
 * soon, and "for nexo". English, Spanish and Japanese, mixed freely. Nothing here changes the text. A piece that is
 * recognised is only left out of the title, and `off` lists the pieces he has turned down, which are then plain words
 * again and the next candidate gets its turn. When a word could be ordinary language, it is left alone.
 */
import { atTime } from './later';

export type Kind = 'date' | 'time' | 'dur' | 'place' | 'prio' | 'who';
export interface Token { start: number; end: number; kind: Kind }
export type Prio = 'high' | 'normal' | 'low';
export interface Parsed {
  title: string;
  /** The day as YYYY-MM-DD, and the hours as HH:MM. An end earlier than its start is after midnight. */
  date: string | null;
  time: string | null;
  end: string | null;
  place: string | null;
  prio: Prio | null;
  who: 'nexo' | null;
  due: string | null;
  tokens: Token[];
}
export interface ParseOptions {
  /** Pieces he turned off, as `tokenKey` gives them. */
  off?: readonly string[];
  /** Places his cards already carry, taken as places wherever they follow "at", "en" or "@". */
  places?: readonly string[];
}

/** A long text shared in from elsewhere is not a sentence he is writing to the form; only its start is read. */
const READ_MAX = 300;

const pad = (n: number): string => String(n).padStart(2, '0');
const ymd = (d: Date): string => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const plus = (d: Date, n: number): Date => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const hm = (min: number): string => `${pad(Math.floor(min / 60) % 24)}:${pad(min % 60)}`;
const fold = (s: string): string => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').normalize('NFC').replace(/\s+/g, ' ').trim();

/** How a piece is remembered once he turns it off. It survives him typing before or after it. */
export const tokenKey = (kind: Kind, words: string): string => `${kind}:${fold(words)}`;

// Word edges that also hold next to accented letters. Japanese has no spaces, so only Latin letters and digits count.
const L = '(?<![\\p{Script=Latin}\\p{N}])';
const R = '(?![\\p{Script=Latin}\\p{N}])';
const re = (s: string): RegExp => new RegExp(s, 'giu');

interface Found<V> { start: number; end: number; value: V; rank: number; /** Its words stay in the title: they say more than the day that was read. */ keep?: boolean }

/* ---------- days ---------- */

const DAYS_EN = 'sunday|monday|tuesday|wednesday|thursday|friday|saturday';
const DAYS_ES = 'domingo|lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bado';
const DAYS_JA = '日月火水木金土';
const MONTHS_EN = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const MONTHS_ES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const MONTH = 'jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?'
  + '|enero|febrero|marzo|abril|mayo|junio|julio|agosto|sep?tiembre|octubre|noviembre|diciembre';
/** Words that say a day is coming. They are part of the piece, and make it the likelier one of two. */
const PRE = '(?:(by|on|due|before|until|para(?:\\s+el)?|antes\\s+del?|hasta(?:\\s+el)?|el)\\s+)?';
/** "tomorrow evening", "el lunes por la tarde": goes with the day, and says which half an hour is in. */
const PART = '(?:\\s+(?:(?:in\\s+the|por\\s+la|en\\s+la|a\\s+la)\\s+)?(?:morning|afternoon|evening|night|ma[nñ]ana|tarde|noche))?';
const JA_TAIL = '(?:までに|まで|[にのは])?[、,]?';

function monthOf(word: string): number {
  const w = fold(word);
  const es = w === 'setiembre' ? 8 : MONTHS_ES.indexOf(w);
  return es >= 0 ? es : MONTHS_EN.indexOf(w.slice(0, 3));
}
function weekdayOf(word: string): number {
  const w = fold(word);
  const es = fold(DAYS_ES.replace(/\[eé\]/, 'e').replace(/\[aá\]/, 'a')).split('|').indexOf(w);
  return es >= 0 ? es : DAYS_EN.split('|').findIndex((d) => d.slice(0, 3) === w.slice(0, 3));
}
/** The next time that weekday comes. On the day itself that is a week away, because today has its own word. */
const ahead = (base: Date, wd: number): Date => plus(base, ((wd - base.getDay() + 7) % 7) || 7);

/** A day of a month. Without a year, one already gone is next year's. */
function calendarDay(base: Date, m: number, d: number, y?: string): Date | null {
  const make = (year: number) => { const x = new Date(year, m, d); return x.getMonth() === m && x.getDate() === d ? x : null; };
  if (y) return make(Number(y));
  const now = make(base.getFullYear());
  return now && now >= base ? now : make(base.getFullYear() + 1) ?? now;
}
/** A day that went by in the last weeks, named without a year: "the 11/28 booking" in December is about the past, not next November. */
const JUST_GONE = 45;
function gone(base: Date, value: Date | null, y: string | undefined, pre: string | undefined): boolean {
  if (!value || y || /^(by|due|before|until|para|antes|hasta|まで)/i.test(pre ?? '')) return false;
  const was = new Date(value.getFullYear() - 1, value.getMonth(), value.getDate());
  return was < base && base.getTime() - was.getTime() <= JUST_GONE * 86_400_000;
}
/** The day he says it is not: "Friday instead of Saturday", "dec 7, not dec 6". */
const DENIED = /(?:\binstead\s+of|\brather\s+than|(?<!\b(?:why|if)\s)\bnot|\ben\s+(?:vez|lugar)\s+del?)\s+(?:on\s+|el\s+|at\s+|a\s+)?$/i;

function collect<V>(out: Found<V>[], text: string, rx: RegExp, read: (m: RegExpExecArray) => { value: V; rank: number; keep?: boolean } | null): void {
  for (const m of text.matchAll(rx)) {
    const got = read(m as RegExpExecArray);
    if (!got) continue;
    // A leading or trailing space inside the match belongs to the text, not to the piece.
    const lead = m[0].length - m[0].trimStart().length;
    out.push({ start: m.index + lead, end: m.index + m[0].trimEnd().length, ...got });
  }
}

const atEdge = (text: string, end: number): boolean => !/[\p{L}\p{N}]/u.test(text.slice(end));

function findDates(t: string, now: Date): Found<Date>[] {
  const base = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const out: Found<Date>[] = [];
  /** A named day of a month, unless it has just gone by. */
  const dated = (m: number, d: number, y: string | undefined, pre: string | undefined, rank: number) => { const x = calendarDay(base, m, d, y); return gone(base, x, y, pre) ? null : day(x, pre, rank); };
  const day = (value: Date | null, pre: string | undefined, rank = 1) => (value ? { value, rank: rank + (pre ? 4 : 0) } : null);
  const wd = `(?:(?:${DAYS_EN}|${DAYS_ES}|sun|mon|tue|wed|thu|fri|sat)\\.?,?\\s+)?`;

  // Relative words
  collect(out, t, re(`${L}${PRE}(day\\s+after\\s+tomorrow|today|tonight|tomorrow|tmrw|pasado\\s+ma[nñ]ana|hoy|esta\\s+(?:noche|tarde|ma[nñ]ana)|ma[nñ]ana)${PART}${R}`), (m) => {
    const w = fold(m[2] as string);
    // "por la mañana", "cada mañana" and "una mañana" are the morning, not tomorrow.
    if (w === 'manana' && (/(?:^|\s)(?:la|las|cada|una|toda|de|en)\s+$/i.test(t.slice(0, m.index)) || fold(m[1] ?? '') === 'el')) return null;
    const n = w === 'day after tomorrow' || w === 'pasado manana' ? 2 : w === 'tomorrow' || w === 'tmrw' || w === 'manana' ? 1 : 0;
    return day(plus(base, n), m[1], 2);
  });
  collect(out, t, re(`${L}(?:in|within|en|dentro\\s+de)\\s+(\\d{1,3})\\s+(days?|weeks?|d[ií]as?|semanas?)${R}`), (m) => {
    const n = Number(m[1]);
    return day(plus(base, /^(w|s)/i.test(m[2] as string) ? n * 7 : n), 'in');
  });
  collect(out, t, re(`${L}${PRE}(?:next\\s+week|(?:la\\s+)?(?:pr[oó]xima\\s+semana|semana\\s+que\\s+viene|semana\\s+pr[oó]xima))${R}`), (m) => day(plus(base, 7), m[1]));

  // Weekdays by name
  collect(out, t, re(`${L}${PRE}(?:next\\s+|this\\s+|coming\\s+|pr[oó]ximo\\s+|este\\s+)?(${DAYS_EN}|${DAYS_ES}|tues|thurs?)(?:\\s+(?:que\\s+viene|pr[oó]ximo))?${PART}${R}`), (m) => day(ahead(base, weekdayOf(m[2] as string)), m[1]));
  // "Monday morning next week", "next week Friday": that day of the week after this one, which runs from Monday.
  const NW = 'next\\s+week|(?:la\\s+|de\\s+la\\s+)?(?:pr[oó]xima\\s+semana|semana\\s+que\\s+viene|semana\\s+pr[oó]xima)';
  const inNext = (w: string) => plus(base, 7 - ((base.getDay() + 6) % 7) + ((weekdayOf(w) + 6) % 7));
  collect(out, t, re(`${L}${PRE}(${DAYS_EN}|${DAYS_ES})${PART},?\\s+(?:of\\s+|de\\s+la\\s+)?(?:${NW})${R}`), (m) => day(inNext(m[2] as string), m[1], 3));
  collect(out, t, re(`${L}${PRE}(?:${NW}),?\\s+(?:on\\s+|el\\s+)?(${DAYS_EN}|${DAYS_ES})${PART}${R}`), (m) => day(inNext(m[2] as string), m[1], 3));
  // The three-letter ones are also words ("sun cream", "sat down"): only after a word that announces a day, before a time, or last.
  collect(out, t, re(`${L}${PRE}(next\\s+|this\\s+)?(sun|mon|tue|wed|thu|fri|sat)${R}`), (m) => {
    const end = m.index + m[0].length;
    const sure = !!(m[1] || m[2]) || /^(tue|thu|fri)$/i.test(m[3] as string) || atEdge(t, end) || /^\s*,?\s*(?:at\s+)?\d/i.test(t.slice(end)) || /^\s*\0/.test(t.slice(end));
    return sure ? day(ahead(base, weekdayOf(m[3] as string)), m[1]) : null;
  });

  // A day and a month by name
  const YEAR = '(?:,?\\s+(?:del?\\s+|of\\s+)?(20\\d\\d))?';
  collect(out, t, re(`${L}${PRE}${wd}(?:the\\s+)?(\\d{1,2})(?:st|nd|rd|th|º)?\\s+(?:of\\s+|de\\s+)?(${MONTH})\\.?${YEAR}${R}`), (m) => dated(monthOf(m[3] as string), Number(m[2]), m[4], m[1], 3));
  collect(out, t, re(`${L}${PRE}${wd}(${MONTH})\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?${YEAR}${R}(?![:.%]\\d)`), (m) => dated(monthOf(m[2] as string), Number(m[3]), m[4], m[1], 3));

  // "on the 5th", "el día 5": the next one. Not the 5th floor, nor the 5th time.
  collect(out, t, re(`${L}(?:(?:by|on|due|before|until)\\s+the\\s+(\\d{1,2})(?:st|nd|rd|th)(?=\\s*(?:$|[\\0,.;!?]|(?:at|for|with|from|a|de|con|para)${R}))|(?:para\\s+|antes\\s+del?\\s+|hasta\\s+)?el\\s+d[ií]a\\s+(\\d{1,2}))${R}`), (m) => {
    const d = Number(m[1] ?? m[2]);
    for (let k = 0; k < 3; k++) {
      const x = new Date(base.getFullYear(), base.getMonth() + k, d);
      if (d >= 1 && x.getDate() === d && x >= base) return day(x, 'on');
    }
    return null;
  });

  // The end of the month: its last day. Only where it announces a day, not in "end of the month report".
  const last = new Date(base.getFullYear(), base.getMonth() + 1, 0);
  collect(out, t, re(`${L}(?:(by|before|until|due|at|on)\\s+)?(?:the\\s+)?(?:end\\s+of\\s+(?:the|this)\\s+month|month[-\\s]end)${R}`), (m) => (m[1] || atEdge(t, m.index + m[0].length) ? day(last, 'by') : null));
  collect(out, t, re(`${L}(?:para\\s+|antes\\s+de\\s+|hasta\\s+)?(?:a\\s+)?(?:el\\s+)?(?:fin(?:es)?\\s+de(?:l|\\s+este)?\\s+mes)${R}`), () => day(last, 'para'));
  // 月末, 今月末, 来月末, 3月末. 先月末 and 毎月末 name no day ahead.
  collect(out, t, re(`(20\\d\\d年)?(?:(\\d{1,2}|十[一二]?|[一二三四五六七八九])|(再来|来|今|先々|先|毎))?月末${JA_TAIL}`), (m) => {
    const [, year, num, rel] = m;
    if (rel && !/来|今/.test(rel)) return null;
    if (!num) return day(new Date(base.getFullYear(), base.getMonth() + 1 + (rel === '再来' ? 2 : rel === '来' ? 1 : 0), 0), 'まで');
    const n = /\d/.test(num) ? Number(num) : num.startsWith('十') ? 10 + ' 一二'.indexOf(num[1] ?? ' ') : ' 一二三四五六七八九'.indexOf(num);
    if (n < 1 || n > 12) return null;
    const end = (y: number) => new Date(y, n, 0);
    if (year) return day(end(parseInt(year, 10)), 'まで');
    const now = end(base.getFullYear());
    const value = now >= base ? now : end(base.getFullYear() + 1);
    return gone(base, value, undefined, /まで/.test(m[0]) ? 'まで' : undefined) ? null : day(value, 'まで');
  });

  // Numbers: 2027-01-12, 2027/1/12, and month/day as written in Japan
  collect(out, t, re(`${L}${PRE}(20\\d\\d)([-/.])(\\d{1,2})\\3(\\d{1,2})${R}`), (m) => day(calendarDay(base, Number(m[4]) - 1, Number(m[5]), m[2]), m[1], 3));
  collect(out, t, re(`${L}(?<![/.\\-])${PRE}${wd}(\\d{1,2})/(\\d{1,2})(?:\\s?[(（][${DAYS_JA}][)）])?${R}(?![/.\\-]\\d)`), (m) => {
    let a = Number(m[2]);
    let b = Number(m[3]);
    const before = t.slice(0, m.index);
    const end = m.index + m[0].length;
    const paren = /[(（]/.test(m[0]);
    if (a === 24 && b === 7) return null;
    // Page 3/10, part 1/2, (1/3): counts, not days.
    if (/(?:page|part|step|chapter|version|v|p|pp|fig(?:ure)?|table|p[aá]gina|parte|paso|cap[ií]tulo|第|回)\.?\s*$/i.test(before) || (/[(（]\s*$/.test(before) && /^\s*[)）]/.test(t.slice(end)))) return null;
    // Halves, thirds and quarters are amounts unless something says it is a day.
    const share = a < b && b <= 4;
    if (share && !m[1] && !paren && !atEdge(t, end) && !/^\s*\0/.test(t.slice(end))) return null;
    if (/^\s*(?:cups?|kg|g|lb|oz|tsp|tbsp|inch|in\b|litros?|taza|tazas|kilos?|hours?|horas?)/i.test(t.slice(end))) return null;
    if (a > 12 && b <= 12) [a, b] = [b, a];
    return a >= 1 && a <= 12 ? dated(a - 1, b, undefined, m[1], 2) : null;
  });

  // Japanese
  const WD = `(?:\\s?[(（]?[${DAYS_JA}](?:曜日?)?[)）])?`;
  collect(out, t, re(`(?:(20\\d\\d)年)?(\\d{1,2})月の?(\\d{1,2})日(?!間)${WD}${JA_TAIL}`), (m) => dated(Number(m[2]) - 1, Number(m[3]), m[1], /まで/.test(m[0]) ? 'まで' : undefined, 3));
  collect(out, t, re('(明々後日|しあさって|明後日|あさって|明日|あした|今日|本日|きょう|今晩|今夜)(?:中(?=に|まで|[、,\\s]|$))?' + JA_TAIL), (m) => {
    const w = m[1] as string;
    const n = w === '明々後日' || w === 'しあさって' ? 3 : w === '明後日' || w === 'あさって' ? 2 : w === '明日' || w === 'あした' ? 1 : 0;
    return day(plus(base, n), /まで/.test(m[0]) ? 'まで' : undefined, 2);
  });
  collect(out, t, re(`(?<!\\d)(\\d{1,3})(日|週間)後${JA_TAIL}`), (m) => day(plus(base, Number(m[1]) * (m[2] === '日' ? 1 : 7)), 'in'));
  collect(out, t, re(`(今週の?|来週の?|再来週の?|次の)?([${DAYS_JA}])曜日?(?![大版])${JA_TAIL}`), (m) => {
    const w = DAYS_JA.indexOf(m[2] as string);
    const wk = m[1] ?? '';
    const pre = /まで/.test(m[0]) ? 'まで' : undefined;
    if (!wk || wk === '次の') return day(ahead(base, w), pre);
    // A week runs from Monday.
    const monday = plus(base, -((base.getDay() + 6) % 7) + (wk.startsWith('再') ? 14 : wk.startsWith('来') ? 7 : 0));
    return day(plus(monday, (w + 6) % 7), pre, 2);
  });
  // 来月の5日, 今月20日. 先月の5日 is about the past.
  collect(out, t, re(`(再来|来|今)月の?(\\d{1,2})日(?!間|後|前|目)${WD}${JA_TAIL}`), (m) => {
    const x = new Date(base.getFullYear(), base.getMonth() + (m[1] === '再来' ? 2 : m[1] === '来' ? 1 : 0), Number(m[2]));
    return x.getDate() === Number(m[2]) && x >= base ? day(x, /まで/.test(m[0]) ? 'まで' : undefined, 3) : null;
  });
  // 28日に, 28日14:30, 28日でお願いします: a day of this month or the next. One of several is not picked, and 3日で is how long.
  const bare = [...t.matchAll(/(?<![\d月]|[先今来\d]月の)\d{1,2}日(?!間|後|前|目)/gu)];
  if (bare.length === 1) collect(out, t, re(`(?<![\\d月]|[先今来\\d]月の)(\\d{1,2})日(?:に(?!わた)|までに|まで|(?=でお願い|\\s*\\0|\\s*\\d{1,2}[:：時]))`), (m) => {
    for (let k = 0; k < 3; k++) { const x = new Date(base.getFullYear(), base.getMonth() + k, Number(m[1])); if (Number(m[1]) >= 1 && x.getDate() === Number(m[1]) && x >= base) return day(x, 'まで'); }
    return null;
  });
  collect(out, t, re(`(再?来週)(?!の?[${DAYS_JA}]曜)${JA_TAIL}`), (m) => day(plus(base, m[1] === '来週' ? 7 : 14), /まで/.test(m[0]) ? 'まで' : undefined));

  // From one day to another: "jan 5-7", "from jan 3 to jan 5", "del 5 al 7 de enero", 1月5日〜7日. The card is for its first
  // day, or for today once it has begun, and the title keeps both days, since the last one is written nowhere else.
  const from = out.length;
  const span = (m1: number, d1: number, m2: number, d2: number, y?: string) => {
    if (m1 < 0 || m1 > 11 || m2 < 0 || m2 > 11 || (m1 === m2 && d2 <= d1)) return null;
    const end = calendarDay(base, m2, d2, y);
    if (!end || gone(base, end, y, undefined)) return null;
    const start = new Date(end.getFullYear() - (m1 > m2 ? 1 : 0), m1, d1);
    if (start.getDate() !== d1 || end.getTime() - start.getTime() > 120 * 86_400_000) return null;
    return { value: end >= base && start < base ? base : start, rank: 8, keep: true };
  };
  const TO = '\\s*(?:-|–|—|~|〜|～|から|(?<=\\s)(?:to|until|till|through|al?|hasta(?:\\s+el)?)(?=\\s))\\s*';
  const FROM = '(?:(?:from|del?|desde(?:\\s+el)?)\\s+(?:the\\s+)?)?';
  const D = '(\\d{1,2})(?:st|nd|rd|th|º)?';
  const NOT_HOUR = '(?!\\s*(?:[ap]\\.?m(?!\\p{L})|[:：時]|[/.\\-]\\d))';
  collect(out, t, re(`${L}${FROM}${wd}(${MONTH})\\.?\\s+${D}${TO}${wd}(?:(${MONTH})\\.?\\s+)?${D}${YEAR}${R}${NOT_HOUR}`), (m) => span(monthOf(m[1] as string), Number(m[2]), monthOf((m[3] ?? m[1]) as string), Number(m[4]), m[5]));
  collect(out, t, re(`${L}(?<![/.\\-])${FROM}${wd}${D}(?:\\s+(?:de\\s+|of\\s+)?(${MONTH})\\.?)?${TO}${wd}${D}\\s+(?:de\\s+|of\\s+)?(${MONTH})\\.?${YEAR}${R}`), (m) => span(monthOf((m[2] ?? m[4]) as string), Number(m[1]), monthOf(m[4] as string), Number(m[3]), m[5]));
  collect(out, t, re(`${L}(?<![/.\\-])${FROM}(\\d{1,2})/(\\d{1,2})${TO}(\\d{1,2})/(\\d{1,2})${R}${NOT_HOUR}(?!\\s*(?:cups?|kg|g|lb|oz|tsp|tbsp|tazas?|kilos?|litros?)${R})`), (m) => {
    const [a, b, c, d] = m.slice(1, 5).map(Number) as [number, number, number, number];
    // 1/2 - 3/4 are amounts.
    return b <= 4 && d <= 4 && a < b && c < d ? null : span(a - 1, b, c - 1, d);
  });
  collect(out, t, re(`(?:(20\\d\\d)年)?(\\d{1,2})月(\\d{1,2})日${WD}${TO}(?:(?:(20\\d\\d)年)?(\\d{1,2})月)?(\\d{1,2})日(?!間|後|前|目)${WD}(?:まで(?!に))?`), (m) => span(Number(m[2]) - 1, Number(m[3]), Number(m[5] ?? m[2]) - 1, Number(m[6]), m[4] ?? (m[5] && Number(m[5]) < Number(m[2]) && m[1] ? String(Number(m[1]) + 1) : m[1])));
  const spans = out.slice(from);
  // A day inside a stretch is no day of its own, or turning the stretch off would leave half of it.
  return out.filter((f) => !DENIED.test(t.slice(0, f.start)) && (spans.includes(f) || !spans.some((s) => f.start < s.end && f.end > s.start)));
}

/* ---------- hours ---------- */

interface Hours { start: number; end?: number }
type Half = 'am' | 'pm' | undefined;

const HALF = `(?:\\s?([ap])\\.?m\\.?(?!\\p{L})|\\s+(?:de|por|in|a)\\s+(?:la|the)\\s+(ma[nñ]ana|tarde|noche|morning|afternoon|evening)|\\s+at\\s+(night))`;
function halfOf(...g: (string | undefined)[]): Half {
  const w = g.find(Boolean);
  if (!w) return undefined;
  return /^(a|m)/i.test(w) ? 'am' : 'pm';
}
/** Minutes of the day. A bare hour from one to six is the afternoon: nobody writes "at 3" for the night. */
function clock(h: number, m: number, half: Half, bare = false): number | null {
  if (m > 59 || h > 24) return null;
  if (half) { if (h > 12) return h * 60 + m; return ((h % 12) + (half === 'pm' ? 12 : 0)) * 60 + m; }
  if (h === 24) return m === 0 ? 0 : null;
  return (bare && h >= 1 && h <= 6 ? h + 12 : h) * 60 + m;
}
const JA_CLOCK = '(午前|午後|朝|(?<!今)夜|夕方)?の?(\\d{1,2})(?:時(?!間)(?:(半)|(\\d{1,2})分)?|[:：](\\d{2}))';
function jaClock(g: (string | undefined)[], half: Half): { min: number | null; half: Half } {
  const h: Half = g[0] ? (/午前|朝/.test(g[0]) ? 'am' : 'pm') : half;
  return { min: clock(Number(g[1]), g[2] ? 30 : Number(g[3] ?? g[4] ?? 0), h, !g[4]), half: h };
}

const WORDS = ['one|una', 'two|dos', 'three|tres', 'four|cuatro', 'five|cinco', 'six|seis', 'seven|siete', 'eight|ocho', 'nine|nueve', 'ten|diez', 'eleven|once', 'twelve|doce'];
const HOUR = `\\d{1,2}|${WORDS.join('|')}`;
const hourOf = (w: string): number => (/^\d+$/.test(w) ? Number(w) : WORDS.findIndex((x) => x.split('|').includes(w.toLowerCase())) + 1);

/** `now` is given when no day is named: "in 2 hours" counts from this moment. */
function findTimes(t: string, now?: Date): Found<Hours>[] {
  const out: Found<Hours>[] = [];
  const pre = '(?:(?:from|at|by|between|de|desde|entre|a)\\s+(?:las?\\s+)?|@\\s?)?';
  const N = '(\\d{1,2})(?:[:.h](\\d{2}))?';

  // Stretches: 15:00-16:30, 3 to 4pm, de 3 a 4 de la tarde
  collect(out, t, re(`${L}${pre}${N}(h?)${HALF}?\\s*(-|–|—|~|〜|to|until|till|and|a|hasta|y)\\s*(?:las?\\s+)?${N}(h(?:rs|oras)?)?${HALF}?${R}`), (m) => {
    const [, h1, m1, u1, a1, a2, a3, sep, h2, m2, u2, b1, b2, b3] = m;
    const ha = halfOf(a1, a2, a3);
    const hb = halfOf(b1, b2, b3);
    const colon = (s: string | undefined, h: string | undefined) => s !== undefined && new RegExp(`${h}[:h]${s}`).test(m[0]);
    // Two plain numbers are a score or a count. One of them has to look like a clock.
    if (!ha && !hb && !u1 && !u2 && !colon(m1, h1) && !colon(m2, h2)) return null;
    // "el domingo 4 a las 9" is a day and an hour; a stretch is "de 4 a 9" or "de las 4 a las 9".
    if (/^a$/i.test(sep as string) && /\sa\s+las?\s/i.test(m[0]) && !/^(de|desde)/i.test(m[0])) return null;
    if (/^(and|y)$/i.test(sep as string) && !/^(between|entre)/i.test(m[0])) return null;
    // "de 3 a 4:30", "2-3:30": with no half said and a first hour that is a bare small number, it is the afternoon.
    const loose = !ha && !hb && m1 === undefined && !u1 && Number(h1) >= 1 && Number(h1) <= 6;
    let end = clock(Number(h2), Number(m2 ?? 0), hb ?? (ha && Number(h2) <= 12 ? ha : undefined));
    let start = clock(Number(h1), Number(m1 ?? 0), ha ?? (hb && Number(h1) <= 12 ? hb : undefined), loose);
    if (start === null || end === null) return null;
    if (loose && end < start && end + 720 > start) end += 720;
    if (start === end) return null;
    // "11 to 1pm" and "11am to 1": the half said once belongs to the other side when the hours would run backwards.
    if (!ha && hb && start > end && start >= 720) start -= 720;
    let to = end;
    if (ha && !hb && to < start && to < 720) to += 720;
    return { value: { start, end: to }, rank: 6 };
  });
  collect(out, t, re(`${JA_CLOCK}\\s?(?:から|[-–—~〜～])\\s?${JA_CLOCK}(?:までに|まで|[にの])?`), (m) => {
    const a = jaClock(m.slice(1, 6), undefined);
    const b = jaClock(m.slice(6, 11), a.half);
    if (a.min === null || b.min === null || a.min === b.min) return null;
    // 午前11時から1時 ends after noon.
    const end = b.min < a.min && b.min + 720 > a.min && b.min < 720 ? b.min + 720 : b.min;
    return { value: { start: a.min, end }, rank: 6 };
  });

  // Two plain hours after "from" are a stretch, unless they count something: "from 3 to 5 people"
  collect(out, t, re(`${L}(?:from|between|de|entre)\\s+(?:las?\\s+)?(\\d{1,2})\\s+(?:to|until|till|and|a|hasta|y)\\s+(?:las?\\s+)?(\\d{1,2})(?=\\s*(?:$|[\\0,;!?]|\\.(?!\\d)|(?:on|at|in|with|today|tomorrow|tonight|this|next|en|con|hoy|ma[nñ]ana|el)${R}))`), (m) => {
    const a = Number(m[1]);
    const b = Number(m[2]);
    const start = a >= 1 ? clock(a, 0, undefined, true) : null;
    let end = b >= 1 ? clock(b, 0, undefined) : null;
    if (start === null || end === null) return null;
    if (end <= start && b <= 12) end += 720;
    // Nine hours or more between two plain numbers is a scale: "from 1 to 10".
    return end > start && end <= 1440 && end - start < 540 ? { value: { start, end: end % 1440 }, rank: 5 } : null;
  });
  // half past 2, quarter to nine
  collect(out, t, re(`${L}(?:(?:at|by|before|around)\\s+)?(?:(half)|(?:a\\s+)?quarter)\\s+(past|to)\\s+(${HOUR})${HALF}?${R}(?![:.]\\d)`), (m) => {
    if (m[1] && /to/i.test(m[2] as string)) return null;
    const h = clock(hourOf(m[3] as string), 0, halfOf(m[4], m[5], m[6]), true);
    return h === null ? null : { value: { start: (h + (m[1] ? 30 : /past/i.test(m[2] as string) ? 15 : -15) + 1440) % 1440 }, rank: 5 };
  });
  // in 20 minutes, en media hora, 2時間後
  if (now) {
    const after = (n: number) => (n >= 1 && n <= 720 ? { value: { start: (now.getHours() * 60 + now.getMinutes() + Math.round(n)) % 1440 }, rank: 3 } : null);
    collect(out, t, re(`${L}(?:in|en|dentro\\s+de)\\s+(?:(half\\s+an\\s+hour|media\\s+hora)|(an\\s+hour\\s+and\\s+a\\s+half|una\\s+hora\\s+y\\s+media)|(an?|\\d{1,3}|${WORDS.join('|')})\\s+(min(?:ute|uto)?s?|h(?:ou)?rs?|horas?))${R}`), (m) => {
      if (m[1]) return after(30);
      if (m[2]) return after(90);
      return after((/^an?$/i.test(m[3] as string) ? 1 : hourOf(m[3] as string)) * (/^h/i.test(m[4] as string) ? 60 : 1));
    });
    collect(out, t, re('(?<!\\d)(\\d{1,3})(時間|分)後に?[、,]?'), (m) => after(Number(m[1]) * (m[2] === '分' ? 1 : 60)));
  }

  // One hour
  const at = '(?:(at|by|before|a|para|antes\\s+de|desde|from|around)\\s+(?:las?\\s+)?|@\\s?)?';
  const one = (h: string | undefined, m: string | undefined, half: Half, rank: number, bare = false) => {
    const start = clock(Number(h), Number(m ?? 0), half, bare);
    return start === null ? null : { value: { start }, rank };
  };
  collect(out, t, re(`${L}${at}(\\d{1,2})(?:[:.](\\d{2}))?${HALF}`), (m) => one(m[2], m[3], halfOf(m[4], m[5], m[6]), m[1] ? 5 : 4));
  collect(out, t, re(`${L}${at}([01]?\\d|2[0-4])[:：]([0-5]\\d)(?:\\s?(?:h(?:rs)?|に))?${R}`), (m) => one(m[2], m[3], undefined, m[1] ? 5 : 4, !!m[1] && (m[2] as string).length === 1));
  collect(out, t, re(`${L}(?:(at|a\\s+las?|para\\s+las?)\\s+)?([01]?\\d|2[0-3])h([0-5]\\d)?${R}`), (m) => (m[3] || m[1] ? one(m[2], m[3], undefined, 4) : null));
  // Spanish hours in words around the number: a las 3 y media, a las 5 menos cuarto
  collect(out, t, re(`${L}(?:a|para|desde|antes\\s+de)\\s+las?\\s+(\\d{1,2})(?:\\s+(y\\s+media|y\\s+cuarto|menos\\s+cuarto))?${HALF}?${R}(?![:.h/]\\d)`), (m) => {
    const off = !m[2] ? 0 : /media/i.test(m[2]) ? 30 : /menos/i.test(m[2]) ? -15 : 15;
    const start = clock(Number(m[1]), 0, halfOf(m[3], m[4], m[5]), true);
    return start === null ? null : { value: { start: (start + off + 1440) % 1440 }, rank: 5 };
  });
  collect(out, t, re(`${L}(?:at|by)\\s+(\\d{1,2})\\.([0-5]\\d)${R}`), (m) => one(m[1], m[2], undefined, 4, true));
  // "at 3", only when nothing it could be counting follows
  collect(out, t, re(`${L}at\\s+(\\d{1,2})(?=\\s*(?:$|[\\0,.;!?)]|(?:with|in|on|for|about|and|to|by|tomorrow|today|tonight)${R}))(?![:.]\\d)`), (m) => one(m[1], undefined, undefined, 3, true));
  // "tomorrow at 9 dentist": right after a day it is the hour, whatever follows, unless it plainly counts something.
  const DAY = `(?:today|tonight|tomorrow|tmrw|next\\s+week|${DAYS_EN}|tues?|wed|thurs?|fri|sat|sun|mon|(?:${MONTH})\\.?\\s+\\d{1,2}(?:st|nd|rd|th)?|\\d{1,2}(?:st|nd|rd|th)?\\s+(?:of\\s+)?(?:${MONTH})|the\\s+\\d{1,2}(?:st|nd|rd|th)|\\d{1,2}/\\d{1,2}|20\\d\\d-\\d\\d-\\d\\d)`;
  collect(out, t, re(`(?<=${L}${DAY}${PART},?\\s+)at\\s+(\\d{1,2})${R}(?!\\s*%|[:.,/-]\\d|\\s+(?:different|other|of|or|more|places|locations|shops|stores|sites|banks|schools|percent|people|euros?|dollars?|yen|km|degrees)${R})`), (m) => one(m[1], undefined, undefined, 3, true));
  collect(out, t, re(`${L}(?:at\\s+)?(noon|midnight)${R}|${L}(?:al?\\s+)?(mediod[ií]a|medianoche)${R}|(正午)に?`), (m) => ({ value: { start: /night|noche/i.test(m[0]) ? 0 : 720 }, rank: 3 }));
  collect(out, t, re(`${JA_CLOCK}(?:までに|まで|から|[にの])?`), (m) => {
    // 15:00 with no 時 and no 午後 is the plain form above.
    if (m[5] && !m[1]) return null;
    const a = jaClock(m.slice(1, 6), undefined);
    return a.min === null ? null : { value: { start: a.min }, rank: 4 };
  });
  return out.filter((f) => !DENIED.test(t.slice(0, f.start)));
}

function findDurations(t: string): Found<number>[] {
  const out: Found<number>[] = [];
  const mins = (n: number) => (n >= 5 && n <= 720 ? { value: Math.round(n), rank: 1 } : null);
  const num = (s: string | undefined) => Number((s ?? '').replace(',', '.'));
  const FOR = `${L}(?:for|por|durante)\\s+`;
  collect(out, t, re(`${FOR}(\\d{1,3})\\s?(?:min(?:ute)?s?|minutos?|m)${R}`), (m) => mins(num(m[1])));
  collect(out, t, re(`${FOR}(\\d{1,2}(?:[.,]\\d)?)\\s?(?:h|hrs?|hours?|horas?)(?:\\s?(?:and\\s+|y\\s+)?(\\d{1,2})\\s?(?:m|min(?:ute|uto)?s?)?|\\s+(y\\s+media|and\\s+a\\s+half))?${R}`), (m) => mins(num(m[1]) * 60 + (m[3] ? 30 : num(m[2]))));
  collect(out, t, re(`${FOR}(?:(half\\s+an\\s+hour|media\\s+hora)|(an\\s+hour\\s+and\\s+a\\s+half|una?\\s+hora\\s+y\\s+media)|(?:an|one|una)\\s+(?:hour|hora))${R}`), (m) => mins(m[1] ? 30 : m[2] ? 90 : 60));
  collect(out, t, re('(?<!\\d)(\\d{1,2})時間(?:(半)|(\\d{1,2})分)?(?!後|前)|(?<!\\d)(\\d{1,3})分間'), (m) => mins(m[4] ? num(m[4]) : num(m[1]) * 60 + (m[2] ? 30 : num(m[3]))));
  return out;
}

/* ---------- places ---------- */

/** Kinds of place that can be written without a capital. */
const SPOTS = 'lab|laboratory|home|office|library|gym|dojo|station|campus|clinic|dentist|hospital|bank|post\\s+office|supermarket|cafeteria|airport|city\\s+hall|ward\\s+office|classroom|school|university|pharmacy|restaurant|park'
  + '|laboratorio|casa|oficina|biblioteca|gimnasio|estaci[oó]n|cl[ií]nica|dentista|banco|correos?|supermercado|aeropuerto|ayuntamiento|universidad|escuela|farmacia|restaurante|parque|consultorio';
const CITIES = 'kyoto|kioto|uji|osaka|tokyo|tokio|nara|kobe|otsu|nagoya|katsura|yoshida|gion|arashiyama|fushimi|umeda|namba|shiga|hiroshima|yokohama';
/** What may follow a place in a sentence. Anything else means the name was the start of something longer. */
const AFTER = '(?![\\p{L}\\p{N}])(?=\\s*(?:$|[\\0\\n,;.!?()]|(?:with|for|to|about|and|by|from|before|after|on|or|if|then|con|para|sobre|y|desde|antes|despu[eé]s|a|o|si|' + DAYS_EN + '|' + DAYS_ES + ')(?![\\p{L}])))';
/** The same where capitals can be told apart: "Glass and Ceramics" is one name, not a place and something else. */
const AFTER_NAME = AFTER.replace('|and|', '|and(?!\\s+\\p{Lu})|').replace('|y|', '|y(?!\\s+\\p{Lu})|');
const NOT_AT = /(?:look(?:ing|s|ed)?|laugh(?:ing)?|good|bad|better|great|stare|glance|shout|angry|aim(?:ing)?|point(?:ing)?|work(?:ing)?|arrive)\s+$/i;

function findPlaces(t: string, known: readonly string[]): Found<string>[] {
  const out: Found<string>[] = [];
  const clean = (s: string) => s.replace(/^["“「']|["”」']$/g, '').replace(/\s+/g, ' ').trim();
  const hit = (s: string, rank: number) => { const value = clean(s); return value && value.length <= 80 ? { value, rank } : null; };
  // Names already on his cards, longest first
  const names = [...new Set(known.map((p) => p.trim()).filter((p) => p.length >= 2 && !/^https?:/i.test(p)))].sort((a, b) => b.length - a.length).slice(0, 80)
    .map((p) => p.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&').replace(/\s+/g, '\\s+'));
  if (names.length) collect(out, t, re(`${L}(?:at\\s+(?:the\\s+)?|en\\s+(?:el\\s+|la\\s+)?|[@＠]\\s?)(${names.join('|')})${R}`), (m) => hit(m[1] as string, 5));
  // @ is said on purpose: quoted, a run of capitals, or one word. Not the one inside a mail address.
  collect(out, t, re('(?<![\\p{L}\\p{N}._])[@＠]\\s?(?!nexo(?!\\p{L}))(["“「][^"”」\\0]{2,60}["”」]|[\\p{L}\\p{N}][^\\s,;、。\\0]*)'), (m) => {
    const word = m[1] as string;
    return /^\d+$/.test(word) ? null : hit(word, 3);
  });
  const CAP = "\\p{Lu}[\\p{L}\\p{N}'’&.\\-]*";
  const RUN = `${CAP}(?:\\s+(?:(?:de|del|la|of|the|no)\\s+)*(?:${CAP}|\\d{1,4}))*(?:\\s+(?:${SPOTS}|hall|building|room|floor|cafe)(?:\\s+\\d{1,4})?(?!\\p{L}))?`;
  const cap = (rx: string, rank: number, ok: (name: string, before: string) => boolean) => collect(out, t, new RegExp(rx, 'gu'), (m) => {
    const name = m[1] as string;
    return ok(name, t.slice(0, m.index)) ? hit(name, rank) : null;
  });
  cap(`${L}[@＠]\\s?(${RUN})(?![\\p{L}\\p{N}])`, 4, () => true);
  cap(`${L}[Aa]t\\s+(?:the\\s+)?(${RUN})${AFTER_NAME}`, 2, (n, b) => !NOT_AT.test(b) && !/^(?:AM|PM|Once|Least|Last|First|Night)$/i.test(n));
  // "en" is also in, on and by. Only a name that says what it is, or a city, is a place.
  const sure = new RegExp(`(?<!\\p{L})(?:${SPOTS}|${CITIES}|hotel|caf[eé]|bar|museo|plaza|centro|hall|building|edificio|sala)(?!\\p{L})`, 'iu');
  cap(`${L}[Ee]n\\s+(?:(?:el|la)\\s+)?(${RUN})${AFTER_NAME}`, 2, (n) => sure.test(n));
  const the = '(?:(?:the|my|el|la|mi)\\s+)?';
  collect(out, t, re(`${L}(?:at|en)\\s+${the}((?:(?:${CITIES})\\s+)?(?:${SPOTS}|${CITIES})(?:\\s+\\d{1,3})?)${R}${AFTER}`), (m) => (/^en/i.test(m[0]) && /^(?:home|office|park)$/i.test(m[1] as string) ? null : hit(m[1] as string, 1)));
  // Japanese: a name that ends in what it is, followed by で
  collect(out, t, re('([\\p{Script=Han}\\p{Script=Katakana}ーA-Za-z0-9]{0,14}(?:駅|大学|病院|図書館|研究室|道場|銀行|市役所|区役所|郵便局|空港|ホテル|キャンパス|センター|公園|歯科|クリニック|カフェ|レストラン|会議室|教室|号館|自宅))(?:にて|で)(?![すしあはき])、?'), (m) => hit(m[1] as string, 3));
  return out;
}

/* ---------- how soon, and for whom ---------- */

function findPrio(t: string): Found<Prio>[] {
  const out: Found<Prio>[] = [];
  collect(out, t, re('(?<![\\p{L}\\p{N}!])!([1-3])(?![\\p{L}\\p{N}])'), (m) => ({ value: (['high', 'normal', 'low'] as const)[Number(m[1]) - 1] as Prio, rank: 5 }));
  const edge = (m: RegExpExecArray): boolean => {
    const rest = t.slice(m.index + m[0].length);
    return !/[\p{L}\p{N}]/u.test(t.slice(0, m.index)) ? !/^\s+(?:care|cares|room|clinic)/i.test(rest) : atEdge(t, m.index + m[0].length);
  };
  collect(out, t, re(`${L}(?:not\\s+urgent|no\\s+(?:es\\s+)?urgente|no\\s+rush|sin\\s+prisa|low\\s+priority|prioridad\\s+baja|whenever)${R}|急ぎではない|急がない`), (m) => (edge(m) ? { value: 'low', rank: 4 } : null));
  collect(out, t, re(`${L}(?:very\\s+urgent|muy\\s+urgente|urgente?|asap|high\\s+priority|prioridad\\s+alta)${R}[:!]?|至急|大至急|緊急`), (m) => (edge(m) ? { value: 'high', rank: 3 } : null));
  return out;
}

function findWho(t: string): Found<'nexo'>[] {
  const out: Found<'nexo'>[] = [];
  // At either end it says who the card is for; in the middle it is part of what he is saying.
  collect(out, t, re(`${L}(?:(?:for|para)\\s+nexo|@nexo)${R}[:,]?`), (m) => (!/[\p{L}\p{N}]/u.test(t.slice(0, m.index)) || atEdge(t, m.index + m[0].length) ? { value: 'nexo', rank: 1 } : null));
  return out;
}

/* ---------- together ---------- */

/** The day and hour as a card stores them. With no day an hour well past is tomorrow's; one just gone is still today. */
export function dueOf(date: string | null, time: string | null, now: Date): string | null {
  if (!date && !time) return null;
  if (!time) return date;
  const [h = 0, m = 0] = time.split(':').map(Number);
  let d = date ? new Date(`${date}T12:00:00`) : now;
  if (!date && h * 60 + m < now.getHours() * 60 + now.getMinutes() - 60) d = plus(now, 1);
  return atTime(d, h, m);
}

export function parseQuickAdd(text: string, now: Date, opts: ParseOptions = {}): Parsed {
  const off = new Set(opts.off ?? []);
  const offPlaces = [...off].filter((k) => k.startsWith('place:'));
  let t = text.slice(0, READ_MAX);
  // A piece cut by the limit is not read.
  if (text.length > READ_MAX) t = t.replace(/\S*$/, '');
  const tokens: Token[] = [];
  const inTitle = new Set<Token>();
  const take = <V,>(kind: Kind, found: Found<V>[], near?: number): V | null => {
    const best = found
      .filter((f) => {
        const words = t.slice(f.start, f.end);
        if (words.includes('\0') || !words.trim()) return false;
        const key = tokenKey(kind, words);
        // A place turned off stays off while its name is still being typed.
        return !off.has(key) && !(kind === 'place' && offPlaces.some((k) => key.startsWith(k)));
      })
      .sort((a, b) => b.rank - a.rank || (near === undefined ? 0 : Math.abs(a.start - near) - Math.abs(b.start - near)) || (b.end - b.start) - (a.end - a.start) || a.start - b.start)[0];
    if (!best) return null;
    const token: Token = { start: best.start, end: best.end, kind };
    tokens.push(token);
    if (best.keep) inTitle.add(token);
    // Taken words are blanked, so nothing found later can reach across them.
    t = t.slice(0, best.start) + '\0'.repeat(best.end - best.start) + t.slice(best.end);
    return best.value;
  };

  // Two days in one sentence have an hour each: the hour is the one said next to the day that is taken.
  const dates = findDates(t, now).sort((a, b) => b.rank - a.rank || (b.end - b.start) - (a.end - a.start) || a.start - b.start);
  const other = new Set(dates.map((d) => d.value.getTime())).size > 1;
  const hours = take('time', findTimes(t, dates.length ? undefined : now), other ? dates[0]?.end : undefined);
  const day = take('date', findDates(t, now));
  // "tonight at 8", "今夜8時": the evening, whatever half the hour alone would mean.
  let start = hours?.start ?? null;
  const dayWords = tokens.filter((k) => k.kind === 'date').map((k) => text.slice(k.start, k.end)).join('');
  const hourWords = tokens.filter((k) => k.kind === 'time').map((k) => text.slice(k.start, k.end)).join('');
  const night = /tonight|esta\s+(?:noche|tarde)|今晩|今夜/i.test(dayWords) && !/a\.?m|午前|朝/i.test(hourWords);
  let end = hours?.end ?? null;
  const later = /afternoon|evening|night|tarde|noche/i.test(dayWords) && !/a\.?m|:/i.test(hourWords.replace(/^\D*[1-9]:/, ''));
  const early = /morning|(?:por|en|a)\s+la\s+ma[nñ]ana|esta\s+ma[nñ]ana/i.test(dayWords) && !/p\.?m|1[3-9]|2\d|tarde|noche/i.test(hourWords);
  if (early && start !== null && start >= 780 && start < 1140) { start -= 720; if (end !== null && end >= 780) end -= 720; }
  // "tonight 00:30", "esta noche a la 1": the night runs on into the next day.
  const small = /tonight|esta\s+noche|今晩|今夜/i.test(dayWords) && start !== null
    && (start < 300 || (end === null && start >= 780 && start < 1020 && !/p\.?m|午後|1[3-6]|tarde/i.test(hourWords)));
  if (small && start !== null && start >= 780) start -= 720;
  if (!small && (night || later) && start !== null && start >= 60 && start < 720) { start += 720; if (end !== null && end < 720) end += 720; }
  if (start !== null && end === null) {
    const long = take('dur', findDurations(t));
    if (long !== null) end = (start + long) % 1440;
  }
  const place = take('place', findPlaces(t, opts.places ?? []));
  const prio = take('prio', findPrio(t));
  const who = take('who', findWho(t));
  tokens.sort((a, b) => a.start - b.start);

  let title = '';
  let at = 0;
  const cut = tokens.filter((k) => !inTitle.has(k));
  for (const k of cut) { title += text.slice(at, k.start); at = k.end; }
  title = (title + text.slice(at)).replace(/\s+/g, ' ').trim();
  // The comma or dash that joined a piece to the rest goes with it.
  if (cut.length) title = title.replace(/^[\s,、;:–—-]+(?=\S)|[\s,、;:–—-]+$/gu, '').replace(/\s+([,;.!?])/g, '$1').replace(/\(\s*\)|（\s*）/g, '').trim();
  // A card needs a name: with nothing but a day in it, the words are the name.
  if (!/[\p{L}\p{N}\p{S}]/u.test(title)) title = text.replace(/\s+/g, ' ').trim();

  const date = day ? ymd(small && now.getHours() >= 5 ? plus(day, 1) : day) : null;
  const time = start === null ? null : hm(start);
  return { title, date, time, end: end === null || end === start ? null : hm(end), place, prio, who, due: dueOf(date, time, now), tokens };
}

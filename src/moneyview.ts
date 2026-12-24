import { allocMonth, jstMonth, setAsideMonth, summarise } from './money';
import type { Alloc, Receipt } from './types';

/**
 * The figures of the Money overview. Pure, in whole yen, and each one comes with the entries it was added up from, so a tap can
 * show them. The set-aside list and the receipts are never added together: a grocery receipt is usually paid out of a set-aside line.
 */

const DAY = 86_400_000;
const JST = 9 * 3_600_000;

/** Whole yen. Anything that is not a number counts as nothing. */
export const whole = (n: unknown): number => (typeof n === 'number' && Number.isFinite(n) ? Math.round(n) : 0);
const sum = (xs: { amount: number }[]) => xs.reduce((s, x) => s + whole(x.amount), 0);

/** The day in Japan, YYYY-MM-DD, or '' when the stamp cannot be read. */
export function jstDay(t: string | number | Date): string {
  const ms = t instanceof Date ? t.getTime() : typeof t === 'number' ? t : Date.parse(t);
  return Number.isFinite(ms) ? new Date(ms + JST).toISOString().slice(0, 10) : '';
}
const dayMs = (day: string) => Date.parse(`${day}T00:00:00Z`);
export const daysBetween = (a: string, b: string): number => Math.round((dayMs(b) - dayMs(a)) / DAY);
export const addDays = (day: string, n: number): string => new Date(dayMs(day) + n * DAY).toISOString().slice(0, 10);
export function addMonths(month: string, n: number): string {
  const [y, m] = month.split('-').map(Number) as [number, number];
  return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7);
}
export const monthLength = (month: string): number => daysBetween(`${month}-01`, `${addMonths(month, 1)}-01`);

const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const monthName = (month: string): string => MON[Number(month.slice(5, 7)) - 1] ?? month;
/** "26 Jan", or "Tue 26 Jan" with the weekday. */
export function dayName(day: string, weekday = false): string {
  if (!day) return 'no date';
  return `${weekday ? `${WD[new Date(dayMs(day)).getUTCDay()]} ` : ''}${Number(day.slice(8, 10))} ${monthName(day)}`;
}

/** What he typed as the money he has, on this phone only. `open` is the lines not yet ticked at that moment. */
export interface Have { amount: number; at: number; open: string[] }

export function parseHave(raw: string | null): Have | null {
  try {
    const h = JSON.parse(raw ?? '') as Partial<Have>;
    return Number.isInteger(h.amount) && (h.amount as number) >= 0 && Number.isFinite(h.at) && Array.isArray(h.open) ? { amount: h.amount as number, at: h.at as number, open: h.open.map(String) } : null;
  } catch { return null; }
}

export interface UntilPayday {
  /** The month of the set-aside list these figures use. */
  month: string;
  /** The first day that is no longer counted: the payday, or the first of the next month when no payday is on file. */
  end: string;
  payday: boolean;
  /** The last payday on file, when there is a file and it has run out. */
  lastKnown: string | null;
  days: number;
  toPay: { lines: Alloc[]; sum: number };
  /** Lines of the list before this one that were never ticked. Shown, never counted. */
  older: { month: string; lines: Alloc[]; sum: number } | null;
  /** Present only when an amount was typed and it still belongs to this pay period. */
  money: null | { have: number; at: number; paidSince: { lines: Alloc[]; sum: number }; left: number; perDay: number | null; receiptsSince: { rows: Receipt[]; sum: number } };
  /** An amount was typed for an earlier pay period, so it is not used. */
  expired: boolean;
}

export function untilPayday(now: Date, allocations: Alloc[], receipts: Receipt[], paydays: readonly string[] | undefined, have: Have | null): UntilPayday {
  const today = jstDay(now);
  const month = setAsideMonth(now, paydays);
  const next = (paydays ?? []).find((p) => p.startsWith(month) && p > today);
  const end = next ?? `${addMonths(month, 1)}-01`;
  const last = [...(paydays ?? [])].sort().pop() ?? null;
  const lines = summarise(allocations, month).lines;
  const open = lines.filter((a) => !a.done);
  const before = [...new Set(allocations.map(allocMonth).filter((m) => m && m < month))].sort().pop();
  const olderLines = before ? summarise(allocations, before).lines.filter((a) => !a.done) : [];
  const days = Math.max(1, daysBetween(today, end));
  const toPay = { lines: open, sum: sum(open) };

  const typedDay = have ? jstDay(have.at) : '';
  const expired = !!have && (setAsideMonth(new Date(have.at), paydays) !== month || (paydays ?? []).some((p) => typedDay < p && p <= today));
  let money: UntilPayday['money'] = null;
  if (have && !expired) {
    // Ticked after the amount was typed: that money has gone out of it. A line both added and ticked since counts too.
    const paid = lines.filter((a) => a.done && (have.open.includes(a.id) || (a.ts ? Date.parse(a.ts) > have.at : false)));
    const left = have.amount - toPay.sum - sum(paid);
    const since = receipts.filter((r) => Date.parse(r.ts) > have.at);
    money = { have: have.amount, at: have.at, paidSince: { lines: paid, sum: sum(paid) }, left, perDay: left > 0 ? Math.floor(left / days) : null, receiptsSince: { rows: since, sum: sum(since) } };
  }
  return { month, end, payday: !!next, lastKnown: !next && last ? last : null, days, toPay, older: before && olderLines.length ? { month: before, lines: olderLines, sum: sum(olderLines) } : null, money, expired };
}

export interface CatRow { cat: string; now: number; before: number; nowRows: Receipt[]; beforeRows: Receipt[] }
export interface MonthSpend {
  month: string; previous: string;
  /** The last day counted in each month: today, and the same day of last month or its last day when it is shorter. */
  to: string; previousTo: string;
  now: { sum: number; rows: Receipt[] }; before: { sum: number; rows: Receipt[] };
  cats: CatRow[];
  /** First receipt on record when it is later than the start of last month, so last month is not complete. */
  startsOn: string | null;
  undated: number;
}

/** This month's receipts up to today, against last month's up to the same day. */
export function monthSpend(now: Date, receipts: Receipt[]): MonthSpend {
  const to = jstDay(now), month = to.slice(0, 7), previous = addMonths(month, -1);
  const previousTo = `${previous}-${String(Math.min(Number(to.slice(8)), monthLength(previous))).padStart(2, '0')}`;
  const within = (from: string, until: string) => receipts.filter((r) => { const d = jstDay(r.ts); return d >= from && d <= until; });
  const a = within(`${month}-01`, to), b = within(`${previous}-01`, previousTo);
  const cat = (r: Receipt) => r.cat || 'other';
  const cats = [...new Set([...a, ...b].map(cat))].map((c): CatRow => {
    const nowRows = a.filter((r) => cat(r) === c), beforeRows = b.filter((r) => cat(r) === c);
    return { cat: c, now: sum(nowRows), before: sum(beforeRows), nowRows, beforeRows };
  }).sort((x, y) => y.now - x.now || y.before - x.before || x.cat.localeCompare(y.cat));
  const first = receipts.map((r) => jstDay(r.ts)).filter(Boolean).sort()[0] ?? null;
  return { month, previous, to, previousTo, now: { sum: sum(a), rows: a }, before: { sum: sum(b), rows: b }, cats, startsOn: first && first > `${previous}-01` ? first : null, undated: receipts.filter((r) => !jstDay(r.ts)).length };
}

/** Running totals by day of the month. This month stops at today; last month runs to its end. */
export function pace(now: Date, receipts: Receipt[]): { today: number; days: number; now: number[]; before: number[] } {
  const to = jstDay(now), month = to.slice(0, 7), previous = addMonths(month, -1), today = Number(to.slice(8));
  const run = (m: string, n: number) => {
    const day = new Array<number>(n).fill(0);
    for (const r of receipts) { const d = jstDay(r.ts); if (d.startsWith(m) && Number(d.slice(8)) <= n) { const i = Number(d.slice(8)) - 1; day[i] = (day[i] ?? 0) + whole(r.amount); } }
    let t = 0;
    return day.map((x) => (t += x));
  };
  return { today, days: Math.max(monthLength(month), monthLength(previous)), now: run(month, today), before: run(previous, monthLength(previous)) };
}

/** The last `n` months with a total each, from the first month that has a receipt. A month without receipts stays in, with no rows. */
export function trend(now: Date, receipts: Receipt[], n = 6): { month: string; sum: number; rows: Receipt[]; current: boolean }[] {
  const to = jstDay(now), cur = to.slice(0, 7);
  const dated = receipts.filter((r) => { const d = jstDay(r.ts); return d && d <= to; });
  const first = dated.map((r) => jstMonth(new Date(r.ts))).sort()[0];
  if (!first) return [];
  return Array.from({ length: n }, (_, i) => addMonths(cur, i - n + 1)).filter((m) => m >= first).map((month) => {
    const rows = dated.filter((r) => jstDay(r.ts).startsWith(month));
    return { month, sum: sum(rows), rows, current: month === cur };
  });
}

/** Everything bought at one shop on one day. Receipts kept item by item are one visit; an entry with no shop stands alone. */
export interface Visit { id: string; day: string; shop: string; sum: number; rows: Receipt[]; usual: number | null; earlier: number }

export const shopOf = (r: Receipt): string => (r.vendor || '').split(' (')[0]?.trim() ?? '';

export function visits(receipts: Receipt[]): Visit[] {
  const by = new Map<string, Visit>();
  for (const r of receipts) {
    const day = jstDay(r.ts), shop = shopOf(r);
    if (!day) continue;
    const id = shop ? `${day}|${shop}` : `${day}|#${r.id}`;
    const v = by.get(id) ?? { id, day, shop, sum: 0, rows: [], usual: null, earlier: 0 };
    v.rows.push(r); v.sum += whole(r.amount);
    by.set(id, v);
  }
  const all = [...by.values()];
  for (const v of all) {
    const past = v.shop ? all.filter((x) => x.shop === v.shop && x.day < v.day).map((x) => x.sum).sort((a, b) => a - b) : [];
    v.earlier = past.length;
    if (past.length >= 3) { const m = past.length >> 1; v.usual = past.length % 2 ? (past[m] as number) : Math.round(((past[m - 1] as number) + (past[m] as number)) / 2); }
  }
  return all;
}

/** Twice or more what that shop usually costs, with at least three earlier visits to say what usual is. */
export const unusual = (v: Visit): boolean => v.usual !== null && v.usual > 0 && v.sum >= 2 * v.usual;

/** This month's biggest visits, plus any unusual one the cut would have left out. */
export function largest(now: Date, receipts: Receipt[], n = 4): Visit[] {
  const to = jstDay(now);
  const list = visits(receipts).filter((v) => v.day.startsWith(to.slice(0, 7)) && v.day <= to).sort((a, b) => b.sum - a.sum || b.day.localeCompare(a.day) || a.id.localeCompare(b.id));
  return list.filter((v, i) => i < n || unusual(v));
}

/** Round marks for the axis: 0 and up to three steps, the last at or above the biggest value. */
export function ticks(max: number): number[] {
  if (!(max > 0)) return [0, 1000];
  const raw = max / 3, pow = 10 ** Math.floor(Math.log10(raw));
  const step = Math.max(1, ([1, 2, 5, 10].find((k) => k * pow >= raw) ?? 10) * pow);
  const out = [0];
  while ((out[out.length - 1] as number) < max) out.push((out[out.length - 1] as number) + step);
  return out;
}

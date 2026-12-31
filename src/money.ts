import type { Alloc, Market, Receipt } from './types';

/** The month in Japan, YYYY-MM, whatever the phone's own zone. */
export function jstMonth(d: Date): string {
  return d.toLocaleDateString('en-CA', { timeZone: 'Asia/Tokyo' }).slice(0, 7);
}

/**
 * His paydays, from the schedule he sent. A month with no date here keeps the calendar month.
 */
export const PAYDAYS: readonly string[] = ['2026-10-28', '2026-11-25', '2026-12-21', '2027-01-26', '2027-02-24', '2027-03-17'];

/** The month the set-aside list shows: from the day before that month's payday it is already the next one (his request, 2026-11-25). */
export function setAsideMonth(d: Date, paydays: readonly string[] = []): string {
  const today = d.toLocaleDateString('en-CA', { timeZone: 'Asia/Tokyo' }).slice(0, 10);
  const month = today.slice(0, 7);
  const payday = paydays.find((p) => p.startsWith(month));
  if (!payday) return month;
  const eve = new Date(Date.parse(`${payday}T00:00:00Z`) - 86400000).toISOString().slice(0, 10);
  if (today < eve) return month;
  const [y, m] = month.split('-').map(Number) as [number, number];
  return new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 7);
}

/** A line with no month belongs to the month of its timestamp, which covers every line written before months existed. */
export function allocMonth(a: Alloc): string {
  return a.month || (a.ts ? jstMonth(new Date(a.ts)) : '');
}

export interface MonthSummary { lines: Alloc[]; total: number; left: number; doneCount: number; hidden: Alloc[] }

/** A dismissed line (for this month only, or for good: his request of 2026-11-22) leaves the list and the totals; it is kept in `hidden` so it can be restored. */
export function summarise(all: Alloc[], month: string): MonthSummary {
  const inMonth = all.filter((a) => allocMonth(a) === month);
  const lines = inMonth.filter((a) => !a.dismissed);
  const total = lines.reduce((s, a) => s + a.amount, 0);
  const left = lines.filter((a) => !a.done).reduce((s, a) => s + a.amount, 0);
  return { lines, total, left, doneCount: lines.filter((a) => a.done).length, hidden: inMonth.filter((a) => a.dismissed) };
}

/**
 * The lines a new month starts with: last month's repeating lines, unticked, minus any dismissed for good. The same rule as the
 * sync service's seed (relaunch/sync_core.py); used where no service seeds, which is a household member's own list.
 */
export function seedLines(all: Alloc[], month: string, ts: string): Alloc[] {
  const last = [...new Set(all.map(allocMonth).filter((m) => m && m < month))].sort().pop();
  if (!last || all.some((a) => allocMonth(a) === month)) return [];
  return all.filter((a) => allocMonth(a) === last && a.recurring !== false && a.dismissed !== 'forever')
    .map((a, n) => ({ id: `a${month}-${n}`, label: a.label, amount: a.amount, done: false, recurring: true, month, ts, ...(a.tag ? { tag: a.tag } : {}) }));
}

/** The market without the undone lines. An undone line may be there twice, once as it was and once as undone (`lineUndone`), so its id decides. */
export function liveMarket(m: Market | null): Market | null {
  if (!m) return null;
  const log = m.log ?? [], gone = new Set(log.filter((l) => l.deleted).map((l) => l.id));
  return { ...m, items: m.items ?? [], log: log.filter((l) => !gone.has(l.id)) };
}

/** The household copy of his market and receipts (relaunch/share_core.py writes it), back into the shapes the Money screen takes. */
export function fromShare(docs: { part?: string; items?: Market['items']; log?: Market['log']; receipts?: Receipt[] }[]): { market: Market | null; receipts: Receipt[] } {
  const m = docs.find((d) => d.part === 'market');
  const receipts = docs.filter((d) => d.part === 'receipts').flatMap((d) => d.receipts ?? []).sort((a, b) => b.ts.localeCompare(a.ts));
  return { market: m ? { items: m.items ?? [], log: m.log ?? [] } : null, receipts };
}

/** True when this month has no lines but an earlier one does, so the month should be seeded. */
export function needsSeed(all: Alloc[], month: string): boolean {
  return all.length > 0 && !all.some((a) => allocMonth(a) === month) && all.some((a) => allocMonth(a) && allocMonth(a) < month);
}

export function earlierMonths(all: Alloc[], month: string): { month: string; summary: MonthSummary }[] {
  return [...new Set(all.map(allocMonth).filter((m) => m && m < month))].sort().reverse().map((m) => ({ month: m, summary: summarise(all, m) }));
}

/** What he typed as yen, or 0 when it is not an amount. The same reading as Kaji's: 1,200, 1.200 and １２００円 are 1200; yen has no decimals and no minus. */
export function parseYen(raw: string): number {
  const s = raw.normalize('NFKC').replace(/[¥円\s]/g, '');
  if (/^\d{1,3}(?:[.,]\d{3})+$/.test(s)) return Number(s.replace(/[.,]/g, ''));
  return /^\d{1,9}$/.test(s) ? Number(s) : 0;
}

export const yen = (n: number) => `¥${n.toLocaleString('en-US')}`;

const AGO = (ms: number) => { const m = Math.round(ms / 60000); return m < 60 ? `${m} min` : m < 2880 ? `${Math.round(m / 60)} h` : `${Math.round(m / 1440)} d`; };

/** The 20 newest lines. A new one is added at the end of her list and at the start of his, so the order is by time. */
export function newestLog<T extends { ts: string }>(log: T[]): T[] {
  return [...log].sort((a, b) => Date.parse(b.ts) - Date.parse(a.ts)).slice(0, 20);
}

/** How many times each market item was logged, and when last. */
export function marketCounts(log: { itemId?: string | null; name: string; ts: string }[], now: number): Map<string, { n: number; last: string }> {
  const out = new Map<string, { n: number; last: number }>();
  for (const l of log) {
    const k = l.itemId ?? l.name;
    const t = Date.parse(l.ts);
    const e = out.get(k) ?? { n: 0, last: 0 };
    out.set(k, { n: e.n + 1, last: Math.max(e.last, Number.isNaN(t) ? 0 : t) });
  }
  return new Map([...out].map(([k, v]) => [k, { n: v.n, last: v.last ? `${AGO(now - v.last)} ago` : '' }]));
}

/** Receipts with an item name become chart rows; lump-sum shop trips are counted apart. Tax is skipped. */
export function moneyItems(list: Receipt[]): { rows: { name: string; n: number; sum: number }[]; lump: { n: number; sum: number } } {
  const rows = new Map<string, { name: string; n: number; sum: number }>();
  const lump = { n: 0, sum: 0 };
  for (const r of list) {
    const v = r.vendor || '';
    const i = v.indexOf(' (');
    const raw = i > -1 ? v.slice(i + 2).replace(/\)\s*$/, '') : '';
    const name = raw.replace(/\s*\((?:\d+\s*(?:個|点|本|袋|pcs?)|×\s*\d+)\)\s*$/, '').trim();
    if (/^消費税|^tax$/i.test(name)) continue;
    if (!name || r.amount >= 3000 || /supermarket|合計額のみ|判読/.test(raw) || /^fondo/i.test(v)) { lump.n++; lump.sum += r.amount || 0; continue; }
    const e = rows.get(name) ?? { name, n: 0, sum: 0 };
    e.n++; e.sum += r.amount || 0;
    rows.set(name, e);
  }
  return { rows: [...rows.values()], lump };
}

export function topBars(rows: { name: string; n: number; sum: number }[], key: 'n' | 'sum'): { name: string; value: number; pct: number }[] {
  const top = [...rows].sort((a, b) => b[key] - a[key] || a.name.localeCompare(b.name)).slice(0, 8);
  const max = top[0]?.[key] || 1;
  return top.map((r) => ({ name: r.name, value: r[key], pct: Math.max(2, Math.round((100 * r[key]) / max)) }));
}

/** Receipts by month, newest first, each with a total and a per-category breakdown sorted by amount. */
export function receiptMonths(list: Receipt[]): { month: string; total: number; cats: { cat: string; sum: number }[]; items: Receipt[] }[] {
  const by = new Map<string, Receipt[]>();
  for (const r of list) by.set(jstMonth(new Date(r.ts)), [...(by.get(jstMonth(new Date(r.ts))) ?? []), r]);
  return [...by.entries()].sort((a, b) => b[0].localeCompare(a[0])).map(([month, items]) => {
    const cats = new Map<string, number>();
    for (const r of items) cats.set(r.cat, (cats.get(r.cat) ?? 0) + r.amount);
    return { month, total: items.reduce((s, r) => s + r.amount, 0), cats: [...cats].map(([cat, sum]) => ({ cat, sum })).sort((a, b) => b.sum - a.sum), items: items.sort((a, b) => b.ts.localeCompare(a.ts)) };
  });
}

/** Totals over every receipt on record, by category, biggest first. Only worth showing once there is more than one month. */
export function allTimeTotals(list: Receipt[]): { total: number; cats: { cat: string; sum: number }[]; months: number } {
  const cats = new Map<string, number>();
  for (const r of list) cats.set(r.cat || 'other', (cats.get(r.cat || 'other') ?? 0) + r.amount);
  return { total: list.reduce((s, r) => s + r.amount, 0), cats: [...cats].map(([cat, sum]) => ({ cat, sum })).sort((a, b) => b.sum - a.sum), months: new Set(list.map((r) => jstMonth(new Date(r.ts)))).size };
}

/** "3 × ¥139" for a line with a quantity and unit price, otherwise nothing. */
export function qtyText(l: { qty?: number; unit?: number }): string {
  if (l.qty === undefined || l.unit === undefined) return l.qty && l.qty > 1 ? `${l.qty} ×` : '';
  return `${l.qty} × ${yen(l.unit)}`;
}

/** Footer rows of a receipt breakdown: only the figures the receipt actually has, in reading order. */
export function receiptTotals(r: { amount: number; subtotal?: number; taxTotal?: number; paid?: number; change?: number }): { label: string; value: number; strong?: boolean }[] {
  const rows: { label: string; value: number; strong?: boolean }[] = [];
  if (r.subtotal !== undefined) rows.push({ label: 'Subtotal', value: r.subtotal });
  if (r.taxTotal !== undefined) rows.push({ label: 'Tax', value: r.taxTotal });
  rows.push({ label: 'Total', value: r.amount, strong: true });
  if (r.paid !== undefined) rows.push({ label: 'Paid', value: r.paid });
  if (r.change !== undefined) rows.push({ label: 'Change', value: r.change });
  return rows;
}

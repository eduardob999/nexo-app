import { describe, expect, it } from 'vitest';
import { allTimeTotals, allocMonth, earlierMonths, fromShare, jstMonth, marketCounts, moneyItems, needsSeed, newestLog, receiptMonths, seedLines, summarise, topBars, yen, parseYen, PAYDAYS, setAsideMonth } from './money';
import type { Alloc } from './types';

const a = (id: string, amount: number, done: boolean, extra: Partial<Alloc> = {}): Alloc => ({ id, label: id, amount, done, ...extra });

describe('money helpers', () => {
  it('puts a line with no month in the month of its timestamp, in Japan', () => {
    expect(allocMonth(a('x', 1, false, { ts: '2026-09-30T20:00:00Z' }))).toBe('2026-10');   // 05:00 on 1 Oct in Tokyo
    expect(allocMonth(a('y', 1, false, { month: '2026-11', ts: '2026-09-01T00:00:00Z' }))).toBe('2026-11');
    expect(jstMonth(new Date('2026-10-31T16:00:00Z'))).toBe('2026-11');
  });
  it('sums a month and what is left', () => {
    const s = summarise([a('1', 100, true, { month: '2026-11' }), a('2', 250, false, { month: '2026-11' }), a('3', 999, false, { month: '2026-10' })], '2026-11');
    expect(s).toMatchObject({ total: 350, left: 250, doneCount: 1 });
    expect(s.lines).toHaveLength(2);
  });
  it('asks for a seed only when the month is empty and an earlier one is not', () => {
    const old = [a('1', 1, true, { month: '2026-10' })];
    expect(needsSeed(old, '2026-11')).toBe(true);
    expect(needsSeed([...old, a('2', 1, false, { month: '2026-11' })], '2026-11')).toBe(false);
    expect(needsSeed([], '2026-11')).toBe(false);
  });
  it('lists earlier months newest first and formats yen', () => {
    expect(earlierMonths([a('1', 1, true, { month: '2026-09' }), a('2', 1, true, { month: '2026-10' }), a('3', 1, true, { month: '2026-11' })], '2026-11').map((m) => m.month)).toEqual(['2026-10', '2026-09']);
    expect(yen(35000)).toBe('¥35,000');
  });
});

describe('market and receipts', () => {
  it('counts logged purchases and when the last was', () => {
    const now = Date.parse('2026-11-04T12:00:00Z');
    const c = marketCounts([{ itemId: 'a', name: 'Rice', ts: '2026-11-04T09:00:00Z' }, { itemId: 'a', name: 'Rice', ts: '2026-11-01T09:00:00Z' }], now);
    expect(c.get('a')).toEqual({ n: 2, last: '3 h ago' });
  });
  it('charts named items and sets lump-sum trips aside, skipping tax', () => {
    const r = (id: string, amount: number, vendor: string) => ({ id, amount, cat: 'food', vendor, ts: '2026-10-01T00:00:00Z' });
    const d = moneyItems([r('1', 299, 'Shop (milk cocoa)'), r('2', 299, 'Shop (milk cocoa)'), r('3', 9000, 'Supermarket (total only)'), r('4', 30, 'Shop (tax)'), r('5', 100, 'Shop')]);
    expect(d.rows).toEqual([{ name: 'milk cocoa', n: 2, sum: 598 }]);
    expect(d.lump).toEqual({ n: 2, sum: 9100 });
    expect(topBars(d.rows, 'sum')[0]).toEqual({ name: 'milk cocoa', value: 598, pct: 100 });
  });
  it('groups receipts by month with category totals', () => {
    const r = (id: string, amount: number, cat: string, ts: string) => ({ id, amount, cat, vendor: '', ts });
    const m = receiptMonths([r('1', 100, 'food', '2026-10-05T00:00:00Z'), r('2', 300, 'supplies', '2026-10-06T00:00:00Z'), r('3', 50, 'food', '2026-09-30T00:00:00Z')]);
    expect(m.map((x) => x.month)).toEqual(['2026-10', '2026-09']);
    expect(m[0]).toMatchObject({ total: 400, cats: [{ cat: 'supplies', sum: 300 }, { cat: 'food', sum: 100 }] });
  });
});

describe('allTimeTotals', () => {
  it('sums every receipt by category and counts months', () => {
    const r = (id: string, amount: number, cat: string, ts: string) => ({ id, amount, cat, ts, vendor: '' });
    const t = allTimeTotals([r('1', 300, 'food', '2026-10-05T00:00:00Z'), r('2', 200, 'food', '2026-11-05T00:00:00Z'), r('3', 900, 'fees', '2026-11-06T00:00:00Z')]);
    expect(t.total).toBe(1400);
    expect(t.cats).toEqual([{ cat: 'fees', sum: 900 }, { cat: 'food', sum: 500 }]);
    expect(t.months).toBe(2);
  });
});

describe('dismissing a line', () => {
  it('leaves a dismissed line out of the list and the totals, and keeps it to restore', () => {
    const s = summarise([a('rent', 100, false, { month: '2026-11' }), a('cantina', 50, false, { month: '2026-11', dismissed: 'month' })], '2026-11');
    expect(s).toMatchObject({ total: 100, left: 100, doneCount: 0 });
    expect(s.lines.map((x) => x.id)).toEqual(['rent']);
    expect(s.hidden.map((x) => x.id)).toEqual(['cantina']);
  });
  it('seeds a line dismissed for the month again next month, and never one dismissed for good', () => {
    const all = [a('rent', 100, true, { month: '2026-11', tag: 'home' }), a('cantina', 50, false, { month: '2026-11', dismissed: 'month' }),
      a('gym', 70, false, { month: '2026-11', dismissed: 'forever', recurring: false }), a('once', 9, false, { month: '2026-11', recurring: false })];
    const seeded = seedLines(all, '2026-12', 'T');
    expect(seeded.map((x) => [x.label, x.done, x.tag, x.dismissed])).toEqual([['rent', false, 'home', undefined], ['cantina', false, undefined, undefined]]);
    expect(seedLines([...all, ...seeded], '2026-12', 'T')).toEqual([]);
  });
});

describe('the household copy of the market and receipts', () => {
  it('rebuilds the market and joins the months newest first', () => {
    const r = (id: string, ts: string) => ({ id, amount: 1, cat: 'food', vendor: '', ts });
    const out = fromShare([{ part: 'market', items: [{ id: 'i', name: 'Rice' }], log: [] }, { part: 'receipts', receipts: [r('a', '2026-10-01')] }, { part: 'receipts', receipts: [r('b', '2026-11-01')] }]);
    expect(out.market?.items[0]?.name).toBe('Rice');
    expect(out.receipts.map((x) => x.id)).toEqual(['b', 'a']);
    expect(fromShare([]).market).toBeNull();
  });
});

describe('setAsideMonth', () => {
  const at = (s: string) => new Date(`${s}T12:00:00+09:00`);
  it('moves to the next month the day before payday, and stays there', () => {
    expect(setAsideMonth(at('2026-11-23'), PAYDAYS)).toBe('2026-11');
    expect(setAsideMonth(at('2026-11-24'), PAYDAYS)).toBe('2026-12');
    expect(setAsideMonth(at('2026-11-30'), PAYDAYS)).toBe('2026-12');
    expect(setAsideMonth(at('2026-12-01'), PAYDAYS)).toBe('2026-12');
  });
  it('follows the December payday into January', () => {
    expect(setAsideMonth(at('2026-12-19'), PAYDAYS)).toBe('2026-12');
    expect(setAsideMonth(at('2026-12-20'), PAYDAYS)).toBe('2027-01');
  });
  it('crosses the year, and keeps the calendar month without a payday', () => {
    expect(setAsideMonth(at('2026-12-24'), ['2026-12-24'])).toBe('2027-01');
    expect(setAsideMonth(at('2026-11-24'))).toBe('2026-11');
  });
});

describe('parseYen', () => {
  it('reads yen the way he types it and refuses what is not an amount', () => {
    expect(['1200', '1,200', '1.200', '¥1,200', '１２００円', '1,234,567'].map(parseYen)).toEqual([1200, 1200, 1200, 1200, 1200, 1234567]);
    expect(['', '0', '12.50', '-500', 'abc', '1,200.00'].map(parseYen)).toEqual([0, 0, 0, 0, 0, 0]);
  });
});

describe('the recent market log', () => {
  it('shows the newest 20 whichever end new lines are added to', () => {
    const log = Array.from({ length: 25 }, (_, i) => ({ id: `m${i}`, ts: new Date(Date.UTC(2026, 11, 1 + i)).toISOString() }));
    expect(newestLog(log)[0]?.id).toBe('m24');
    expect(newestLog(log)).toHaveLength(20);
    expect(newestLog([...log].reverse())).toEqual(newestLog(log));
  });
});

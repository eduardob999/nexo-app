import { describe, expect, it } from 'vitest';
import { PAYDAYS } from './money';
import { addMonths, dayName, jstDay, largest, monthSpend, pace, parseHave, ticks, trend, untilPayday, unusual, visits, whole } from './moneyview';
import type { Alloc, Receipt } from './types';

const at = (day: string, hm = '12:00') => new Date(`${day}T${hm}:00+09:00`);
const a = (id: string, amount: number, done: boolean, extra: Partial<Alloc> = {}): Alloc => ({ id, label: id, amount, done, month: '2027-01', ts: '2026-12-20T00:00:00Z', ...extra });
let n = 0;
const r = (day: string, amount: number, cat = 'food', vendor = '', hm = '12:00'): Receipt => ({ id: `r${n++}`, amount, cat, vendor, ts: `${day}T${hm}:00+09:00` });
const LIST = [a('rent', 12_900, false), a('phone', 4_000, false), a('food', 35_000, true), a('gone', 9_999, false, { dismissed: 'month' })];
const typed = (amount: number, day: string, open = ['rent', 'phone'], hm = '09:00') => ({ amount, at: at(day, hm).getTime(), open });

describe('until payday', () => {
  it('sums the unticked lines of the list and counts the days to the payday', () => {
    const u = untilPayday(at('2026-12-24'), LIST, [], PAYDAYS, null);
    expect(u).toMatchObject({ month: '2027-01', end: '2027-01-26', payday: true, days: 33, money: null, expired: false });
    expect(u.toPay.sum).toBe(16_900);
    expect(u.toPay.lines.map((x) => x.id)).toEqual(['rent', 'phone']);
  });
  it('says nothing about what is left until an amount is typed', () => {
    expect(untilPayday(at('2026-12-24'), LIST, [r('2026-12-24', 500)], PAYDAYS, null).money).toBeNull();
  });
  it('takes what is still to pay off the typed amount and divides the rest by day, rounding down', () => {
    const m = untilPayday(at('2026-12-24'), LIST, [], PAYDAYS, typed(50_000, '2026-12-24')).money;
    expect(m).toMatchObject({ have: 50_000, left: 33_100, perDay: 1_003 });
  });
  it('does not move when a line is ticked after the amount was typed, since that money has gone', () => {
    const paid = LIST.map((x) => (x.id === 'rent' ? { ...x, done: true } : x));
    const m = untilPayday(at('2026-12-26'), paid, [], PAYDAYS, typed(50_000, '2026-12-24')).money;
    expect(m?.paidSince).toMatchObject({ sum: 12_900 });
    expect(m?.left).toBe(33_100);
  });
  it('counts a line added and ticked since, and leaves out one ticked before', () => {
    const added = [...LIST, a('gift', 1_000, true, { ts: '2026-12-25T00:00:00Z' })];
    expect(untilPayday(at('2026-12-26'), added, [], PAYDAYS, typed(50_000, '2026-12-24')).money).toMatchObject({ left: 32_100, paidSince: { sum: 1_000 } });
  });
  it('reports receipts since then apart and never takes them off', () => {
    const m = untilPayday(at('2026-12-26'), LIST, [r('2026-12-23', 700), r('2026-12-25', 800)], PAYDAYS, typed(50_000, '2026-12-24')).money;
    expect(m?.receiptsSince.sum).toBe(800);
    expect(m?.left).toBe(33_100);
  });
  it('goes below zero without a figure per day', () => {
    expect(untilPayday(at('2026-12-24'), LIST, [], PAYDAYS, typed(10_000, '2026-12-24')).money).toMatchObject({ left: -6_900, perDay: null });
  });
  it('stops using an amount typed before the last payday, also one typed the day before', () => {
    for (const day of ['2026-12-10', '2026-12-20']) expect(untilPayday(at('2026-12-21'), LIST, [], PAYDAYS, typed(50_000, day))).toMatchObject({ money: null, expired: true });
  });
  it('counts to the end of the month with no payday on file, and says when the file has run out', () => {
    const own = [a('gym', 5_000, false, { month: '2026-12' })];
    expect(untilPayday(at('2026-12-24'), own, [], undefined, null)).toMatchObject({ month: '2026-12', end: '2027-01-01', payday: false, lastKnown: null, days: 8 });
    expect(untilPayday(at('2027-04-05'), [], [], PAYDAYS, null)).toMatchObject({ month: '2027-04', payday: false, lastKnown: '2027-03-17', end: '2027-05-01' });
  });
  it('shows lines never ticked in the list before, without counting them', () => {
    const u = untilPayday(at('2026-12-24'), [...LIST, a('old', 1_000, false, { month: '2026-12' })], [], PAYDAYS, null);
    expect(u.older).toMatchObject({ month: '2026-12', sum: 1_000 });
    expect(u.toPay.sum).toBe(16_900);
  });
  it('reads back only a whole amount that was really saved', () => {
    expect(parseHave(JSON.stringify(typed(5, '2026-12-24')))?.amount).toBe(5);
    for (const bad of [null, '', '{', '{"amount":1.5,"at":1,"open":[]}', '{"amount":-1,"at":1,"open":[]}', '{"amount":5}']) expect(parseHave(bad)).toBeNull();
  });
});

describe('spending', () => {
  const rows = [r('2026-12-02', 1_000), r('2026-12-24', 300, 'transport', '', '23:30'), r('2026-12-28', 9_000), r('2026-11-24', 700), r('2026-11-25', 5_000), r('2026-11-03', 200, 'health'), r('2026-10-09', 40)];
  it('compares with last month to the same day', () => {
    const s = monthSpend(at('2026-12-24', '23:50'), rows);
    expect(s).toMatchObject({ to: '2026-12-24', previousTo: '2026-11-24', now: { sum: 1_300 }, before: { sum: 900 }, startsOn: null });
  });
  it('gives categories that add up to both totals, and rows that add up to each category', () => {
    const s = monthSpend(at('2026-12-24', '23:50'), rows);
    expect(s.cats.map((c) => [c.cat, c.now, c.before])).toEqual([['food', 1_000, 700], ['transport', 300, 0], ['health', 0, 200]]);
    expect(s.cats.reduce((t, c) => t + c.now, 0)).toBe(s.now.sum);
    expect(s.cats.reduce((t, c) => t + c.before, 0)).toBe(s.before.sum);
    for (const c of s.cats) expect(c.nowRows.reduce((t, x) => t + x.amount, 0)).toBe(c.now);
  });
  it('uses the last day of a shorter month, and the day in Japan', () => {
    expect(monthSpend(at('2027-03-31'), []).previousTo).toBe('2027-02-28');
    expect(monthSpend(new Date('2026-12-31T16:00:00Z'), []).month).toBe('2027-01');
    expect(jstDay('2026-11-30T15:00:00Z')).toBe('2026-12-01');
  });
  it('says when last month started late, and counts receipts with no readable date', () => {
    const s = monthSpend(at('2026-12-24'), [r('2026-11-10', 5), { ...r('2026-12-01', 5), ts: 'soon' }]);
    expect(s).toMatchObject({ startsOn: '2026-11-10', undated: 1, now: { sum: 0 } });
  });
  it('runs a total by day that ends on the same figures', () => {
    const p = pace(at('2026-12-24', '23:50'), rows);
    expect(p.now).toHaveLength(24);
    expect(p.now[23]).toBe(1_300);
    expect(p.before[23]).toBe(900);
    expect(p.before[29]).toBe(5_900);
  });
  it('keeps a month without receipts in the row, and starts at the first receipt', () => {
    const t = trend(at('2026-12-24'), [r('2026-09-10', 100), r('2026-12-01', 50)]);
    expect(t.map((m) => [m.month, m.sum, m.rows.length])).toEqual([['2026-09', 100, 1], ['2026-10', 0, 0], ['2026-11', 0, 0], ['2026-12', 50, 1]]);
    expect(t[3]?.current).toBe(true);
    expect(trend(at('2026-12-24'), [])).toEqual([]);
  });
});

describe('largest and unusual', () => {
  it('joins the items of one shop on one day, and leaves entries without a shop apart', () => {
    const v = visits([r('2026-12-02', 100, 'food', 'Fresco (milk)'), r('2026-12-02', 200, 'food', 'Fresco (rice)'), r('2026-12-03', 5, 'food', 'Fresco'), r('2026-12-02', 9), r('2026-12-02', 8)]);
    expect(v.map((x) => x.sum)).toEqual([300, 5, 9, 8]);
  });
  it('calls a visit unusual at twice the middle of three or more earlier ones', () => {
    const past = [r('2026-10-01', 100, 'food', 'Fresco'), r('2026-10-08', 120, 'food', 'Fresco'), r('2026-11-01', 5_000, 'food', 'Fresco')];
    const v = visits([...past, r('2026-12-02', 240, 'food', 'Fresco')]).find((x) => x.day === '2026-12-02')!;
    expect(v).toMatchObject({ usual: 120, earlier: 3 });
    expect(unusual(v)).toBe(true);
    expect(unusual(visits([...past.slice(1), r('2026-12-02', 9_999, 'food', 'Fresco')])[2]!)).toBe(false);
  });
  it('lists this month only, biggest first', () => {
    const big = largest(at('2026-12-24'), [r('2026-11-02', 99_999), r('2026-12-02', 10), r('2026-12-03', 30), r('2026-12-26', 500)]);
    expect(big.map((v) => v.sum)).toEqual([30, 10]);
  });
});

it('keeps to whole yen, names days and picks round marks', () => {
  expect([whole(10.4), whole(NaN), whole('5')]).toEqual([10, 0, 0]);
  expect(dayName('2027-01-26', true)).toBe('Tue 26 Jan');
  expect(addMonths('2027-01', -1)).toBe('2026-12');
  expect(ticks(22_240)).toEqual([0, 10_000, 20_000, 30_000]);
  expect(ticks(0)).toEqual([0, 1000]);
});

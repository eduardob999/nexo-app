import { useState } from 'react';
import { Money } from '../Money';
import type { Alloc, Receipt } from '../types';

/** Invented money for the overview: `money-view`, with `-have`, `-short`, `-thin` (one receipt), `-empty`, `-guest` and `-loading`. */
const JST = 9 * 3_600_000;
const at = (monthsBack: number, day: number, hour = 12): string => {
  const d = new Date(Date.now() + JST);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - monthsBack, day, hour) - JST).toISOString();
};
const today = () => new Date(Date.now() + JST).getUTCDate();

function receiptsFixture(): Receipt[] {
  const out: Receipt[] = [];
  const add = (back: number, day: number, amount: number, cat: string, vendor: string, extra: Partial<Receipt> = {}) => { if (back > 0 || day <= today()) out.push({ id: `v${out.length}`, amount, cat, vendor, ts: at(back, day), ...extra }); };
  add(4, 6, 9_400, 'food', 'Fresco'); add(4, 21, 11_100, 'food', 'Fresco');
  add(3, 4, 8_800, 'food', 'Fresco'); add(3, 9, 4_200, 'health', 'Clinic'); add(3, 19, 10_200, 'food', 'Fresco'); add(3, 27, 2_310, 'supplies', 'Hundred-yen shop');
  add(1, 2, 3_100, 'food', 'Fresco'); add(1, 7, 1_260, 'transport', ''); add(1, 12, 2_980, 'food', 'Fresco'); add(1, 15, 5_500, 'health', 'Clinic'); add(1, 22, 3_400, 'food', 'Fresco'); add(1, 28, 6_000, 'fees', 'Club');
  add(0, 3, 640, 'food', 'Bakery (melon bread)'); add(0, 3, 320, 'food', 'Bakery (coffee)');
  add(0, 9, 12_480, 'food', 'Fresco', { lines: [{ name: 'Rice 5kg', amount: 3_980 }, { name: 'Beef', amount: 5_400 }, { name: 'Everything else', amount: 3_100 }] });
  add(0, 14, 1_980, 'supplies', 'Hundred-yen shop'); add(0, 20, 230, 'transport', '');
  return out;
}

export function MoneyPreview({ which }: { which: string }) {
  const [rs, setRs] = useState<Receipt[]>(() => (/-(empty|loading)$/.test(which) ? [] : which.endsWith('-thin') ? [{ id: 'only', amount: 850, cat: 'food', vendor: '', ts: new Date().toISOString() }] : receiptsFixture()));
  const month = new Date(Date.now() + JST).toISOString().slice(0, 7);
  const guest = which.endsWith('-guest');
  const payday = new Date(Date.parse(`${month}-01T00:00:00Z`) + 0);
  // a payday in the next month's list as well, so the count works on any day
  const next = new Date(Date.UTC(payday.getUTCFullYear(), payday.getUTCMonth() + 1, 26)).toISOString().slice(0, 10);
  const past = `${month}-02`;
  const listMonth = guest || today() < 1 ? month : next.slice(0, 7);
  const lines: Alloc[] = which.endsWith('-empty') ? [] : [
    { id: '1', label: 'Groceries', amount: 35_000, done: true, month: listMonth, tag: 'home' },
    { id: '2', label: 'Rent and utilities', amount: 20_000, done: false, month: listMonth },
    { id: '3', label: 'Phone', amount: 4_000, done: true, month: listMonth },
    { id: '4', label: 'Insurance', amount: 2_800, done: false, month: listMonth },
    { id: '5', label: 'Haircut', amount: 6_500, done: false, month: listMonth },
    { id: '6', label: 'Emergency fares', amount: 1_000, done: false, month: '2026-06' }];
  const have = { amount: which.endsWith('-short') ? 21_000 : 78_400, at: Date.now() - 5 * 3_600_000, open: ['2', '3', '4', '5'] };
  return (
    <main className="screen kaji">
      <Money embedded ready={!which.endsWith('-loading')} allocations={lines} receipts={rs} {...(guest ? {} : { paydays: [past, next] })} {...(/-(have|short)$/.test(which) ? { previewHave: have } : {})}
        onAdd={() => {}} onToggle={() => {}} onEdit={() => {}} onRepeat={() => {}} onSeed={() => {}}
        onReceipt={(r) => setRs((x) => [{ id: `n${x.length}`, ts: new Date().toISOString(), ...r }, ...x])} onDeleteReceipt={(r) => setRs((x) => x.filter((y) => y.id !== r.id))}
        market={{ items: [{ id: 'a', name: 'Rice' }], log: [] }} />
    </main>
  );
}

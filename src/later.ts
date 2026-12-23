import { postpone } from './urgency';

export interface LaterChoice { id: 'tonight' | 'tomorrow' | 'dayon' | 'nextweek'; label: string; due: string; when: string }

const two = (n: number) => String(n).padStart(2, '0');
const ymd = (d: Date) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
const plus = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

/** A local time with the phone's offset, the form the board stores: 2026-12-24T20:00:00+09:00. */
export function atTime(d: Date, h: number, m = 0): string {
  const off = -new Date(d.getFullYear(), d.getMonth(), d.getDate(), h, m).getTimezoneOffset();
  return `${ymd(d)}T${two(h)}:${two(m)}:00${off < 0 ? '-' : '+'}${two(Math.floor(Math.abs(off) / 60))}:${two(Math.abs(off) % 60)}`;
}

/** The card's own clock time carried to another day; a card with only a date stays a date. */
export function onDay(due: string | null | undefined, day: string): string {
  return due && due.length > 10 ? `${day}${due.slice(10)}` : day;
}

/** The due in the phone's own time, whatever offset it was stored with, so its date and clock can be read off the text. */
export function localDue(due: string | null | undefined): string | null {
  if (!due) return null;
  if (due.length <= 10) return due;
  const d = new Date(due);
  return Number.isNaN(d.getTime()) ? null : atTime(d, d.getHours(), d.getMinutes());
}

export function whenText(due: string): string {
  const d = new Date(due.length <= 10 ? `${due}T12:00:00` : due);
  const day = d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
  return due.length > 10 ? `${day} ${two(d.getHours())}:${two(d.getMinutes())}` : day;
}

/** The dates offered when a card is moved. One that would change nothing is left out. */
export function laterChoices(raw: string | null | undefined, now: Date): LaterChoice[] {
  const due = localDue(raw);
  const out: LaterChoice[] = [];
  const add = (id: LaterChoice['id'], label: string, to: string) => {
    if (to !== due && !out.some((c) => c.due === to)) out.push({ id, label, due: to, when: whenText(to) });
  };
  const h = now.getHours();
  if (h < 22) add('tonight', 'Tonight', atTime(now, h < 19 ? 20 : 22));
  add('tomorrow', 'Tomorrow', onDay(due, ymd(plus(now, 1))));
  // For a card already ahead, "one day later" is counted from its own day (what the Later button always did).
  if (due && due.slice(0, 10) > ymd(now)) add('dayon', 'One day later', postpone(due, now));
  add('nextweek', 'Next week', onDay(due, ymd(plus(now, ((8 - now.getDay()) % 7) || 7))));
  return out;
}

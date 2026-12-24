/**
 * A plan is one big thing made of many cards: a move, a trip, a conference. The cards stay as they are; the plan only
 * keeps which ones belong, so there is one place that says what is next and how far along it is. Pure.
 */
import type { Card } from '../types';

export interface PlanStep { id: string; title: string; due?: string | undefined }
export interface PlanDoc {
  id: string; name: string;
  /** The day it all leads to, YYYY-MM-DD. */
  day?: string | undefined;
  /** Title and day as they were when last seen, so a finished card can still be named. */
  steps: PlanStep[];
  /** Cards he said do not belong, so they are not offered again. */
  not?: string[] | undefined;
}

const DAY = 86_400_000;
const at = (d: Date) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());

/** Whole days from today to a day, by the calendar and not by the hour. */
export function daysTo(day: string, now: Date): number {
  const d = /^\d{4}-\d{2}-\d{2}$/.test(day) ? new Date(`${day}T00:00:00`) : new Date(day);
  return Math.round((at(d) - at(now)) / DAY);
}
export function inDays(n: number): string {
  if (n === 0) return 'today';
  if (n === 1) return 'tomorrow';
  if (n === -1) return 'yesterday';
  return n > 0 ? `in ${n} days` : `${-n} days ago`;
}

export const stepOf = (c: Card): PlanStep => ({ id: c.id, title: c.title ?? c.id, ...(c.due ? { due: c.due } : {}) });

export interface PlanView { open: (PlanStep & { card: Card })[]; done: PlanStep[]; total: number; next?: (PlanStep & { card: Card }) | undefined }

/** The plan against the cards open now. One that is no longer open is finished. */
export function planView(p: PlanDoc, cards: readonly Card[]): PlanView {
  const live = new Map(cards.filter((c) => c.status !== 'done' && !c.deleted).map((c) => [c.id, c]));
  const open: PlanView['open'] = [], done: PlanStep[] = [];
  for (const s of p.steps) {
    const card = live.get(s.id);
    if (card) open.push({ ...stepOf(card), card }); else done.push(s);
  }
  const when = (s: PlanStep) => (s.due ? Date.parse(s.due) : Infinity);
  const by = (a: PlanStep, b: PlanStep) => { const x = when(a), y = when(b); return x === y ? 0 : x - y; };
  open.sort(by); done.sort(by);
  return { open, done, total: p.steps.length, next: open[0] };
}

const PLAIN = new Set(('the and for with from this that your you are was will can not has have been its our into onto about after before until when what which them then than '
  + 'mon tue wed thu fri sat sun monday tuesday wednesday thursday friday saturday sunday january february march april may june july august september october november december '
  + 'jan feb mar apr jun jul aug sep oct nov dec day days week today tomorrow time send reply check info need needs nothing nexo card open done ask call pay make take get '
  + 'para con por una los las del que este esta tu el la').split(' '));

/** The words of a text that can tell cards apart. Japanese is taken in pairs of characters, since it has no spaces. */
export function wordsOf(s: string): Set<string> {
  const out = new Set<string>();
  for (const w of s.toLowerCase().replace(/https?:\/\/\S+/g, ' ').match(/[a-zà-ÿ]{3,}/g) ?? []) {
    if (PLAIN.has(w)) continue;
    const stem = w.replace(/(ing|es|e|s)$/, '');
    out.add(stem.length >= 3 ? stem : w);
  }
  for (const run of s.match(/[\u3400-\u9fff]{2,}|[\u30a0-\u30ff]{3,}/g) ?? []) for (let i = 0; i < run.length - 1; i += 1) out.add(run.slice(i, i + 2));
  return out;
}

const textOf = (c: Card) => `${c.title ?? ''} ${c.place ?? ''} ${c.last?.text ?? ''}`;

/**
 * Open cards that may belong, best first. The words of the plan's name count most; then words that several of its cards
 * share and few other cards have. Only an offer: nothing joins by itself.
 */
export function mayBelong(name: string, chosen: readonly Card[], cards: readonly Card[], not: readonly string[] = [], max = 12): Card[] {
  const taken = new Set([...chosen.map((c) => c.id), ...not]);
  const pool = cards.filter((c) => c.status !== 'done' && !c.deleted && !taken.has(c.id) && c.type !== 'HOLIDAY');
  const all = new Map([...pool, ...chosen].map((c) => [c.id, { title: wordsOf(c.title ?? ''), text: wordsOf(textOf(c)) }]));
  const spread = new Map<string, number>();
  for (const w of all.values()) for (const x of w.text) spread.set(x, (spread.get(x) ?? 0) + 1);
  const own = wordsOf(name);
  const shared = new Map<string, number>();
  for (const c of chosen) for (const x of all.get(c.id)?.title ?? []) shared.set(x, (shared.get(x) ?? 0) + 1);
  const rare = (x: string) => (spread.get(x) ?? 0) <= Math.max(3, all.size * 0.15);
  const score = (c: Card) => {
    const w = all.get(c.id) as { title: Set<string>; text: Set<string> };
    let n = 0;
    for (const x of own) n += w.title.has(x) ? 4 : w.text.has(x) ? 3 : 0;
    for (const [x, k] of shared) if (k >= 2 && !own.has(x) && rare(x)) n += w.title.has(x) ? 2 : w.text.has(x) ? 1 : 0;
    return n;
  };
  return pool.map((c) => ({ c, n: score(c) })).filter((x) => x.n >= 3).sort((a, b) => b.n - a.n).slice(0, max).map((x) => x.c);
}

/** Of those offered, the ones whose title carries a word of the plan's name: ticked from the start. */
export function sureOnes(name: string, offered: readonly Card[]): string[] {
  const own = wordsOf(name);
  return offered.filter((c) => [...wordsOf(c.title ?? '')].some((x) => own.has(x))).map((c) => c.id);
}

export const plansWith = (plans: readonly PlanDoc[], cardId: string): PlanDoc[] => plans.filter((p) => p.steps.some((s) => s.id === cardId));

/** "3 of 14 done", for a row or a card. */
export const progress = (v: PlanView): string => `${v.done.length} of ${v.total} done`;

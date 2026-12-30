import { ECO_ORIGIN, tokyoDay, type EcoSummary, type EcoSummaryExtras } from '../../eco/contract';

/**
 * The course (CONTRACT 11.3): lessons of single steps, and the questions of finished lessons coming back at growing
 * intervals. Pure: the clock is passed in. Days are Asia/Tokyo days, so a review is due for the whole day.
 */
export type Step =
  | { kind: 'read'; md: string }
  | { kind: 'ask'; q: string; a: string; why?: string }
  | { kind: 'choice'; q: string; options: string[]; answer: number; why: string };
export interface Recall { id: string; q: string; a: string }
export interface CourseLesson { id: string; order: number; unit: string; title: string; minutes: number; steps: Step[]; recall: Recall[]; sources: string[] }

/** b: box, d: the day it is due, n: answers so far, m: misses. */
export interface Mark { b: number; d: string; n: number; m: number }
export interface Progress {
  v: 1;
  /** Lesson id to when it was first finished. */
  done: Record<string, number>;
  /** Lesson id to the step he is on. */
  at: Record<string, number>;
  recall: Record<string, Mark>;
  /** Day to answers and lessons finished that day. */
  days: Record<string, { n: number; l: number }>;
  last: number | null;
  /** The diagnosis, by lesson id: 1 he knew it and it is not taught, 0 a gap. */
  diag: Record<string, number>;
  /** He put the diagnosis off. It stays one tap away. */
  skip: boolean;
}
export const EMPTY: Progress = { v: 1, done: {}, at: {}, recall: {}, days: {}, last: null, diag: {}, skip: false };

/** Days until a question comes back, by how many times in a row it was known. */
export const GAPS = [1, 3, 7, 16, 35, 80] as const;
const DAY = 86_400_000;
const inDays = (now: number, n: number) => tokyoDay(now + n * DAY);
const str = (x: unknown): x is string => typeof x === 'string' && x.length > 0;
const strs = (x: unknown): x is string[] => Array.isArray(x) && x.every((s) => typeof s === 'string');

function isStep(x: unknown): x is Step {
  if (!x || typeof x !== 'object') return false;
  const s = x as Record<string, unknown>;
  if (s.kind === 'read') return str(s.md);
  if (s.kind === 'ask') return str(s.q) && str(s.a);
  return s.kind === 'choice' && str(s.q) && str(s.why) && strs(s.options) && s.options.length > 1 && Number.isInteger(s.answer) && (s.answer as number) >= 0 && (s.answer as number) < s.options.length;
}

/** A step of a kind this version does not know is dropped; a lesson with none left is not listed. */
export function toLessons(raw: unknown[]): CourseLesson[] {
  return raw.flatMap((x): CourseLesson[] => {
    if (!x || typeof x !== 'object') return [];
    const o = x as Record<string, unknown>;
    const steps = Array.isArray(o.steps) ? o.steps.filter(isStep) : [];
    if (!str(o.id) || !str(o.title) || !str(o.unit) || typeof o.order !== 'number' || !steps.length) return [];
    const recall = (Array.isArray(o.recall) ? o.recall : []).filter((r): r is Recall => !!r && str(r.id) && str(r.q) && str(r.a));
    return [{ id: o.id, order: o.order, unit: o.unit, title: o.title, minutes: typeof o.minutes === 'number' ? o.minutes : 5, steps, recall, sources: strs(o.sources) ? o.sources : [] }];
  }).sort((a, b) => a.order - b.order);
}

const rec = (x: unknown): Record<string, unknown> => (x && typeof x === 'object' && !Array.isArray(x) ? x as Record<string, unknown> : {});
const pick = <T,>(x: unknown, ok: (v: unknown) => v is T): Record<string, T> => Object.fromEntries(Object.entries(rec(x)).filter((e): e is [string, T] => ok(e[1])));
const num = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
const isMark = (x: unknown): x is Mark => { const m = rec(x); return num(m.b) && num(m.n) && num(m.m) && typeof m.d === 'string' && /^\d{4}-\d\d-\d\d$/.test(m.d); };
const isDay = (x: unknown): x is { n: number; l: number } => { const m = rec(x); return num(m.n) && num(m.l); };

export function toProgress(raw: unknown): Progress {
  const o = rec(raw);
  return { v: 1, done: pick(o.done, num), at: pick(o.at, num), recall: pick(o.recall, isMark), days: pick(o.days, isDay), last: num(o.last) ? o.last : null, diag: pick(o.diag, num), skip: o.skip === true };
}

export interface Changes { done: Record<string, number>; at: Record<string, number>; recall: Record<string, Mark>; days: Record<string, { n: number; l: number }>; last: number | null; diag: Record<string, number>; skip?: boolean; /** Questions taken out of review. */ gone?: string[] }
const changed = <T,>(a: Record<string, T>, b: Record<string, T>): Record<string, T> => Object.fromEntries(Object.entries(b).filter(([k, v]) => a[k] !== v));

/**
 * What to write after `from` became `to`: only the entries that changed, and what to add to a day's counts. A page left open on
 * one device then never puts its old answers over those given on another.
 */
export function changes(from: Progress, to: Progress): Changes {
  const days = Object.entries(changed(from.days, to.days)).map(([k, d]) => [k, { n: d.n - (from.days[k]?.n ?? 0), l: d.l - (from.days[k]?.l ?? 0) }] as const);
  const gone = Object.keys(from.recall).filter((k) => !to.recall[k]);
  return { ...(gone.length ? { gone } : {}), done: changed(from.done, to.done), at: changed(from.at, to.at), recall: changed(from.recall, to.recall), days: Object.fromEntries(days), last: to.last, diag: changed(from.diag, to.diag), ...(from.skip === to.skip ? {} : { skip: to.skip }) };
}

/** Not read, and he did not show he knows it. */
export const nextLesson = (ls: readonly CourseLesson[], p: Progress): CourseLesson | undefined => ls.find((l) => !p.done[l.id] && !isKnown(p, l.id));
export const isKnown = (p: Progress, lesson: string): boolean => p.diag[lesson] === 1;

/** The one question that stands for a lesson in the diagnosis. */
export function probe(l: CourseLesson): Recall | undefined {
  if (l.recall[0]) return l.recall[0];
  const i = l.steps.findIndex((s) => s.kind === 'ask');
  const s = l.steps[i];
  return s?.kind === 'ask' ? { id: `${l.id}-s${i}`, q: s.q, a: s.a } : undefined;
}

export interface Diagnosis { total: number; answered: number; known: number; /** The next lesson to ask about, in course order. */ next: CourseLesson | undefined }
/** Every lesson he has not already read, resumed where it stopped. */
export function diagnosis(ls: readonly CourseLesson[], p: Progress): Diagnosis {
  const all = ls.filter((l) => probe(l) && (p.diag[l.id] != null || !p.done[l.id]));
  const left = all.filter((l) => p.diag[l.id] == null);
  return { total: all.length, answered: all.length - left.length, known: all.filter((l) => isKnown(p, l.id)).length, next: left[0] };
}

/** It opens the course until it is finished or he skips it. */
export const offersDiagnosis = (ls: readonly CourseLesson[], p: Progress): boolean => !p.skip && !!diagnosis(ls, p).next;

export const skipDiagnosis = (p: Progress): Progress => ({ ...p, skip: true });

/**
 * One answer of the diagnosis. Known: the lesson is not taught, and its questions still come back now and then, the ones not
 * asked here sooner, so a lucky answer is caught. Not known: it stays a lesson to study.
 */
export function diagnose(p: Progress, l: CourseLesson, knew: boolean, now: number): Progress {
  return { ...diagnoseAgain(p, l, knew, now), ...counted(p, now, 1, 0) };
}

/** The same answer put right after a wrong tap: not counted twice. The questions the wrong tap sent to review go back out, unless he has answered them since. */
export function diagnoseAgain(p: Progress, l: CourseLesson, knew: boolean, now: number): Progress {
  const recall = { ...p.recall };
  const asked = probe(l)?.id;
  if (knew) for (const r of l.recall) { const b = r.id === asked ? 2 : 1; recall[r.id] ??= { b, d: inDays(now, GAPS[b]), n: r.id === asked ? 1 : 0, m: 0 }; }
  else for (const r of l.recall) { const m = recall[r.id], n = r.id === asked ? 1 : 0; if (m && m.b === 1 + n && m.n === n && m.m === 0) delete recall[r.id]; }
  return { ...p, diag: { ...p.diag, [l.id]: knew ? 1 : 0 }, recall };
}

/** Where a lesson opens: the step he left, unless it was finished or the lesson got shorter. */
export const stepAt = (l: CourseLesson, p: Progress): number => { const i = p.at[l.id] ?? 0; return i > 0 && i < l.steps.length ? Math.floor(i) : 0; };

function counted(p: Progress, now: number, n: number, l: number): Pick<Progress, 'days' | 'last'> {
  const k = tokyoDay(now);
  const d = p.days[k] ?? { n: 0, l: 0 };
  return { days: { ...p.days, [k]: { n: d.n + n, l: d.l + l } }, last: now };
}

export const moveTo = (p: Progress, id: string, step: number): Progress => ({ ...p, at: { ...p.at, [id]: step } });

/** Its questions enter review, first due tomorrow. Reading a lesson again leaves their schedule alone. */
export function finish(p: Progress, l: CourseLesson, now: number): Progress {
  const recall = { ...p.recall };
  for (const r of l.recall) recall[r.id] ??= { b: 0, d: inDays(now, GAPS[0]), n: 0, m: 0 };
  return { ...p, done: { ...p.done, [l.id]: p.done[l.id] ?? now }, at: { ...p.at, [l.id]: 0 }, recall, ...counted(p, now, 0, 1) };
}

/** Known moves it one gap further; not known starts it over tomorrow, and a lesson passed in the diagnosis is taught after all. */
export function answer(p: Progress, id: string, knew: boolean, now: number, lesson?: string): Progress {
  const m = p.recall[id] ?? { b: 0, d: '', n: 0, m: 0 };
  const b = knew ? Math.min(m.b + 1, GAPS.length - 1) : 0;
  const diag = !knew && lesson && isKnown(p, lesson) ? { ...p.diag, [lesson]: 0 } : p.diag;
  return { ...p, diag, recall: { ...p.recall, [id]: { b, d: inDays(now, GAPS[b] as number), n: m.n + 1, m: m.m + (knew ? 0 : 1) } }, ...counted(p, now, 1, 0) };
}

export interface Due extends Recall { lesson: string; of: string }
/** Questions due by today, the longest overdue first. One whose lesson changed or went away is not asked. */
export function dueNow(ls: readonly CourseLesson[], p: Progress, now: number): Due[] {
  const today = tokyoDay(now);
  return ls.flatMap((l) => l.recall.flatMap((r): (Due & { d: string })[] => { const m = p.recall[r.id]; return m && m.d <= today ? [{ ...r, lesson: l.title, of: l.id, d: m.d }] : []; }))
    .sort((a, b) => a.d.localeCompare(b.d)).map(({ d: _d, ...r }) => r);
}

/** The day the next question comes back, or null. */
export function nextDue(ls: readonly CourseLesson[], p: Progress): string | null {
  const ids = new Set(ls.flatMap((l) => l.recall.map((r) => r.id)));
  return Object.entries(p.recall).filter(([k]) => ids.has(k)).map(([, m]) => m.d).sort()[0] ?? null;
}

export function streak(p: Progress, now: number): number {
  const on = (i: number) => { const d = p.days[inDays(now, -i)]; return !!d && d.n + d.l > 0; };
  let i = on(0) ? 0 : 1;
  let n = 0;
  while (on(i)) { n++; i++; }
  return n;
}

export const COURSE_HREF = `${ECO_ORIGIN}/nexo-app/#/course`;

/** `eco/course`: what the rest of Nexo shows without reading a lesson. A day's course is one lesson or one review round. */
export function courseSummary(ls: readonly CourseLesson[], p: Progress, now: number): EcoSummary & EcoSummaryExtras {
  const next = nextLesson(ls, p);
  const due = dueNow(ls, p, now).length;
  const ids = new Set(ls.flatMap((l) => l.recall.map((r) => r.id)));
  const marks = Object.entries(p.recall).filter(([k]) => ids.has(k)).map(([, m]) => m.d);
  const soon = [1, 2].map((i) => ({ day: inDays(now, i), i })).map(({ day }) => ({ at: Date.parse(`${day}T00:00:00+09:00`), n: marks.filter((d) => d === day).length })).filter((b) => b.n);
  const today = p.days[tokyoDay(now)];
  const acted = !!today && today.l + today.n > 0;
  const check = offersDiagnosis(ls, p) ? diagnosis(ls, p) : null;
  return {
    v: 1, app: 'course', updatedAt: now, appVersion: 'nexo', dueNow: due, dueSchedule: soon, newToday: next && !today?.l ? 1 : 0, doneToday: today?.n ?? 0,
    streakDays: streak(p, now), lastAnswerAt: p.last,
    headline: (check ? `Diagnosis · ${check.answered} of ${check.total}` : next ? `Lesson ${ls.indexOf(next) + 1} of ${ls.length} · ${next.minutes} min` : 'All lessons done').slice(0, 80),
    primary: { label: 'Open', href: COURSE_HREF }, links: [],
    todayTarget: next || due || acted ? 1 : 0, todayDone: today && (today.l > 0 || (today.n > 0 && due === 0)) ? 1 : 0,
  };
}

export type Inline = { t: 'text' | 'b' | 'i' | 'code'; s: string };
export type Block = { t: 'p'; c: Inline[] } | { t: 'ul'; items: Inline[][] };

/** The small subset of 11.3: bold, italic, code. Anything unclosed stays as it was typed. */
export function inline(s: string): Inline[] {
  const out: Inline[] = [];
  const re = /`([^`]+)`|\*\*([^*]+)\*\*|\*([^*\s](?:[^*]*[^*\s])?)\*/g;
  let i = 0;
  for (const m of s.matchAll(re)) {
    if (m.index > i) out.push({ t: 'text', s: s.slice(i, m.index) });
    out.push(m[1] != null ? { t: 'code', s: m[1] } : m[2] != null ? { t: 'b', s: m[2] } : { t: 'i', s: m[3] as string });
    i = m.index + m[0].length;
  }
  if (i < s.length) out.push({ t: 'text', s: s.slice(i) });
  return out;
}

export function blocks(md: string): Block[] {
  const out: Block[] = [];
  for (const para of md.split(/\n\s*\n/)) {
    let text: string[] = [];
    let items: string[] = [];
    const flush = () => {
      if (text.length) out.push({ t: 'p', c: inline(text.join(' ')) });
      if (items.length) out.push({ t: 'ul', items: items.map(inline) });
      text = []; items = [];
    };
    for (const line of para.split('\n').map((l) => l.trim()).filter(Boolean)) {
      if (line.startsWith('- ')) { if (text.length) flush(); items.push(line.slice(2)); }
      else if (items.length) items[items.length - 1] += ` ${line}`;
      else text.push(line);
    }
    flush();
  }
  return out;
}

/** Fude's first screen: what is being written now, how far it is and how long is left. Pure, so every rule is tested. */
import { assignmentHeat, dueDate, type AssignmentHeat } from '../../assignment';
import type { Card } from '../../types';
import { composeProgress, isCompose, STAGES, withComposer } from './compose';
import { docMode, type FudeDoc } from './documents';
import { currentStep, isFlow, STEPS } from './flow';
import { isRow, type Row } from './doclist';
import { progress, type HomeworkSet } from './model';

export interface Work {
  id: string; title: string; full: string; due?: string; touched: string;
  /** Four parts for the bar: how many are behind him, and what the open one is. */
  part: number; stage: string; heat: AssignmentHeat | null;
  /** What a finished or past one says instead of the time left. */
  past?: string;
  /** Not begun: the card it would be started from. `id` is then the card's, not a document's. */
  card?: string;
  words: string;
}

/** Card titles are whole sentences ("Submit the X report in KULMS by Tue 1 Dec"). Here only the thing itself is the name. */
export function shortTitle(raw: string): string {
  const t = raw.trim()
    .replace(/^(assignment|homework|report):\s+/i, '')
    .replace(/^(submit|write|finish|upload|do|prepare)\s+(the\s+)?/i, '')
    .replace(/(:\s|,\s+(submit|due|upload|by)\b|\s+(in|on) KULMS\b|\s+by (mon|tue|wed|thu|fri|sat|sun|\d)).*$/i, '')
    .trim();
  return t.length < 3 ? raw.trim() : t.charAt(0).toUpperCase() + t.slice(1);
}

const DAY = 86_400_000;
/** Flow steps 1 to 5 prepare, 6 and 7 write, 8 and 9 check, 10 submits. */
const flowPart = (step: number): number => (step <= 5 ? 0 : step <= 7 ? 1 : step <= 9 ? 2 : 3);

interface Stage { part: number; stage: string }
function composerStage(key: string, done: number, total: number): Stage {
  const part = Math.max(0, STAGES.findIndex((s) => s.key === key));
  return { part, stage: `${STAGES[part]?.label ?? ''}${key === 'dictate' && total ? `, ${done} of ${total} paragraphs` : ''}` };
}
const stepStage = (n: number): Stage => ({ part: flowPart(n), stage: STEPS[n - 1]?.label ?? '' });
const plainStage = (written: boolean, suggest: boolean): Stage => ({ part: written ? 1 : 0, stage: written ? (suggest ? 'Writing, with suggestions' : 'Writing') : 'Not started' });

function stageOf(d: FudeDoc): Stage {
  if (isCompose(withComposer(d))) {
    const c = d.compose;
    const p = composeProgress(c);
    return composerStage(c?.stage ?? (c?.slots?.length ? 'dictate' : 'prepare'), p.done, p.total);
  }
  return isFlow(d) ? stepStage(currentStep(d)) : plainStage(!!d.text.trim(), docMode(d) === 'suggest');
}
function rowStage(r: Row): Stage {
  if (r.composer) return composerStage(r.composer.stage ?? 'prepare', r.composer.done ?? 0, r.composer.total ?? 0);
  return r.step ? stepStage(r.step) : plainStage(!!(r.words ?? r.chars), r.mode === 'suggest');
}
const characters = (n: number): string => `${n.toLocaleString('en')} characters`;
const wordCount = (n: number): string => `${n.toLocaleString('en')} words`;
const lengthOf = (d: FudeDoc | Row): string => (isRow(d) ? (d.chars ? characters(d.chars) : d.words ? wordCount(d.words) : '')
  : d.text.trim() ? (/[぀-ヿ一-鿿]/.test(d.text.slice(0, 200)) ? characters(d.text.length) : wordCount(d.text.trim().split(/\s+/).length)) : '');

const day = (iso: string): string => dueDate(iso).toLocaleDateString('en-GB', { timeZone: 'Asia/Tokyo', day: 'numeric', month: 'short' });
const heat = (due: string | undefined, now: Date) => (due ? assignmentHeat({ id: '', status: 'open', due } as Card, now) : null);

/** Still being worked on: no deadline and touched in two weeks, or a deadline less than a day behind him. */
function live(due: string | undefined, touched: string, now: Date): boolean {
  if (due) { const t = dueDate(due).getTime(); if (!Number.isNaN(t)) return t > now.getTime() - DAY; }
  return new Date(touched).getTime() > now.getTime() - 14 * DAY;
}

/** A deadline that has gone does not mean it was handed in: while its card is still open it stays in sight, for a month. */
const owed = (due: string | undefined, now: Date): boolean => !!due && dueDate(due).getTime() > now.getTime() - 30 * DAY;

export interface Assignment { id: string; title: string; due?: string; language?: string }

export function works(sets: readonly HomeworkSet[], docs: readonly (FudeDoc | Row)[], now: Date, cards: readonly Assignment[] = []): { open: Work[]; past: Work[] } {
  const open: Work[] = [];
  const past: Work[] = [];
  const waiting = new Set(cards.filter((c) => owed(c.due, now)).map((c) => c.id));
  const isOpen = (x: { cardId?: string | undefined; due?: string | undefined; updatedAt: string }) => (!!x.cardId && waiting.has(x.cardId)) || live(x.due, x.updatedAt, now);
  for (const d of docs) {
    if (d.deleted) continue;
    const sent = isRow(d) ? d.submittedAt : d.flow?.submittedAt;
    const w: Work = { id: d.id, title: shortTitle(d.title), full: d.title, touched: d.updatedAt, ...(d.due ? { due: d.due } : {}), ...(isRow(d) ? rowStage(d) : stageOf(d)), heat: heat(d.due, now), words: lengthOf(d) };
    if (sent) past.push({ ...w, past: `Submitted ${day(sent)}` });
    else if (isOpen(d)) open.push(w);
    else past.push({ ...w, past: d.due ? `Was due ${day(d.due)}` : `Last opened ${day(d.updatedAt)}` });
  }
  for (const s of sets) {
    if (s.deleted) continue;
    const p = progress(s);
    const all = p.total > 0 && p.answered === p.total;
    const w: Work = { id: s.id, title: shortTitle(s.title), full: s.title, touched: s.updatedAt, ...(s.due ? { due: s.due } : {}), heat: heat(s.due, now), words: '',
      part: p.total === 0 ? 0 : all ? 3 : 1, stage: p.total === 0 ? 'Add the questions' : all ? 'All answered' : `${p.answered} of ${p.total} answered` };
    if (isOpen(s)) open.push(w);
    else past.push({ ...w, past: s.due ? `Was due ${day(s.due)}` : `Last opened ${day(s.updatedAt)}` });
  }
  const begun = new Set([...docs, ...sets].map((x) => x.cardId));
  for (const c of cards) {
    if (begun.has(c.id) || !(waiting.has(c.id) || live(c.due, now.toISOString(), now))) continue;
    open.push({ id: c.id, card: c.id, title: shortTitle(c.title), full: c.title, touched: '', ...(c.due ? { due: c.due } : {}), part: 0, stage: 'Not started', heat: heat(c.due, now), words: '' });
  }
  const t = (w: Work) => (w.due ? dueDate(w.due).getTime() : Infinity);
  open.sort((a, b) => t(a) - t(b) || (a.touched < b.touched ? 1 : -1));
  past.sort((a, b) => ((a.due ?? a.touched) < (b.due ?? b.touched) ? 1 : -1));
  return { open, past };
}

/** "3 days left" on a list, not "3 days 4 h left". */
export function leftShort(h: AssignmentHeat): string {
  if (h.hoursLeft < 48) return h.label;
  return `${Math.floor(h.hoursLeft / 24)} days left`;
}

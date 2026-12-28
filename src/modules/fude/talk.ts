/**
 * Fude's Talk view: the whole report and one message box. He says a passage, tells it what to change, or asks; the helper
 * (relaunch/talk_core.py) places it at once and answers in a line. Every change keeps what was there, so Undo is exact.
 */
import { headingless, jaChars } from './lengths';
import { isMine, ownText, piecesOf, type Compose, type Fix, type Slot } from './compose';

export interface TurnChange {
  /** `draft` rewords a paragraph that is still the draft's; `layout` moves paragraph borders and changes no word. */
  op: 'set' | 'insert' | 'remove' | 'approve' | 'draft' | 'layout';
  slot: string;
  was?: string;
  /** What the change left there: the paragraph's words, or for `layout` the whole report. */
  now?: string | { id: string; text: string }[];
  before?: { yours?: string | null | Record<string, string>; keep?: boolean | string[]; pieces?: string[]; slot?: Slot; index?: number; text?: string; slots?: Slot[] };
  /** The paragraphs a `layout` changed. */
  touched?: string[];
  fixes?: Fix[];
  /** Changes it wanted to make to his words that were more than a repair: not made, offered here. */
  left?: Fix[];
}
export interface Turn {
  id: string;
  order: number;
  said: string;
  status: 'requested' | 'working' | 'ready' | 'error';
  at: string;
  /** The paragraph he was at when he sent it. */
  slot?: string;
  room?: { words: number; min?: number; max?: number };
  kind?: 'passage' | 'instruction' | 'question' | 'approve' | 'undo';
  reply?: string;
  ask?: string;
  flags?: string[];
  suggest?: { slot: string; text: string; used?: boolean };
  changes?: TurnChange[];
  undone?: boolean;
}

export const turnsOf = (c: Compose | undefined): Turn[] => Object.values(c?.turns ?? {}).sort((a, b) => a.order - b.order);

export const nextOrder = (c: Compose | undefined): number => Math.max(0, ...turnsOf(c).map((t) => t.order)) + 1;

/** Where a message's answer is shown: under the paragraph it changed, else the one it is about. */
export function turnSlot(c: Compose | undefined, t: Turn): string | undefined {
  const have = new Set((c?.slots ?? []).map((s) => s.id));
  const ids = [...(t.changes ?? []).map((x) => x.slot).reverse(), t.suggest?.slot, t.slot, c?.current];
  return ids.find((x) => !!x && have.has(x));
}

/** A patch for `compose` that puts words in a paragraph: his own edit, or a version he accepted. Accepted pieces are already in the words. */
export function setWords(c: Compose, slot: string, text: string): Record<string, unknown> {
  const out: Record<string, unknown> = { [`yours.${slot}`]: text.trim() };
  for (const p of piecesOf(c, slot)) if (p.status === 'accepted') out[`pieces.${p.id}.status`] = 'merged';
  return out;
}

/** The change those words make, in the form Undo reads. */
export function changeOf(c: Compose, slot: string, text: string): TurnChange {
  const s = (c.slots ?? []).find((x) => x.id === slot);
  return { op: 'set', slot, was: ownText(c, slot) || (s?.text ?? ''), now: text.trim(), before: { yours: c.yours?.[slot] ?? null, keep: !!c.keep?.includes(slot), pieces: piecesOf(c, slot).filter((p) => p.status === 'accepted').map((p) => p.id) } };
}

/** The paragraphs a message changed that are still there, in reading order. */
export function changedSlots(c: Compose | undefined, t: Turn): string[] {
  const ids = new Set((t.changes ?? []).flatMap((x) => (x.op === 'approve' ? [] : x.op === 'layout' ? x.touched ?? [] : [x.slot])));
  return (c?.slots ?? []).filter((s) => ids.has(s.id)).map((s) => s.id);
}

/** A change over the report, not one paragraph: its answer stands above the text, with the changed paragraphs marked. */
export const isGeneral = (t: Turn): boolean => !t.undone && ((t.changes ?? []).some((x) => x.op === 'layout') || new Set((t.changes ?? []).filter((x) => x.op !== 'approve').map((x) => x.slot)).size > 1);

/** The patch that takes a message's changes back, or null when he changed one of those paragraphs since. */
export function undoPatch(c: Compose, t: Turn): Record<string, unknown> | null {
  const changes = t.changes ?? [];
  if (!changes.length || t.undone) return null;
  let slots = [...(c.slots ?? [])];
  let keep = [...(c.keep ?? [])];
  let yours = { ...(c.yours ?? {}) };
  const pieces = { ...(c.pieces ?? {}) };
  const out: Record<string, unknown> = { [`turns.${t.id}.undone`]: true };
  const back = (ids: string[] | undefined) => { for (const p of ids ?? []) { const q = pieces[p]; if (q) { pieces[p] = { ...q, status: 'accepted' }; out[`pieces.${p}.status`] = 'accepted'; } } };
  const here = (): Compose => ({ ...c, slots, keep, yours, pieces });
  const words = (id: string) => ownText(here(), id) || (slots.find((s) => s.id === id)?.text ?? '');
  for (const x of [...changes].reverse()) {
    if ((x.op === 'set' || x.op === 'insert') && ownText(here(), x.slot) !== x.now) return null;
    if (x.op === 'draft' && words(x.slot) !== x.now) return null;
    if (x.op === 'set') {
      if (typeof x.before?.yours === 'string') yours[x.slot] = x.before.yours; else delete yours[x.slot];
      back(x.before?.pieces);
    } else if (x.op === 'draft') slots = slots.map((s) => (s.id === x.slot ? { ...s, text: x.before?.text ?? '' } : s));
    else if (x.op === 'layout') {
      const was = Array.isArray(x.now) ? x.now : [];
      if (was.length !== slots.length || was.some((w, i) => w.id !== slots[i]?.id || w.text !== words(w.id))) return null;
      slots = [...(x.before?.slots ?? slots)];
      yours = { ...((x.before?.yours as Record<string, string> | undefined) ?? {}) };
      keep = Array.isArray(x.before?.keep) ? [...x.before.keep] : [];
      back(x.before?.pieces);
    } else if (x.op === 'approve') keep = keep.filter((k) => k !== x.slot);
    else if (x.op === 'insert') { slots = slots.filter((s) => s.id !== x.slot); delete yours[x.slot]; }
    else if (x.op === 'remove' && x.before?.slot) slots.splice(Math.min(x.before.index ?? slots.length, slots.length), 0, x.before.slot);
  }
  out.slots = slots;
  out.keep = keep;
  out.yours = yours;
  const first = changes[0]?.slot;
  if (!isGeneral(t) && first && slots.some((s) => s.id === first)) out.current = first;
  else if (!slots.some((s) => s.id === c.current)) out.current = slots.find((s) => s.kind === 'para')?.id;
  return out;
}

/** What one paragraph said before a change over the report, when it can still go back on its own. New borders only go back together. */
export function before(c: Compose, t: Turn, slot: string): string | undefined {
  if (!isGeneral(t) || (t.changes ?? []).some((x) => x.op === 'layout')) return undefined;
  const mine = (t.changes ?? []).filter((x) => x.slot === slot);
  const x = mine[0];
  return mine.length === 1 && x && (x.op === 'draft' || x.op === 'set') && x.was !== undefined && undoPatch(c, { ...t, changes: [x] }) ? x.was : undefined;
}

/** Take back that one paragraph and keep the rest of the change. */
export function undoOne(c: Compose, t: Turn, slot: string): Record<string, unknown> | null {
  const x = (t.changes ?? []).find((y) => y.slot === slot);
  const p = x ? undoPatch(c, { ...t, changes: [x] }) : null;
  if (!p) return null;
  delete p[`turns.${t.id}.undone`];
  delete p.current;
  return { ...p, [`turns.${t.id}.changes`]: (t.changes ?? []).filter((y) => y !== x) };
}

/** Said by the button; the helper only moves borders for it, so no word can change. */
export const UNEVEN = 'Merge and split the paragraphs so their lengths are clearly uneven. Keep every word.';

/** The next paragraph still in the draft's wording after this one, going round once. */
export function nextDraft(c: Compose, after: string): string | undefined {
  const paras = (c.slots ?? []).filter((s) => s.kind === 'para');
  const i = paras.findIndex((s) => s.id === after);
  return [...paras.slice(i + 1), ...paras.slice(0, i + 1)].find((s) => s.id !== after && !isMine(c, s))?.id;
}

/** He takes a version offered in an answer (or one repair it left out). The change joins that answer, so its Undo covers it. */
export function takeWords(c: Compose, t: Turn, slot: string, text: string): Record<string, unknown> {
  return {
    ...setWords(c, slot, text),
    [`turns.${t.id}.changes`]: [...(t.changes ?? []), changeOf(c, slot, text)],
    ...(t.suggest?.slot === slot && t.suggest.text === text ? { [`turns.${t.id}.suggest.used`]: true } : {}),
    current: nextDraft(c, slot) ?? slot,
  };
}

/** How far the text is from the aim, in the fewest words. */
export function roomText(words: number, range?: { min?: number; max?: number }): { text: string; over: boolean } {
  const over = range?.max !== undefined && words > range.max;
  if (over) return { text: `${words} words · ${words - (range?.max ?? 0)} over`, over };
  if (range?.min !== undefined && words < range.min) return { text: `${words} words · ${range.min - words} short`, over: false };
  return { text: range?.max !== undefined ? `${words} words · ${range.max - words} left` : `${words} words`, over: false };
}

// ---- the text that is submitted ----------------------------------------------------------------------------------
/** The ways a course may count a Japanese text. */
export function countRows(t: string): { label: string; n: number }[] {
  const s = t.trim().replace(/\r/g, '');
  return [
    { label: 'Without spaces or line breaks', n: jaChars(s) },
    { label: 'With both', n: Array.from(s).length },
    { label: 'Without the headings', n: jaChars(headingless(s)) },
  ];
}

export interface PasteCheck { same: boolean; ours?: string; theirs?: string }
/** What he pasted back from the submission page against the final text. The page's own words around it do not matter, nor does spacing. */
export function pasteCheck(final: string, pasted: string): PasteCheck {
  const a = Array.from(final.replace(/\s+/g, ''));
  const all = pasted.replace(/\s+/g, '');
  if (all.includes(a.join(''))) return { same: true };
  const head = a.slice(0, 12).join('');
  const b = Array.from(all.slice(Math.max(0, all.indexOf(head))));
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  const from = Math.max(0, i - 12);
  return { same: false, ours: a.slice(from, i + 14).join(''), theirs: b.slice(from, i + 14).join('') };
}

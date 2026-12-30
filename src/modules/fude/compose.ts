/**
 * Fude v3, the composer: a draft, then his dictated rewrite piece by piece, each piece cleaned with minimal edits, building
 * up the final text paragraph by paragraph. Pure, so every rule is tested. The screen is Compose.tsx; the cleaning is done by
 * the helper (relaunch/compose_core.py), which returns only a list of fixes and builds the clean text from them.
 */
import { enWords, englishWordTarget, parseJaBudget } from './lengths';
import type { Budget, Profile } from './profiles';
import type { Turn } from './talk';

export type Stage = 'prepare' | 'dictate' | 'check' | 'submit';
export const STAGES: { key: Stage; label: string }[] = [
  { key: 'prepare', label: 'Prepare' },
  { key: 'dictate', label: 'Write' },
  { key: 'check', label: 'Check' },
  { key: 'submit', label: 'Submit' },
];

export interface Slot { id: string; kind: 'heading' | 'para'; text: string }
export type FixWhy = 'slip' | 'grammar' | 'fact';
export interface Fix { from: string; to: string; why: FixWhy; note: string }
export interface PieceOption { id: string; find: string; suggest: string; kind: 'idiom' | 'meaning' | 'clarity'; note: string; decision?: 'accept' | 'reject' }
export interface FactFlag { claim: string; status: 'supported' | 'unconfirmed' | 'contradicted'; quote: string; note: string }
export type PieceStatus = 'requested' | 'working' | 'ready' | 'error' | 'accepted' | 'discarded'
  /** Its words went into the paragraph through Talk; kept so Undo can bring it back. */
  | 'merged';
export interface Piece {
  id: string;
  slot: string;
  order: number;
  /** What the phone's speech-to-text gave, exactly. */
  heard: string;
  status: PieceStatus;
  /** Built by the helper from `heard` and `fixes` only. */
  clean?: string;
  fixes?: Fix[];
  /** Fixes the model proposed that could not be placed; shown so nothing is hidden. */
  dropped?: (Fix & { reason?: string })[];
  options?: PieceOption[];
  facts?: FactFlag[];
  /** The words that go into the paragraph: the clean text with his accepted options, or his own edit of it. */
  text?: string;
  message?: string;
  at?: string;
}
/** A change to a piece; `undefined` removes the field. */
export type PiecePatch = { [K in keyof Piece]?: Piece[K] | undefined };

export interface Compose {
  v: 3;
  stage?: Stage;
  /** The first draft, as pasted or written. Split into `slots` when dictation starts. */
  draft?: string;
  slots?: Slot[];
  pieces?: Record<string, Piece>;
  /** Paragraphs he chose to keep in the draft's wording. */
  keep?: string[];
  /** The paragraph open in the Dictate stage. */
  current?: string;
  /** Talk is in use: a paragraph he has not touched counts with the draft's wording, because skipped means unchanged. */
  talk?: boolean;
  view?: 'talk' | 'para';
  /** A paragraph as Talk or his own edit left it, by slot. Pieces accepted later in the Paragraph view follow it. */
  yours?: Record<string, string>;
  turns?: Record<string, Turn>;
  /** He went back to the old ten-step screen for this document. */
  off?: boolean;
}

export const isCompose = (d: { compose?: Compose | undefined }): boolean => !!d.compose && !d.compose.off;

/**
 * An assignment nobody has written in yet opens in the composer, also when it was made before the composer existed. Nothing is
 * stored until he does something; one with text, or handed in, or sent back to the old screen, stays as it is.
 */
export function withComposer<T extends { compose?: Compose | undefined; flow?: { submittedAt?: string | undefined } | undefined; text?: string }>(d: T): T {
  return d.compose || !d.flow || d.flow.submittedAt || (d.text ?? '').trim() ? d : { ...d, compose: { v: 3, stage: 'prepare' } };
}

/** A paragraph can hold a list, one item to a line. */
export const LINES = { whiteSpace: 'pre-wrap' } as const;

export const newId = (p: string): string => `${p}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

/** A line that reads as a heading: numbered ("1. Lecture Content"), bracketed (【考察】), markdown, or short with no full stop. */
export function isHeading(line: string): boolean {
  const l = line.trim();
  if (!l || l.length > 70) return false;
  if (/^#{1,4}\s/.test(l) || /^【.+】$/.test(l)) return true;
  if (/^(\d+|[IVX]+)[.)]\s+\S/.test(l) && !/[.!?。]$/.test(l) && l.split(/\s+/).length <= 8) return true;
  return !/[.!?。,:;]$/.test(l) && l.split(/\s+/).length <= 6 && /^[A-Z【\d]/.test(l);
}

const BULLET = /^\s*(?:[-*]\s+|[•・]\s*)\S/;
const NUMBERED = /^\s*\d+[.)]\s+\S/;

/** The draft as paragraphs and headings, in order. Lists keep one line for each item. A blank line separates paragraphs; a heading line is its own slot. */
export function splitDraft(draft: string, id: () => string = () => newId('s')): Slot[] {
  const out: Slot[] = [];
  for (const block of (draft ?? '').replace(/\r/g, '').split(/\n\s*\n/)) {
    const lines = block.split('\n').filter((l) => l.trim());
    // Two numbered lines in a row are a list, not two headings.
    const numbered = (i: number) => NUMBERED.test(lines[i] ?? '');
    const item = (i: number) => BULLET.test(lines[i] ?? '') || (numbered(i) && (numbered(i - 1) || numbered(i + 1)));
    let para = '';
    let listed = false;
    const flush = () => { if (para.trim()) out.push({ id: id(), kind: 'para', text: para.trim() }); para = ''; };
    for (const [i, raw] of lines.entries()) {
      const l = raw.trim();
      const it = item(i);
      if (!it && isHeading(l)) { flush(); listed = false; out.push({ id: id(), kind: 'heading', text: l.replace(/^#{1,4}\s+/, '') }); continue; }
      // The line after an item goes on with that item when it is indented or starts small; else the paragraph goes on under the list.
      const own: boolean = it || (listed && !/^\s/.test(raw) && !/^[a-z(]/.test(l));
      para += `${para ? (own ? '\n' : ' ') : ''}${it ? raw.trimEnd() : l}`;
      listed = it || (listed && !own);
    }
    flush();
  }
  return out;
}

export const piecesOf = (c: Compose | undefined, slot: string): Piece[] =>
  Object.values(c?.pieces ?? {}).filter((p) => p.slot === slot && p.status !== 'discarded' && p.status !== 'merged').sort((a, b) => a.order - b.order);

export const acceptedOf = (c: Compose | undefined, slot: string): Piece[] => piecesOf(c, slot).filter((p) => p.status === 'accepted');

/** The clean text with only the options he accepted put in. Options he did not answer keep his words. */
export function applyOptions(clean: string, options: PieceOption[] | undefined): string {
  let t = clean;
  for (const o of options ?? []) {
    if (o.decision !== 'accept') continue;
    const i = t.indexOf(o.find);
    if (i >= 0) t = t.slice(0, i) + o.suggest + t.slice(i + o.find.length);
  }
  return t;
}

/** What a piece contributes: his own edit when he made one, else the clean text with his accepted options. */
export const pieceWords = (p: Piece): string => (p.text ?? applyOptions(p.clean ?? p.heard, p.options)).trim();

/** His own words for a paragraph, or '' while it still has the draft's. */
export const ownText = (c: Compose | undefined, id: string): string =>
  [(c?.yours?.[id] ?? '').trim(), ...acceptedOf(c, id).map(pieceWords)].filter(Boolean).join(' ');

/** A paragraph the source check opened for him. Its text is a note to write from, so it never counts as the report's own. */
export const SOURCE_NOTE = 'From your sources:';
export const isNote = (s: Slot): boolean => s.kind === 'para' && s.text.startsWith(SOURCE_NOTE);

/** He said it, edited it, or said the draft is fine as it is. */
export const isMine = (c: Compose | undefined, s: Slot): boolean => s.kind === 'heading' || !!ownText(c, s.id) || (!isNote(s) && !!c?.keep?.includes(s.id));

/** A paragraph's text in the report: his words, else the draft's when he kept it or works in Talk, else nothing. */
export function slotText(c: Compose | undefined, s: Slot): string {
  if (s.kind === 'heading') return s.text;
  return ownText(c, s.id) || (!isNote(s) && (c?.talk || c?.keep?.includes(s.id)) ? s.text : '');
}

/** The full text: headings and paragraphs, a blank line between. A paragraph with nothing yet is left out. */
export function assemble(c: Compose | undefined): string {
  return (c?.slots ?? []).map((s) => slotText(c, s)).filter((t) => t.trim()).join('\n\n');
}

/** Nexo opens a report's card before he has the assignment page, with a list that says the instructions are "to paste here". Until
 *  he pastes them, on the card or in the box, the request is not filled in. The PC (fude_new.py) takes these words out once he has. */
const ASKS_FOR_PAGE = /to paste here|\bpaste (?:the|this|that|your)\b[^.\n]{0,60}\b(?:here|card)\b/i;
export function requestState(d: { requirements?: string | undefined; fromCard?: { requirements?: string } | undefined }): 'empty' | 'waiting' | 'filled' {
  const t = (d.requirements ?? '').trim();
  if (!t) return 'empty';
  const ask = ASKS_FOR_PAGE.exec(t);
  const card = (d.fromCard?.requirements ?? '').trim();
  // An older document does not know what its card said. There the request to paste is the last thing in the box, with nothing under it.
  return ask && (card ? t === card : t.length - ask.index - ask[0].length < 40) ? 'waiting' : 'filled';
}

/**
 * The Prepare section to open: the first one not properly done, so the screen never starts at the draft over an empty request
 * or missing input (his report, 24 Dec 2026). Research is optional. A draft already written or being dictated opens the draft.
 */
export function prepareSection(x: { hasDraft: boolean; hasRequest: boolean; sources: number; ownMissing: number }): 1 | 2 | 4 {
  if (x.hasDraft) return 4;
  if (!x.hasRequest) return 1;
  return x.sources === 0 || x.ownMissing > 0 ? 2 : 4;
}

export interface ComposeProgress { done: number; total: number; waiting: number; review: number }
export function composeProgress(c: Compose | undefined): ComposeProgress {
  const paras = (c?.slots ?? []).filter((s) => s.kind === 'para');
  const pieces = Object.values(c?.pieces ?? {});
  return {
    done: paras.filter((s) => isMine(c, s)).length,
    total: paras.length,
    waiting: pieces.filter((p) => p.status === 'requested' || p.status === 'working').length,
    review: pieces.filter((p) => p.status === 'ready' || p.status === 'error').length,
  };
}

/** The paragraph to open: the one he had open, else the first without his words yet, else the first. */
export function currentSlot(c: Compose | undefined): Slot | undefined {
  const paras = (c?.slots ?? []).filter((s) => s.kind === 'para');
  return paras.find((s) => s.id === c?.current) ?? paras.find((s) => !isMine(c, s)) ?? paras[0];
}

/** The heading a paragraph sits under, for the label above it. */
export function headingOf(c: Compose | undefined, slotId: string): string | undefined {
  let h: string | undefined;
  for (const s of c?.slots ?? []) { if (s.kind === 'heading') h = s.text; if (s.id === slotId) return h; }
  return undefined;
}

/** A new empty paragraph after `afterId`, for something the draft does not have (a section found missing). */
export function insertSlot(slots: Slot[], afterId: string, slot: Slot): Slot[] {
  const i = slots.findIndex((s) => s.id === afterId);
  return i < 0 ? [...slots, slot] : [...slots.slice(0, i + 1), slot, ...slots.slice(i + 1)];
}

/** The clean text cut into plain runs and the runs a fix put there, so each change can be shown with its reason. */
export interface Seg { text: string; fix?: Fix }
export function fixSegments(clean: string, fixes: Fix[] | undefined): Seg[] {
  const out: Seg[] = [];
  let pos = 0;
  for (const f of fixes ?? []) {
    if (!f.to) continue;
    const i = clean.indexOf(f.to, pos);
    if (i < 0) continue;
    if (i > pos) out.push({ text: clean.slice(pos, i) });
    out.push({ text: f.to, fix: f });
    pos = i + f.to.length;
  }
  if (pos < clean.length) out.push({ text: clean.slice(pos) });
  return out;
}

export const WHY_LABEL: Record<FixWhy, string> = { slip: 'Misheard', grammar: 'Grammar', fact: 'Fact' };
export const OPTION_LABEL: Record<PieceOption['kind'], string> = { idiom: 'Wording', meaning: 'Meaning', clarity: 'Clarity' };

// ---- the final check, the parts that need no model ------------------------------------------------------------------
export interface LocalCheck { key: string; label: string; ok: boolean; detail: string[] }

const ABBR_KNOWN = new Set(['DNA', 'RNA', 'mRNA', 'SARS-CoV-2', 'COVID-19', 'UK', 'US', 'USA']);
/** Abbreviations and whether each is spelled out where it first appears ("…microscopy, or cryo-EM", "(RSV)", "RSV (respiratory…)"). */
export function abbreviations(text: string): { abbr: string; defined: boolean }[] {
  const out: { abbr: string; defined: boolean }[] = [];
  const re = /(?<![\w-])((?:[A-Za-z0-9]+-)*[A-Za-z0-9]+)(?![\w-])/g;
  for (const m of text.matchAll(re)) {
    const tok = m[1] ?? '';
    if (!tok.split('-').some((part) => /^[A-Z][A-Z0-9]*[A-Z][A-Z0-9]*$/.test(part) || /^[A-Z]{2,}\d*$/.test(part))) continue;
    if (out.some((o) => o.abbr === tok)) continue;
    const i = m.index ?? 0;
    const before = text.slice(Math.max(0, i - 40), i);
    const after = text.slice(i + tok.length, i + tok.length + 3);
    const letters = tok.replace(/[^A-Z]/g, '');
    const initials = before.split(/\s+/).filter(Boolean).slice(-letters.length - 2).map((w) => w[0]?.toUpperCase()).join('');
    const defined = ABBR_KNOWN.has(tok) || /\bor\s+$/i.test(before) || /\(\s*$/.test(before) || /^\s*\(/.test(after) || (letters.length >= 2 && initials.includes(letters));
    out.push({ abbr: tok, defined });
  }
  return out;
}

const STOP = new Set('the a an of and or to in on for with as by at from that this these those it its is was were be been are which who also not only but than then so such into about can could has have had more most very how what when while there their they them we our my i me lecture lecturer lectures report'.split(' '));

/** Wording that repeats: paragraphs that open the same way, and three-word phrases used three times or more. */
export function repeats(text: string): string[] {
  const paras = text.split(/\n\s*\n/).map((p) => p.trim()).filter((p) => p.split(/\s+/).length > 8);
  const out: string[] = [];
  const openers = new Map<string, number>();
  for (const p of paras) {
    const k = p.split(/\s+/).slice(0, 2).join(' ').toLowerCase().replace(/[^a-z' ]/g, '');
    openers.set(k, (openers.get(k) ?? 0) + 1);
  }
  for (const [k, n] of openers) if (n >= 2) out.push(`${n} paragraphs open with “${k}”`);
  const words = text.toLowerCase().match(/[a-z][a-z'-]*/g) ?? [];
  const grams = new Map<string, number>();
  for (let i = 0; i + 2 < words.length; i++) {
    const g = words.slice(i, i + 3);
    if (g.filter((w) => !STOP.has(w)).length < 2) continue;
    const k = g.join(' ');
    grams.set(k, (grams.get(k) ?? 0) + 1);
  }
  for (const [k, n] of [...grams].sort((a, b) => b[1] - a[1])) if (n >= 3) out.push(`“${k}” ${n} times`);
  const content = new Map<string, number>();
  for (const w of words) if (w.length >= 6 && !STOP.has(w)) content.set(w, (content.get(w) ?? 0) + 1);
  const total = words.length || 1;
  for (const [w, n] of [...content].sort((a, b) => b[1] - a[1]).slice(0, 3)) if (n >= 6 && n / total > 0.008) out.push(`“${w}” ${n} times`);
  return out.slice(0, 8);
}

/** The word range to aim for: the document's own budget, else the English equivalent of the course's Japanese range. */
export function wordRange(d: { budget?: Budget | undefined; requirements?: string | undefined; flow?: { lectureLanguage?: string } | undefined }): { min?: number; max?: number } | undefined {
  if (d.budget?.unit === 'words' && (d.budget.min || d.budget.max)) return { ...(d.budget.min ? { min: d.budget.min } : {}), ...(d.budget.max ? { max: d.budget.max } : {}) };
  const ja = parseJaBudget(d.requirements);
  return ja && d.flow?.lectureLanguage === 'ja' ? englishWordTarget(ja) : undefined;
}

/** What a document's counter measures against: its own length, else the course's as its request states it, else the profile's. */
export function budgetFor(d: Parameters<typeof wordRange>[0], profile: Pick<Profile, 'lang' | 'budget'>): Budget | undefined {
  const r = d.budget || profile.lang !== 'en' ? undefined : wordRange(d);
  return d.budget ?? (r ? { unit: 'words', ...r } : profile.budget);
}

export function localChecks(text: string, range?: { min?: number; max?: number }, notDictated = 0): LocalCheck[] {
  if (!text.trim()) return [{ key: 'length', label: 'Nothing written yet', ok: false, detail: [] }];
  const words = enWords(text);
  // The dash of a range (10–20 °C, 2019–2021) is not punctuation; as a figure dash it reads the same and is not counted.
  const ranges = text.replace(/(\d[^\S\n]?)–(?=[^\S\n]?\d)/g, '$1\u2012');
  const dashes = [...ranges.matchAll(/[^\n]{0,30}(?:—|–|\S[^\S\n]+-[^\S\n])[^\n]{0,30}/g)].map((m) => `…${m[0].trim()}…`);
  const abbr = abbreviations(text).filter((a) => !a.defined).map((a) => `${a.abbr} is not spelled out where it first appears`);
  const rep = repeats(text);
  const lenOk = !range || ((range.min === undefined || words >= range.min) && (range.max === undefined || words <= range.max));
  return [
    { key: 'dictated', label: notDictated ? `${notDictated} paragraph${notDictated === 1 ? '' : 's'} still in the draft's wording` : 'Every paragraph is yours', ok: notDictated === 0, detail: [] },
    { key: 'length', label: `${words} words${range ? ` (aim ${range.min ?? 0}–${range.max ?? '…'})` : ''}`, ok: lenOk, detail: [] },
    { key: 'dashes', label: dashes.length ? `${dashes.length} dash${dashes.length === 1 ? '' : 'es'} used as punctuation` : 'No em dashes', ok: !dashes.length, detail: dashes },
    { key: 'abbr', label: abbr.length ? `${abbr.length} abbreviation${abbr.length === 1 ? '' : 's'} not defined` : 'Abbreviations defined', ok: !abbr.length, detail: abbr },
    { key: 'repeats', label: rep.length ? 'Wording that repeats' : 'No repeated wording found', ok: !rep.length, detail: rep },
  ];
}

/** What the assignment check found, as one line for Submit: the last screen before a report is handed in must say when a part was never checked. */
export function requirementsLine(ac: { status: string; text?: string; items?: { status: string }[] } | undefined, text: string): LocalCheck {
  const line = (label: string, ok = false): LocalCheck => ({ key: 'requirements', label, ok, detail: [] });
  if (ac?.status === 'requested' || ac?.status === 'working') return line('Requirements are being checked');
  if (ac?.status !== 'ready') return line('Requirements not checked');
  if ((ac.text ?? '').trim() !== text.trim()) return line('The text changed after the requirements check');
  const open = (ac.items ?? []).filter((i) => i.status !== 'met').length;
  if (!(ac.items ?? []).length) return line('The check found no requirements to compare with');
  return open ? line(`${open} requirement${open === 1 ? '' : 's'} not fully met`) : line('Every requirement is met', true);
}

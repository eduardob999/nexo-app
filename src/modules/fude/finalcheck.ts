/**
 * The final check in Submit: a short talk about the exact text he is about to hand in, answered by relaunch/final_core.py with the
 * assignment, the lecture and his notes beside it. It says first whether to submit. A fix changes the report only when he taps it.
 */
import { ownText, slotText, type Compose } from './compose';
import type { FudeDoc } from './documents';
import { setWords } from './talk';

export interface FinalFix { find: string; to: string; why: string; must: boolean; used?: boolean }
export interface FinalTurn {
  id: string;
  order: number;
  /** Empty when he only asked for the check. */
  said: string;
  /** The text as it was when he asked. */
  text: string;
  status: 'requested' | 'working' | 'ready' | 'error';
  at: string;
  verdict?: 'submit' | 'fix' | 'page' | 'answer';
  reply?: string;
  fixes?: FinalFix[];
  asks?: { what: string; ok: boolean; note: string }[];
  checked?: number;
  unsure?: { said: string; source: string }[];
  page?: { same: boolean; ours?: string; theirs?: string };
}

export const finalTurns = (d: Pick<FudeDoc, 'finalChat'>): FinalTurn[] => Object.values(d.finalChat ?? {}).sort((a, b) => a.order - b.order);

export const VERDICT: Record<'submit' | 'fix' | 'page', string> = { submit: 'Ready to submit', fix: 'Fix this first', page: 'The text is fine. One thing left on the page' };

/** The last check of the text itself, and whether it still speaks of the text on the screen. */
export function lastCheck(d: Pick<FudeDoc, 'finalChat'>, text: string): { turn: FinalTurn; current: boolean } | undefined {
  const turn = finalTurns(d).reverse().find((t) => t.status === 'ready' && !!t.verdict && t.verdict !== 'answer');
  return turn ? { turn, current: turn.text.trim() === text.trim() } : undefined;
}

/** What to save so a fix is in the report, or null when its words are not in one place any more. `compose` for the English, `ja` for the Japanese. */
export function fixPatch(c: Compose | undefined, ja: string | undefined, find: string, to: string): { compose?: Record<string, unknown>; ja?: string } | null {
  const swap = (t: string) => t.split(find).length === 2 ? t.replace(find, () => to) : null;
  if (ja !== undefined) { const t = swap(ja); return t === null ? null : { ja: t }; }
  const hit = (c?.slots ?? []).filter((s) => slotText(c, s).includes(find));
  const s = hit[0];
  if (!c || hit.length !== 1 || !s) return null;
  const t = swap(slotText(c, s));
  if (t === null) return null;
  // A paragraph still in the draft's wording, or a heading, changes where its words are.
  return { compose: s.kind === 'para' && ownText(c, s.id) ? setWords(c, s.id, t) : { slots: (c.slots ?? []).map((x) => (x.id === s.id ? { ...x, text: t } : x)) } };
}

/** Whether what he typed is the submission page, not a question. */
export const looksLikePage = (said: string): boolean => said.replace(/\s+/g, '').length > 600;

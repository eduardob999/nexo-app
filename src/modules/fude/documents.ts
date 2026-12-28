/** Whole-text documents: a report, an email, free writing. One text, one profile (profiles.ts). */
import type { FinalTurn } from './finalcheck';
import type { CardFile } from '../../types';
import type { Budget } from './profiles';
import type { AssignmentCheck, SourcesCheck } from './assignment';
import type { TranslationCheck, TranslationRequest } from './translation';
import type { ContextRequest, Flow } from './flow';
import type { CompareRequest, EditRequest } from './edits';
import type { Compose } from './compose';

/** How the editor behaves: `plain` is the field with counters and a Check button; `suggest` adds live suggestions in the text. */
export type DocMode = 'plain' | 'suggest';
export const DOC_MODES: DocMode[] = ['plain', 'suggest'];
/** A document written before modes existed has none, and is plain. Anything unknown is plain too. */
export const docMode = (d: { mode?: unknown }): DocMode => (d.mode === 'suggest' ? 'suggest' : 'plain');

export interface SelectionRequest {
  status: 'requested' | 'working' | 'ready' | 'stale' | 'error';
  mode: 'rewrite' | 'ask';
  /** The words he selected, exactly as they were in the text. */
  text: string;
  question?: string;
  /** rewrite: the proposed replacement and one line on what changed. ask: the answer. */
  fix?: string;
  msg?: string;
  reply?: string;
  message?: string;
  at?: string;
}

export interface FudeDoc {
  id: string;
  title: string;
  profile: string;
  mode?: DocMode;
  text: string;
  due?: string;
  /** Overrides the profile's budget for this document (each lecture report has its own). */
  budget?: Budget;
  photos?: CardFile[];
  /** The Nexo card this document was started from ("Work on it"), or the draft it edits. */
  cardId?: string;
  draftId?: string;
  /** What Nexo knew about the task when this document was started from its card. The reviewer reads it as background. */
  context?: string;
  /** His fact sheet (class notes, a paper, a search he trusts). When present the reviewer also checks every claim against it. */
  facts?: string;
  /** The reviewer's progress: `requested` by the app, then `working`, then `ready` or `error`. */
  /** A selected passage in Suggestions mode: asked by the app, answered by the helper. A rewrite is only ever a proposal. */
  selectionRequest?: SelectionRequest;
  /** Asked by the app, answered by the helper: what a translator could get wrong in `text`. */
  translationRequest?: TranslationRequest;
  /** The Japanese he pasted back (kept so it survives a reload) and the helper's comparison of it with `text`. */
  /** The assignment's instructions, pasted as given. The assignment check judges the text against them. */
  requirements?: string;
  /** What the card said when the document was last brought up to date from it (relaunch/fude_new.py). */
  fromCard?: { title?: string; requirements?: string; due?: string };
  /** Set on an assignment document: the nine-step flow (flow.ts). Without it the document keeps the plain editor screen. */
  flow?: Flow;
  /** Set on a v3 document: the composer (compose.ts) replaces the ten-step screen. `flow` still holds the context, research and submission. */
  compose?: Compose;
  /** Messages waiting in the Talk view (compose.turns with status requested). */
  talkRequest?: { status: 'requested' | 'working' | 'ready' | 'error'; at?: string };
  /** The course the report is for, when it is one whose instructions are the same every week (relaunch/courses.json). */
  course?: { name: string; label: string; english?: boolean };
  /** The final check in Submit (finalcheck.ts), and the request the helper answers. */
  finalChat?: Record<string, FinalTurn>;
  finalRequest?: { status: 'requested' | 'working' | 'ready' | 'error'; at?: string };
  /** The helper is cleaning dictated pieces (compose.pieces with status requested). */
  cleanRequest?: { status: 'requested' | 'working' | 'ready' | 'error'; at?: string };
  /** Content the sources hold and the assignment asks for, missing from the text. */
  gapCheck?: { status: 'requested' | 'working' | 'ready' | 'error'; text?: string; items?: { what: string; why: string; quote: string; where: string }[]; message?: string; at?: string };
  contextRequest?: ContextRequest;
  /** A pasted list of modifications, applied by the helper to `text` as a proposal. */
  editRequest?: EditRequest;
  /** Two Japanese translations compared with the English. */
  compareRequest?: CompareRequest;
  assignmentCheck?: AssignmentCheck;
  /** The same check on the Japanese that will be submitted (step 9). */
  assignmentCheckJa?: AssignmentCheck;
  /** Each factual claim of the text against the fact sheet, with the quote that backs it. */
  sourcesCheck?: SourcesCheck;
  translationDraft?: string;
  translationCheck?: TranslationCheck;
  /** A saved version to compare against: the Changes panel shows what differs from it, and he can revert any change. */
  base?: string;
  /** Outside the assignment flow: his rewrite in his own words (second box beside the draft), and the text it replaced. */
  rewrite?: string;
  beforeRewrite?: string;
  review?: { status: 'requested' | 'working' | 'ready' | 'error'; message?: string; count?: number; at?: string };
  createdAt: string;
  updatedAt: string;
  deleted?: boolean;
}

export const newDocId = (now: Date): string => `fd${now.getTime().toString(36)}${Math.random().toString(36).slice(2, 5)}`;

export function newDoc(title: string, profile: string, now: Date, due?: string, mode: DocMode = 'plain'): FudeDoc {
  const t = now.toISOString();
  return { id: newDocId(now), title: title.trim() || 'Untitled', profile, mode, text: '', ...(due ? { due } : {}), createdAt: t, updatedAt: t };
}

/** Documents on screen: not deleted, soonest deadline first, then the most recently touched. */
export function sortDocs(docs: FudeDoc[]): FudeDoc[] {
  return docs.filter((d) => !d.deleted).sort((a, b) => {
    const da = a.due ?? '9999';
    const db = b.due ?? '9999';
    return da === db ? (a.updatedAt < b.updatedAt ? 1 : -1) : da < db ? -1 : 1;
  });
}

/** A proposal from the reviewer. `fix` is empty when it is not sure of an exact replacement. */
export interface Note { id: string; find: string; kind: string; msg: string; fix: string; status: 'open' | 'accepted' | 'dismissed'; /** "claude" for a suggestion written from a developer session; absent for the reviewer's. */ author?: string }

/** Put a note's fix in place of the first occurrence of its words, or of the one nearest to `near` (what he selected). Null when the words are gone or there is no fix. */
export function applyFix(text: string, find: string, fix: string, near = 0): string | null {
  if (!fix || !find) return null;
  let i = text.indexOf(find);
  for (let j = i; j >= 0; j = text.indexOf(find, j + 1)) if (Math.abs(j - near) < Math.abs(i - near)) i = j;
  return i < 0 ? null : text.slice(0, i) + fix + text.slice(i + find.length);
}

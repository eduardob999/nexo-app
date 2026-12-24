/** The v3 composer with invented fixtures and local state, so each stage can be rendered and clicked without signing in. */
import { useState } from 'react';
import { ComposeView, type ComposeApi } from '../modules/fude/Compose';
import type { FlowApi } from '../modules/fude/Flow';
import type { FudeDoc } from '../modules/fude/documents';
import { splitDraft, type Compose, type Piece, type Stage } from '../modules/fude/compose';

const DRAFT = `1. Lecture Content

The lecture opened with the history of plant virus research, from filtration experiments to the first electron micrographs of rod-shaped particles.

The lecturer then compared X-ray crystallography with cryo-electron microscopy (cryo-EM), which images frozen samples without growing crystals.

Negative staining provides a quick check of particle quality before cryo-EM data collection.

2. Discussion

The lecture showed how structure guides design, which connects to my own work on predicting properties of chemical compounds.`;

let n = 0;
const ids = () => `s${++n}`;

function fixture(stage: Stage): FudeDoc {
  n = 0;
  const slots = splitDraft(DRAFT, ids);
  const pieces: Record<string, Piece> = stage === 'prepare' ? {} : {
    p1: { id: 'p1', slot: 's2', order: 1, status: 'accepted', heard: 'At the beginning of the lecture the professor explained the history of virus research', clean: 'At the beginning of the lecture, the professor explained the history of virus research.', fixes: [{ from: 'lecture the', to: 'lecture, the', why: 'slip', note: 'Comma after the opening phrase.' }, { from: 'research', to: 'research.', why: 'slip', note: 'Full stop at the end.' }] },
    p2: { id: 'p2', slot: 's3', order: 2, status: 'ready',
      heard: 'On the other side cryo EM allows for the imaging of frozen samples. Frozen. Frozen specimens in cryogenic conditions using an electron beam which makes it possible to examine particles without having to produce crystals',
      clean: 'On the other side, cryo-EM allows for the imaging of frozen specimens in cryogenic conditions using an electron beam, which makes it possible to examine particles without having to produce crystals.',
      fixes: [{ from: 'side cryo EM', to: 'side, cryo-EM', why: 'slip', note: 'The term as the notes write it, and the comma speech-to-text drops.' }, { from: 'frozen samples. Frozen. Frozen specimens', to: 'frozen specimens', why: 'slip', note: 'You corrected yourself; the corrected words are kept.' }, { from: 'beam which', to: 'beam, which', why: 'grammar', note: 'Comma before a non-restrictive clause.' }, { from: 'crystals', to: 'crystals.', why: 'slip', note: 'Full stop at the end.' }],
      options: [{ id: 'o1', find: 'On the other side', suggest: 'On the other hand', kind: 'idiom', note: 'Understandable as it is; “on the other hand” is the usual phrase.' }],
      facts: [{ claim: 'cryo-EM images frozen samples', status: 'supported', quote: 'cryo-EM: frozen sample, electron beam, no crystal needed', note: '' }, { claim: 'cryogenic conditions', status: 'unconfirmed', quote: '', note: 'Your notes say frozen; they do not use the word cryogenic.' }] },
    p3: { id: 'p3', slot: 's3', order: 3, status: 'working', heard: 'We also learned how negative staining can be used as a quick method to check the product quality' },
  };
  const compose: Compose = { v: 3, stage, draft: DRAFT, ...(stage === 'prepare' ? {} : { slots, pieces, current: 's3' }) };
  const text = 'At the beginning of the lecture, the professor explained the history of virus research.\n\nCryo-EM — a key method — images frozen samples. Cryo-EM needs no crystals. Cryo-EM changed the field and DFT matters.';
  return {
    id: 'fdcmp', title: 'Kimura report (15 Dec lecture): submit on KULMS by Mon 21 Dec 12:00', profile: 'report-en', cardId: 'n-asg', due: '2026-12-21T12:00:00+09:00', createdAt: '2026-12-16T01:00:00Z', updatedAt: '2026-12-21T02:00:00Z',
    text: stage === 'prepare' ? DRAFT : text, compose,
    requirements: 'English lecture, English report. 1. Summary of the lecture. 2. Your own thoughts, related to your research.',
    flow: { v: 2, lectureLanguage: 'en', skipTranslation: true, contextItems: [{ id: 'c1', source: 'drive', title: 'note 2: cryo-EM vs negative stain', text: 'cryo-EM: frozen sample, electron beam, no crystal needed', on: true }] },
    ...(stage === 'check' ? {
      assignmentCheck: { status: 'ready', text: 'x', items: [{ req: 'Summary of the lecture', status: 'met', evidence: '', gap: '' }, { req: 'Relate it to your research', status: 'missing', evidence: '', gap: 'The text never mentions your research.' }] },
      gapCheck: { status: 'ready', text: 'x', items: [{ what: 'The lecturer\'s own research on a recombinant protein vaccine is not in the summary.', why: 'Part 1 asks for a summary of the lecture; the transcript spends its last 15 minutes on it.', quote: 'construct optimization, protein vaccines, future plan', where: '1. Lecture Content' }] },
    } : {}),
  } as FudeDoc;
}

/** A report just opened: a request that asks for his own view, sources ticked, no draft. It should open Sources, not the draft. */
const fresh = (): FudeDoc => { const d = fixture('prepare'); return { ...d, text: '', compose: { v: 3, stage: 'prepare' }, requirements: 'Summarise the lecture and write your own thoughts, 1,000 characters or fewer.' }; };

export function ComposePreview({ stage, blank }: { stage: Stage; blank?: boolean }) {
  const [doc, setDoc] = useState<FudeDoc>(() => (blank ? fresh() : fixture(stage)));
  const put = (f: (c: Compose) => Compose) => setDoc((d) => ({ ...d, compose: f(d.compose as Compose) }));
  const capi: ComposeApi = {
    save: (_d, patch) => put((c) => { const x = { ...c } as Record<string, unknown>; for (const [k, v] of Object.entries(patch)) { if (v === undefined) delete x[k]; else x[k] = v; } return x as unknown as Compose; }),
    addPiece: (_d, p) => put((c) => ({ ...c, current: p.slot, pieces: { ...(c.pieces ?? {}), [p.id]: p } })),
    patchPiece: (_d, pid, patch) => put((c) => { const old = c.pieces?.[pid]; if (!old) return c; const x = { ...old } as Record<string, unknown>; for (const [k, v] of Object.entries(patch)) { if (v === undefined) delete x[k]; else x[k] = v; } return { ...c, pieces: { ...(c.pieces ?? {}), [pid]: x as unknown as Piece } }; }),
    setText: (_d, text) => setDoc((d) => ({ ...d, text })),
    askGaps: () => {}, clearGaps: () => {}, askAssignmentCheck: () => {}, clearAssignmentCheck: () => {},
  };
  const api = { me: '# ME\n\n## The block\n\nME. Alex Rivera, master\'s student.', canCloseCard: true, save: () => {}, facts: () => {}, requirements: () => {}, askContext: () => {}, clearContext: () => {}, submit: async () => {}, reopen: () => {}, replaceText: () => {}, askEdits: () => {}, clearEdits: () => {}, askCompare: () => {}, clearCompare: () => {}, askAssignmentCheckJa: () => {}, clearAssignmentCheckJa: () => {}, askSourcesCheck: () => {}, clearSourcesCheck: () => {}, compose: capi } as FlowApi;
  return <ComposeView doc={doc} api={api} capi={capi} />;
}

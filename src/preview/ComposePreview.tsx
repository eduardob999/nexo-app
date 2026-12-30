/** The v3 composer with invented fixtures and local state, so each stage can be rendered and clicked without signing in. */
import { useState } from 'react';
import { ComposeView, type ComposeApi } from '../modules/fude/Compose';
import type { FlowApi } from '../modules/fude/Flow';
import type { FudeDoc } from '../modules/fude/documents';
import type { Version } from '../modules/fude/versions';
import type { Turn } from '../modules/fude/talk';
import type { FinalTurn } from '../modules/fude/finalcheck';
import { assemble, splitDraft, type Compose, type Piece, type Stage } from '../modules/fude/compose';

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
    id: 'fdcmp', title: 'Hoshino report (15 Dec lecture): submit on KULMS by Mon 21 Dec 12:00', profile: 'report-en', cardId: 'n-asg', due: '2026-12-21T12:00:00+09:00', createdAt: '2026-12-16T01:00:00Z', updatedAt: '2026-12-21T02:00:00Z',
    text: stage === 'prepare' ? DRAFT : text, compose,
    ...(stage === 'check' ? { sourcesCheck: { status: 'ready', text, items: [
      { claim: 'The lecture was about bread', status: 'supported', quote: 'Lecture 4: how bread rises', note: '' },
      { claim: 'The network traps gas', status: 'weak', quote: 'a network that may trap gas', note: 'The sheet says it may trap gas, not that it does.' },
      { claim: 'Longer kneading gave significantly taller loaves', status: 'contradicted', quote: '有意差なし（p = 0.21）', note: 'The sheet says the difference was not significant.' },
      { claim: 'Rye bread was first baked in 1650', status: 'unsupported', quote: '', note: 'The sheet gives no date.' }] } as FudeDoc['sourcesCheck'] } : {}),
    requirements: 'English lecture, English report. 1. Summary of the lecture. 2. Your own thoughts, related to your research.',
    flow: { v: 2, lectureLanguage: 'en', skipTranslation: true, contextItems: [{ id: 'c1', source: 'drive', title: 'note 2: cryo-EM vs negative stain', text: 'cryo-EM: frozen sample, electron beam, no crystal needed', on: true }] },
    ...(stage === 'check' ? {
      assignmentCheck: { status: 'ready', text: 'x', items: [{ req: 'Summary of the lecture', status: 'met', evidence: '', gap: '' }, { req: 'Relate it to your research', status: 'missing', evidence: '', gap: 'The text never mentions your research.' }] },
      gapCheck: { status: 'ready', text: 'x', items: [{ what: 'The lecturer\'s own research on a recombinant protein vaccine is not in the summary.', why: 'Part 1 asks for a summary of the lecture; the transcript spends its last 15 minutes on it.', quote: 'construct optimization, protein vaccines, future plan', where: '1. Lecture Content' }] },
    } : {}),
  } as FudeDoc;
}

/** Talk part-way: the first paragraph said, the second just placed, the others still the draft's. `state` picks what the last answer is. */
function talking(state: string): FudeDoc {
  const d = fixture('dictate');
  const slots = splitDraft(DRAFT, (() => { let k = 0; return () => `s${++k}`; })());
  const was = slots[2]?.text ?? '';
  const now = 'The lecturer then compared X-ray crystallography with cryo-electron microscopy, where frozen samples are imaged using an electron beam, which makes it possible to examine particles without having to produce crystals.';
  const placed: Turn = { id: 't2', order: 2, status: 'ready', at: '', slot: 's3', kind: 'passage', said: 'he then compared X-ray christallography with cryo electron microscopy where frozen samples are imaged using an electron beam which makes it possible to examine particles without having to produce crystals',
    reply: 'Your version is in paragraph 2. The definition of cryo-EM went with the draft, so write it out once if you use the short name later.', ask: '', flags: [],
    changes: [{ op: 'set', slot: 's3', was, now, before: { yours: null, keep: false, pieces: [] }, fixes: [{ from: 'he then', to: 'The lecturer then', why: 'grammar', note: 'The teacher is "the lecturer".' }, { from: 'christallography', to: 'crystallography', why: 'slip', note: 'Misheard.' }, { from: 'beam which', to: 'beam, which', why: 'grammar', note: 'Comma.' }] }] };
  const first: Turn = { id: 't1', order: 1, status: 'ready', at: '', slot: 's2', kind: 'passage', said: 'at the beginning the lecturer explained the history of virus research', reply: 'Paragraph 1 is yours.', ask: '', flags: [], changes: [] };
  const offer: Turn = { id: 't3', order: 3, status: 'ready', at: '', slot: 's6', kind: 'question', said: 'my last paragraph is kinda bad don\'t you think?', reply: 'It is the weakest one. It says the lecture connects to your work but not how, so it could be about any research.', ask: 'What did you think about your own work during this lecture?', flags: [], suggest: { slot: 's6', text: 'The lecture showed how a structure can guide a design, which made me think about whether the properties I predict could be used the same way, to decide what to make next.' } };
  const busy: Turn = { id: 't4', order: 3, status: 'working', at: '', slot: 's4', said: 'negative staining was presented as a quick way to check the particles before collecting data' };
  if (state === 'general' || state === 'uneven') {
    // "Make it shorter" over three paragraphs, then new borders.
    const text = (id: string) => slots.find((x) => x.id === id)?.text ?? '';
    const short: Record<string, string> = { s3: 'The lecturer compared X-ray crystallography with cryo-electron microscopy (cryo-EM), which needs no crystals.', s4: 'Negative staining is a quick check before cryo-EM.', s6: 'Structure guides design, which connects to my own work on predicting properties of chemical compounds.' };
    const cut = slots.map((x) => (short[x.id] ? { ...x, text: short[x.id] ?? '' } : x));
    const shorter: Turn = { id: 't5', order: 5, status: 'ready', at: '', slot: 's2', kind: 'instruction', said: 'make it shorter', reply: 'Paragraphs 2 to 4 are shorter and still in the draft\'s wording. The first one is unchanged.', ask: '', flags: [], changes: Object.keys(short).map((id) => ({ op: 'draft', slot: id, was: text(id), now: short[id] ?? '', before: { text: text(id) } })) };
    const joined = [slots[0], { ...slots[1], text: `${text('s2')} ${text('s3')}` }, slots[3], slots[4], slots[5]] as typeof slots;
    const borders: Turn = { id: 't6', order: 6, status: 'ready', at: '', slot: 's2', kind: 'instruction', said: 'Merge and split the paragraphs so their lengths are clearly uneven. Keep every word.', reply: 'Paragraph 1 now holds the first two. Every word is the same.', ask: '', flags: [], changes: [{ op: 'layout', slot: 's2', touched: ['s2'], now: joined.map((x) => ({ id: x.id, text: x.text })), before: { slots, yours: {}, keep: slots.filter((x) => x.kind === 'para').map((x) => x.id), pieces: [] } }] };
    const g = state === 'general';
    return { ...d, course: { name: 'Virology II', label: 'the Monday report', english: true }, compose: { v: 3, talk: true, stage: 'dictate', draft: DRAFT, slots: g ? cut : joined, pieces: {}, keep: g ? [] : joined.map((x) => x.id), yours: {}, turns: g ? { t5: shorter } : { t6: borders }, current: 's2' } } as FudeDoc;
  }
  const turns: Record<string, Turn> = state === 'new' ? {} : { t1: first, t2: placed, ...(state === 'offer' ? { t3: offer } : state === 'busy' ? { t4: busy } : {}) };
  const compose: Compose = { v: 3, talk: true, stage: 'dictate', draft: DRAFT, slots, pieces: {}, keep: [], yours: state === 'new' ? {} : { s2: 'At the beginning, the lecturer explained the history of virus research.', s3: now }, turns, current: state === 'offer' ? 's6' : state === 'new' ? 's2' : 's4' };
  return { ...d, compose, budget: { unit: 'words', max: 90 } } as FudeDoc;
}

/** The last stage of a Japanese report, with a version pasted. */
const japanese = (): FudeDoc => { const d = talking('placed'); return { ...d, compose: { ...(d.compose as Compose), stage: 'submit' }, requirements: '全体で1,000字以内にまとめて述べてください。', translationDraft: '【講義内容】\n\n講師はまず、ウイルス研究の歴史について説明した。\n\n【考察・感想】\n\n構造が設計を導くという点が印象に残った。', translationRequest: { status: 'ready', text: 'x', items: [] }, flow: { ...d.flow, lectureLanguage: 'ja', skipTranslation: false } } as FudeDoc; };

/** The final check: not asked yet, being read, with fixes, and clear. */
function finals(state: string): FudeDoc {
  const d = talking('placed');
  const compose = { ...(d.compose as Compose), stage: 'submit' as const };
  const text = assemble(compose);
  const turn = (x: Partial<FinalTurn>): FinalTurn => ({ id: 'f1', order: 1, said: '', text, status: 'ready', at: '', ...x });
  const asks = [{ what: 'Summary of the lecture', ok: true, note: 'Lecture Content covers both methods.' }, { what: 'Your own thoughts, related to your research', ok: true, note: 'Discussion, last paragraph.' }];
  const fix = turn({ verdict: 'fix', reply: 'Not yet. One statement goes against the lecture, then you can submit. Both parts of the assignment are there.', asks, checked: 14, unsure: [{ said: 'Staining comes before data collection', source: 'The lecture says it is optional.' }],
    fixes: [{ find: 'Negative staining provides a quick check', to: 'Negative staining can provide a quick check', why: 'The lecture says it is optional.', must: true }, { find: 'guides design', to: 'guides a design', why: 'Reads more naturally.', must: false }] });
  const chat: Record<string, FinalTurn> = state === 'none' ? {} : state === 'busy' ? { f1: turn({ status: 'working' }) } : state === 'fix' ? { f1: fix }
    : { f1: { ...fix, text: 'before' }, f2: turn({ id: 'f2', order: 2, verdict: 'submit', reply: 'Yes, submit it as it is. Both parts are there and nothing goes against the lecture. I cannot see the page, so check that it says submitted afterwards.', asks, checked: 14, unsure: [], fixes: [] }) };
  return { ...d, compose, text, finalChat: chat } as FudeDoc;
}

/** A report just opened: a request that asks for his own view, sources ticked, no draft. It should open Sources, not the draft. */
const fresh = (): FudeDoc => { const d = fixture('prepare'); return { ...d, text: '', compose: { v: 3, stage: 'prepare' }, requirements: 'Summarise the lecture and write your own thoughts, 1,000 characters or fewer.' }; };

/** A report whose card came before its instructions. */
const LIST = 'Due Monday 12:00. Checklist: 1) the instructions from the assignment page, to paste here; 2) submit inline.';
const waiting = (): FudeDoc => ({ ...fresh(), requirements: LIST, fromCard: { requirements: LIST } });

export function ComposePreview({ stage, blank, talk }: { stage: Stage; blank?: boolean; talk?: string }) {
  const [doc, setDoc] = useState<FudeDoc>(() => (talk?.startsWith('final-') ? finals(talk.slice(6)) : talk === 'ja' ? japanese() : talk === 'wait' ? waiting() : talk ? talking(talk) : blank ? fresh() : fixture(stage)));
  const put = (f: (c: Compose) => Compose) => setDoc((d) => ({ ...d, compose: f(d.compose as Compose) }));
  const capi: ComposeApi = {
    save: (_d, patch) => put((c) => { const x = { ...c } as Record<string, unknown>; for (const [k, v] of Object.entries(patch)) { const path = k.split('.'); let at = x; for (const p of path.slice(0, -1)) { at[p] = { ...(at[p] as object) }; at = at[p] as Record<string, unknown>; } const end = path[path.length - 1] as string; if (v === undefined) delete at[end]; else at[end] = v; } return x as unknown as Compose; }),
    sendTurn: (_d, t) => put((c) => ({ ...c, turns: { ...(c.turns ?? {}), [t.id]: t } })),
    sendFinal: (_d, t) => setDoc((d) => ({ ...d, finalChat: { ...(d.finalChat ?? {}), [t.id]: t } })),
    markFixes: (_d, tid, fixes) => setDoc((d) => { const t = d.finalChat?.[tid]; return t ? { ...d, finalChat: { ...d.finalChat, [tid]: { ...t, fixes } } } : d; }),
    askTranslation: () => {}, clearTranslation: () => {}, saveJa: (_d, ja) => setDoc((d) => ({ ...d, translationDraft: ja })), checkJa: () => {}, clearCheckJa: () => {},
    addPiece: (_d, p) => put((c) => ({ ...c, current: p.slot, pieces: { ...(c.pieces ?? {}), [p.id]: p } })),
    patchPiece: (_d, pid, patch) => put((c) => { const old = c.pieces?.[pid]; if (!old) return c; const x = { ...old } as Record<string, unknown>; for (const [k, v] of Object.entries(patch)) { if (v === undefined) delete x[k]; else x[k] = v; } return { ...c, pieces: { ...(c.pieces ?? {}), [pid]: x as unknown as Piece } }; }),
    setText: (_d, text) => setDoc((d) => ({ ...d, text })),
    askGaps: () => {}, clearGaps: () => {}, askAssignmentCheck: () => {}, clearAssignmentCheck: () => {},
  };
  const api = { me: '# ME\n\n## The block\n\nME. Alex Rivera, master\'s student.', canCloseCard: true, save: () => {}, facts: () => {}, requirements: () => {}, askContext: () => {}, clearContext: () => {}, versions: { watch: (_d: FudeDoc, on: (v: Version[]) => void) => { on([{ id: 'x', kind: 'text', text: 'An earlier way of saying it.', at: new Date(Date.now() - 3600_000).toISOString() }]); return () => {}; }, use: () => {} }, submit: async () => {}, reopen: () => {}, replaceText: () => {}, askEdits: () => {}, clearEdits: () => {}, askCompare: () => {}, clearCompare: () => {}, askAssignmentCheckJa: () => {}, clearAssignmentCheckJa: () => {}, askSourcesCheck: () => {}, clearSourcesCheck: () => {}, compose: capi } as FlowApi;
  return <ComposeView doc={doc} api={api} capi={capi} />;
}

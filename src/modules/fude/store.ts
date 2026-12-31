/**
 * Firestore side of the homework sets: `users/{uid}/homework/{setId}`. The rules already cover it (the
 * ownership wildcard under users/{uid}), so no rule change is needed. The app and the checker service both
 * read and write here; the sync and state.json know nothing about it.
 */
import { collection, deleteField, doc, FieldPath, limit, onSnapshot, orderBy, query, setDoc, updateDoc, arrayUnion, where, writeBatch } from 'firebase/firestore';
import { db } from '../../firebase';
import { setAnswer, putItem, type ChatMsg, type ExportRec, type HomeworkItem, type HomeworkSet, type Question } from './model';
import type { DocMode, FudeDoc, Note, SelectionRequest } from './documents';
import type { ContextSources } from './flow';
import type { CompareRequest } from './edits';
import type { CardFile } from '../../types';
import type { Piece, PiecePatch } from './compose';
import type { Turn } from './talk';
import type { FinalFix, FinalTurn } from './finalcheck';
import { Keeper, type Version } from './versions';

// Earlier versions: users/{uid}/documents/{id}/versions. Every write of a text goes through here, so none is replaced without a copy.
let keptFor = '';
let keeper = new Keeper(() => {});
import { onceRead } from './firstread';
import { changedSince, readIndex, type DocIndex } from './doclist';
import { normDoc, normSet, whole } from './norm';
const versionsCol = (uid: string, id: string) => collection(db, 'users', uid, 'documents', id, 'versions');
function versionsOf(uid: string): Keeper {
  if (keptFor !== uid) {
    keptFor = uid;
    keeper = new Keeper((id, v) => { setDoc(doc(versionsCol(uid, id), v.id), v).catch((e: unknown) => console.warn('[fude version]', e)); });
  }
  return keeper;
}
/** On the window, after the boxes on the page have saved their last words. */
if (typeof window !== 'undefined') window.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') keeper.leave(); });
/** Leaving a document: the boxes save as they close, so this waits for them. */
export const leaveVersions = (): void => { setTimeout(() => keeper.leave(), 0); };
function seen(uid: string, docs: FudeDoc[]): FudeDoc[] {
  const k = versionsOf(uid);
  for (const d of docs) { k.stored(d.id, 'text', d.text ?? '', d.updatedAt); k.stored(d.id, 'ja', d.translationDraft ?? '', d.updatedAt); }
  return docs;
}
export function watchVersions(uid: string, id: string, on: (v: Version[]) => void): () => void {
  return onSnapshot(query(versionsCol(uid, id), orderBy('at', 'desc'), limit(60)), (s) => on(s.docs.map((d) => d.data() as Version)), () => on([]));
}
/** Put an earlier version back. What it replaces is kept first. */
export function restoreVersion(uid: string, id: string, v: Version, now: Date): Promise<void> {
  versionsOf(uid).writing(id, v.kind, v.text, now, true);
  return updateDoc(dref(uid, id), v.kind === 'ja' ? { translationDraft: v.text } : { text: v.text, updatedAt: now.toISOString() });
}

const col = (uid: string) => collection(db, 'users', uid, 'homework');
const ref = (uid: string, id: string) => doc(db, 'users', uid, 'homework', id);

export function watchHomework(uid: string, on: (sets: HomeworkSet[]) => void, onError: (e: Error) => void): () => void {
  return onSnapshot(col(uid), { includeMetadataChanges: true }, onceRead((snap) => on(whole(snap.docs, normSet))), onError);
}

export function watchSet(uid: string, id: string, on: (s: HomeworkSet | null) => void): () => void {
  return onSnapshot(ref(uid, id), (snap) => on(snap.exists() ? normSet(snap.id, snap.data()) : null), () => on(null));
}

export function createSet(uid: string, set: HomeworkSet): Promise<void> {
  return setDoc(ref(uid, set.id), set);
}

/**
 * A photo added to the set: the Drive record on the set (arrayUnion keeps both devices' photos when they add at the
 * same time) and the small picture in `files/{id}`, the same split the cards use so the set document stays small.
 */
export function savePhoto(uid: string, setId: string, file: CardFile, thumb: string | undefined, now: Date): Promise<void> {
  const batch = writeBatch(db);
  batch.update(ref(uid, setId), { photos: arrayUnion(file), updatedAt: now.toISOString() });
  if (thumb) batch.set(doc(ref(uid, setId), 'files', file.id), { thumb });
  return batch.commit();
}

/** The small pictures of a set's photos, by file id. */
export function watchThumbs(uid: string, setId: string, on: (thumbs: Record<string, string>) => void): () => void {
  return onSnapshot(collection(ref(uid, setId), 'files'), (snap) => {
    const out: Record<string, string> = {};
    for (const d of snap.docs) { const t = (d.data() as { thumb?: string }).thumb; if (t) out[d.id] = t; }
    on(out);
  }, () => on({}));
}

/** The confirmed questions, written one field path per question so nothing else in the set is touched. */
export function saveItems(uid: string, set: HomeworkSet, questions: Question[], now: Date): Promise<void> {
  let next = set;
  for (const q of questions) next = putItem(next, q.n, q.prompt, now, { type: q.type, options: q.options, grammar: q.grammar });
  const args: unknown[] = [];
  for (const q of questions) {
    const it = next.items[q.n.trim()];
    if (it) args.push(new FieldPath('items', it.n), it);
  }
  args.push('confirmed', true, 'updatedAt', now.toISOString());
  const [f, v, ...rest] = args as [FieldPath, unknown, ...unknown[]];
  return updateDoc(ref(uid, set.id), f, v, ...rest);
}

/**
 * His typing, saved. Only this question's fields are written, so the other device's edit to another question
 * survives. A hint or explanation written for an earlier answer is removed in the same write.
 */
export function saveAnswer(uid: string, setId: string, item: HomeworkItem, text: string, now: Date): Promise<void> {
  const probe = { id: setId, title: '', photos: [], items: { [item.n]: item }, createdAt: '', updatedAt: '' } as HomeworkSet;
  const next = setAnswer(probe, item.n, text, now).items[item.n];
  if (!next || next === item) return Promise.resolve();
  const p = (field: string) => new FieldPath('items', item.n, field);
  const pairs: unknown[] = [p('answer'), next.answer, p('status'), next.status, p('updatedAt'), next.updatedAt, new FieldPath('updatedAt'), next.updatedAt];
  for (const f of ['hint', 'explain', 'checkedAnswer'] as const) if (item[f] !== undefined && next[f] === undefined) pairs.push(p(f), deleteField());
  const [a, b, ...rest] = pairs as [FieldPath, unknown, ...unknown[]];
  return updateDoc(ref(uid, setId), a, b, ...rest);
}

/** Ask the reader on the loop's machine to propose the questions from the photos. */
export function requestTranscription(uid: string, setId: string, now: Date): Promise<void> {
  return updateDoc(ref(uid, setId), { transcribe: { status: 'requested', at: now.toISOString() }, proposed: deleteField() });
}

/** He confirmed (possibly edited) the proposal: the questions become items and the proposal goes away. */
export async function confirmProposal(uid: string, set: HomeworkSet, questions: Question[], now: Date): Promise<void> {
  if (questions.length === 0) return;
  // Together: with no signal the first is confirmed only later, and the proposal would be back when he opens the set again.
  await Promise.all([saveItems(uid, set, questions, now), updateDoc(ref(uid, set.id), { proposed: deleteField(), transcribe: deleteField() })]);
}

export function dismissProposal(uid: string, setId: string): Promise<void> {
  return updateDoc(ref(uid, setId), { proposed: deleteField(), transcribe: deleteField() });
}

// ---- whole-text documents: users/{uid}/documents/{id} --------------------------------------------------------
const dcol = (uid: string) => collection(db, 'users', uid, 'documents');
const dref = (uid: string, id: string) => doc(db, 'users', uid, 'documents', id);

export function watchDocuments(uid: string, on: (docs: FudeDoc[]) => void, onError: (e: Error) => void): () => void {
  return onSnapshot(dcol(uid), { includeMetadataChanges: true }, onceRead((snap) => on(seen(uid, whole(snap.docs, normDoc)))), onError);
}

/** One document, so opening it from the list does not wait for all the others. */
export function watchDocument(uid: string, id: string, on: (d: FudeDoc | null) => void): () => void {
  return onSnapshot(dref(uid, id), (s) => { const d = s.exists() ? normDoc(s.id, s.data()) : null; on(d ? seen(uid, [d])[0] ?? null : null); }, () => {});
}

/** The small list the PC keeps of all documents, with those changed since it was written read whole. `on(null)`: there is no such list. */
export function watchDocList(uid: string, on: (list: { index: DocIndex; changed: FudeDoc[] } | null) => void): () => void {
  let stop = (): void => {};
  let from = '';
  let index: DocIndex | null = null;
  let changed: FudeDoc[] = [];
  const end = onSnapshot(doc(db, 'users', uid, 'meta', 'fudeIndex'), (s) => {
    index = readIndex(s.data());
    if (!index) { on(null); return; }
    if (from) { on({ index, changed }); return; }
    from = changedSince(index);
    stop = onSnapshot(query(dcol(uid), where('updatedAt', '>', from)), (q) => { changed = seen(uid, whole(q.docs, normDoc)); if (index) on({ index, changed }); }, () => on(null));
    on({ index, changed });
  }, () => on(null));
  return () => { end(); stop(); };
}

export function createDocument(uid: string, d: FudeDoc): Promise<void> {
  return setDoc(dref(uid, d.id), d);
}

/** His text, saved. One field only, so a title edit on another device is not overwritten. */
export function saveDocText(uid: string, id: string, text: string, now: Date): Promise<void> {
  versionsOf(uid).writing(id, 'text', text, now);
  return updateDoc(dref(uid, id), { text, updatedAt: now.toISOString() });
}

/** Switch a document between Plain and Suggestions. Its own field, so the text is not touched. */
export function setDocMode(uid: string, id: string, mode: DocMode, now: Date): Promise<void> {
  return updateDoc(dref(uid, id), { mode, updatedAt: now.toISOString() });
}

/** Save (or clear, with null) the version the Changes panel compares against. Its own field, so the text is not touched. */
export function setDocBase(uid: string, id: string, base: string | null): Promise<void> {
  return updateDoc(dref(uid, id), { base: base === null ? deleteField() : base });
}

/** Replace the whole text, keeping the old one as the version to compare against, in one write: apart, the text waited for the server. */
export function replaceDocText(uid: string, id: string, text: string, base: string | undefined, now: Date): Promise<void> {
  versionsOf(uid).writing(id, 'text', text, now, true);
  return updateDoc(dref(uid, id), { text, updatedAt: now.toISOString(), ...(base === undefined ? {} : { base }) });
}

/** The fact sheet the reviewer checks claims against. Its own field, so the text is not touched. */
export function saveDocFacts(uid: string, id: string, facts: string): Promise<void> {
  return updateDoc(dref(uid, id), { facts });
}

/** Ask the reviewer to proofread the document. The profile travels with the request, so the app stays the one place that defines it. */
export function requestReview(uid: string, id: string, profile: unknown, now: Date, auto = false): Promise<void> {
  return updateDoc(dref(uid, id), { review: { status: 'requested', profile, at: now.toISOString(), ...(auto ? { auto: true } : {}) } });
}

/** Ask about one selected passage: a rewrite proposal or an answer to a question. The words travel with the request, so a later edit makes the result stale instead of wrong. */
export function requestSelection(uid: string, id: string, mode: SelectionRequest['mode'], text: string, question: string, profile: unknown): Promise<void> {
  return updateDoc(dref(uid, id), { selectionRequest: { status: 'requested', mode, text, ...(question ? { question } : {}), profile } });
}

/** Ask what a translator could get wrong in this text. The words travel with the request, so a later edit makes the list stale instead of wrong. */
export function requestTranslation(uid: string, id: string, text: string): Promise<void> {
  return updateDoc(dref(uid, id), { translationRequest: { status: 'requested', text } });
}

export function saveTranslationDraft(uid: string, id: string, japanese: string): Promise<void> {
  versionsOf(uid).writing(id, 'ja', japanese, new Date());
  return updateDoc(dref(uid, id), { translationDraft: japanese });
}

/** Compare his Japanese with his English. Both travel with the request, so editing either afterwards does not change what was compared. */
export function requestTranslationCheck(uid: string, id: string, english: string, japanese: string): Promise<void> {
  versionsOf(uid).writing(id, 'ja', japanese, new Date());
  return updateDoc(dref(uid, id), { translationDraft: japanese, translationCheck: { status: 'requested', english, japanese } });
}

export function clearTranslationCheck(uid: string, id: string): Promise<void> {
  return updateDoc(dref(uid, id), { translationCheck: deleteField() });
}

export function saveDocRequirements(uid: string, id: string, requirements: string): Promise<void> {
  return updateDoc(dref(uid, id), { requirements });
}

/** Judge the text against the assignment's instructions. The words travel with the request, so a later edit is not mistaken for what was judged. */
export function requestAssignmentCheck(uid: string, id: string, text: string): Promise<void> {
  return updateDoc(dref(uid, id), { assignmentCheck: { status: 'requested', text } });
}

export function requestAssignmentCheckJa(uid: string, id: string, text: string): Promise<void> {
  return updateDoc(dref(uid, id), { assignmentCheckJa: { status: 'requested', text } });
}

export function clearAssignmentCheckJa(uid: string, id: string): Promise<void> {
  return updateDoc(dref(uid, id), { assignmentCheckJa: deleteField() });
}

/** Ask the helper to list the factual claims of the text and the quote from the fact sheet that backs each. */
export function requestSourcesCheck(uid: string, id: string, text: string): Promise<void> {
  return updateDoc(dref(uid, id), { sourcesCheck: { status: 'requested', text } });
}

export function clearSourcesCheck(uid: string, id: string): Promise<void> {
  return updateDoc(dref(uid, id), { sourcesCheck: deleteField() });
}

export function clearAssignmentCheck(uid: string, id: string): Promise<void> {
  return updateDoc(dref(uid, id), { assignmentCheck: deleteField() });
}

export function clearTranslation(uid: string, id: string): Promise<void> {
  return updateDoc(dref(uid, id), { translationRequest: deleteField() });
}

export function clearSelection(uid: string, id: string): Promise<void> {
  return updateDoc(dref(uid, id), { selectionRequest: deleteField() });
}

export function watchNotes(uid: string, id: string, on: (notes: Note[]) => void): () => void {
  return onSnapshot(collection(dref(uid, id), 'notes'), (snap) => on(snap.docs.map((d) => ({ ...(d.data() as Omit<Note, 'id'>), id: d.id }))), () => on([]));
}

export function setNoteStatus(uid: string, docId: string, noteId: string, status: Note['status']): Promise<void> {
  return updateDoc(doc(collection(dref(uid, docId), 'notes'), noteId), { status });
}

/** Ask the checker for a hint or an explanation of one answer. The answer travels with the request, so a later edit makes the result stale instead of wrong. */
export function requestCheck(uid: string, setId: string, item: HomeworkItem, mode: 'hint' | 'explain'): Promise<void> {
  return updateDoc(ref(uid, setId), { checkRequest: { status: 'requested', n: item.n, mode, forAnswer: item.answer } });
}

export function saveContext(uid: string, setId: string, text: string): Promise<void> {
  return updateDoc(ref(uid, setId), { context: text });
}

// ---- links to Nexo cards and drafts ------------------------------------------------------------------------
/** The set and document started from this card, live. Both lists are usually empty or one long. */
export function watchLinked(uid: string, cardId: string, on: (found: { sets: HomeworkSet[]; docs: FudeDoc[] }) => void): () => void {
  let sets: HomeworkSet[] = [];
  let docs: FudeDoc[] = [];
  const push = () => on({ sets, docs });
  const a = onSnapshot(query(col(uid), where('cardId', '==', cardId)), (snap) => { sets = whole(snap.docs, normSet); push(); }, () => {});
  const b = onSnapshot(query(dcol(uid), where('cardId', '==', cardId)), (snap) => { docs = seen(uid, whole(snap.docs, normDoc)); push(); }, () => {});
  return () => { a(); b(); };
}

// ---- the chat: users/{uid}/homework/{set}/chat/{id} -------------------------------------------------------------
export function watchChat(uid: string, setId: string, on: (msgs: ChatMsg[]) => void): () => void {
  return onSnapshot(collection(ref(uid, setId), 'chat'), (snap) => {
    on(snap.docs.map((d) => ({ ...(d.data() as Omit<ChatMsg, 'id'>), id: d.id })).sort((a, b) => (a.ts < b.ts ? -1 : a.ts > b.ts ? 1 : 0)));
  }, () => on([]));
}

/** His message, and the request the helper answers. One batch, so the helper never sees a request without the message. */
export function sendChat(uid: string, setId: string, text: string, n: string | undefined, deep: boolean, now: Date): Promise<void> {
  const batch = writeBatch(db);
  const msg: Omit<ChatMsg, 'id'> = { by: 'you', text: text.trim(), ts: now.toISOString(), ...(n ? { n } : {}), ...(deep ? { deep: true } : {}) };
  batch.set(doc(collection(ref(uid, setId), 'chat'), String(now.getTime())), msg);
  batch.update(ref(uid, setId), { chatRequest: { status: 'requested' } });
  return batch.commit();
}

// ---- exports: users/{uid}/homework/{set}/exports/{id} ------------------------------------------------------------
export function watchExports(uid: string, setId: string, on: (x: ExportRec[]) => void): () => void {
  return onSnapshot(query(collection(ref(uid, setId), 'exports'), orderBy('at', 'desc'), limit(3)),
    (snap) => on(snap.docs.map((d) => ({ ...(d.data() as Omit<ExportRec, 'id'>), id: d.id }))), () => on([]));
}

/** Ask the helper to lay the answers out as a document. `exportId` makes it a revision of that export. */
export function requestExport(uid: string, setId: string, format: 'pdf' | 'docx' | 'md', instructions: string, exportId?: string): Promise<void> {
  return updateDoc(ref(uid, setId), { exportRequest: { status: 'requested', mode: exportId ? 'revise' : 'create', format, instructions: instructions.trim(), ...(exportId ? { exportId } : {}) } });
}

// ---- the assignment flow --------------------------------------------------------------------------------------
/** Change fields of `flow` one by one (dotted paths), so two devices editing different steps do not overwrite each other. */
export function saveFlow(uid: string, id: string, patch: Record<string, unknown>): Promise<void> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(patch)) out[`flow.${k}`] = v === undefined ? deleteField() : v;
  return updateDoc(dref(uid, id), out);
}

/** The rewrite box outside the assignment flow: top-level fields, because writing under `flow` would turn the document into an assignment. */
export function saveRewrite(uid: string, id: string, patch: { rewrite?: string; beforeRewrite?: string }): Promise<void> {
  return updateDoc(dref(uid, id), patch);
}

/** Ask the helper to look for context in the chosen sources. The sources and the hint travel with the request. */
export function requestContext(uid: string, id: string, sources: ContextSources, hint: string): Promise<void> {
  return updateDoc(dref(uid, id), { contextRequest: { status: 'requested', sources, ...(hint.trim() ? { hint: hint.trim() } : {}) }, 'flow.sources': sources });
}

export function clearContextRequest(uid: string, id: string): Promise<void> {
  return updateDoc(dref(uid, id), { contextRequest: deleteField() });
}

/** The submitted version, kept on the document so future similar works can start from it. The card is closed by the host. */
export function saveSubmission(uid: string, id: string, final: { english: string; japanese?: string }, now: Date): Promise<void> {
  const at = now.toISOString();
  return updateDoc(dref(uid, id), { 'flow.submittedAt': at, 'flow.final': { ...final, at }, archiveRequest: { status: 'requested' }, updatedAt: at });
}

/** Not handed in after all. An archive still waiting is withdrawn; handing it in again asks for a new one. */
export function reopenSubmission(uid: string, id: string): Promise<void> {
  return updateDoc(dref(uid, id), { 'flow.submittedAt': deleteField(), 'flow.final': deleteField(), archiveRequest: deleteField() });
}

/** ME.md, mirrored by the helper into `users/{uid}/fudeconfig/me`, so the prompts always carry the current standing description. */
export function watchMe(uid: string, on: (file: string) => void): () => void {
  return onSnapshot(doc(db, 'users', uid, 'fudeconfig', 'me'), (snap) => on(snap.exists() ? String((snap.data() as { text?: string }).text ?? '') : ''), () => on(''));
}

// ---- edits from a pasted list, and two translations side by side ------------------------------------------------
/** Ask the helper to apply a list of modifications to the text. The words travel with the request, so a later edit makes the result stale instead of wrong. */
export function requestEdits(uid: string, id: string, text: string, instructions: string): Promise<void> {
  return updateDoc(dref(uid, id), { editRequest: { status: 'requested', text, instructions } });
}

export function clearEdits(uid: string, id: string): Promise<void> {
  return updateDoc(dref(uid, id), { editRequest: deleteField() });
}

/** Compare two Japanese translations with the English. All three travel with the request. */
export function requestCompare(uid: string, id: string, req: Pick<CompareRequest, 'english' | 'a' | 'b' | 'labelA' | 'labelB' | 'budget'>): Promise<void> {
  const clean = Object.fromEntries(Object.entries(req).filter(([, v]) => v !== undefined));
  return updateDoc(dref(uid, id), { compareRequest: { status: 'requested', ...clean } });
}

export function clearCompare(uid: string, id: string): Promise<void> {
  return updateDoc(dref(uid, id), { compareRequest: deleteField() });
}

// ---- the v3 composer (compose.ts) -------------------------------------------------------------------------------
/** Change fields of `compose` one by one (dotted paths), so the phone and the laptop editing different parts do not overwrite each other. */
export function saveCompose(uid: string, id: string, patch: Record<string, unknown>): Promise<void> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(patch)) out[`compose.${k}`] = v === undefined ? deleteField() : v;
  return updateDoc(dref(uid, id), out);
}

/** A dictated piece, and the request the helper answers. One write, so the helper never sees one without the other. */
export function addPiece(uid: string, id: string, piece: Piece): Promise<void> {
  return updateDoc(dref(uid, id), { [`compose.pieces.${piece.id}`]: piece, 'compose.current': piece.slot, cleanRequest: { status: 'requested', at: new Date().toISOString() } });
}

/** A message in the Talk view, and the request the helper answers. Also how a failed one is sent again. */
export function sendTurn(uid: string, id: string, turn: Turn): Promise<void> {
  return updateDoc(dref(uid, id), { [`compose.turns.${turn.id}`]: turn, talkRequest: { status: 'requested', at: new Date().toISOString() } });
}

/** A message in the final check, and the request the helper answers. Also how a failed one is sent again. */
export function sendFinal(uid: string, id: string, turn: FinalTurn): Promise<void> {
  return updateDoc(dref(uid, id), { [`finalChat.${turn.id}`]: turn, finalRequest: { status: 'requested', at: new Date().toISOString() } });
}

export function markFixes(uid: string, id: string, turnId: string, fixes: FinalFix[]): Promise<void> {
  return updateDoc(dref(uid, id), { [`finalChat.${turnId}.fixes`]: fixes });
}

/** Change one piece. `clean: true` sends it back to the cleaner (after he corrected what was heard). */
export function patchPiece(uid: string, id: string, pid: string, patch: PiecePatch, clean = false): Promise<void> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(patch)) out[`compose.pieces.${pid}.${k}`] = v === undefined ? deleteField() : v;
  if (clean) out.cleanRequest = { status: 'requested', at: new Date().toISOString() };
  return updateDoc(dref(uid, id), out);
}

/** What the sources hold and the assignment asks for, that the text leaves out. The text travels with the request. */
export function requestGaps(uid: string, id: string, text: string): Promise<void> {
  return updateDoc(dref(uid, id), { gapCheck: { status: 'requested', text } });
}

export function clearGaps(uid: string, id: string): Promise<void> {
  return updateDoc(dref(uid, id), { gapCheck: deleteField() });
}

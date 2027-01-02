import { applyFeedback, type WakeDoc, type WakeFeedback, type WakePrefs, type WakeRecord } from './alarm';
import { arrayRemove, arrayUnion, collection, deleteDoc, deleteField, doc, documentId, getDocs, getDocsFromCache, increment, limit, limitToLast, onSnapshot, orderBy, query, serverTimestamp, setDoc, where, writeBatch, type WriteBatch } from 'firebase/firestore';
import type { OutboxInfo } from './outbox';
import { db } from './firebase';
import { checklistLines } from './checklistlines';
import type { NewCard } from './addmodel';
import type { Ask, AskMode } from './asklogic';
import type { DraftAttachment, Alloc, Market, Receipt, Card, CardCall, CardFile, Draft, Entry, NexoStatus, Memo, Relay, Resource, TodayInfo } from './types';
import { withLate, type DepartDoc, type LateRoute } from './departure';
import { todayYmd } from './urgency';
import { doneCutoff, onlyDone } from './shelf';
import { joinedDue } from './joindue';
import { askedKey, loadAsked, saveAsked } from './asked';
import { liveMarket } from './money';
import { mergeDrafts } from './draftview';
import { NEWS_DAYS, reportable, type Asked } from './news';
import type { RestRec } from './restmodel';
import type { EditRequest } from './modules/fude/edits';
import { bringList } from './trips';
import { sortChat, type ChatFile, type ChatMsg } from './chatlogic';
import { bedDate, isoLocal, nightKey, planDoc, wakeDate, type SleepPlan, type SleepRec } from './sleepmodel';

const root = (uid: string) => ['users', uid] as const;

/**
 * The open cards, live. The first delivery comes from the local cache when
 * there is one, so the board renders before the network answers; Firestore
 * then reconciles in the background and only changed documents are billed.
 */
/** Anything he deleted is flagged and kept; every list leaves it out. */
/** A card as the screens read it: a plain-string bring item becomes {t, got} (nmxnv2vs3om8, the list drew empty). */
export function normCard<T extends Card>(c: T): T {
  return Array.isArray(c.bring) && c.bring.some((b) => typeof b !== 'object' || b === null) ? { ...c, bring: bringList(c) } : c;
}
export const shown = <T extends { deleted?: boolean }>(x: T): boolean => !x.deleted;

export function watchOpenCards(uid: string, onCards: (cards: Card[], fromCache: boolean) => void, onError: (e: Error) => void): () => void {
  const q = query(collection(db, ...root(uid), 'cards'), where('status', '==', 'open'));
  return onSnapshot(
    q,
    { includeMetadataChanges: true },
    (snap) => onCards(snap.docs.map((d) => normCard({ ...(d.data() as Omit<Card, 'id'>), id: d.id })).filter(shown), snap.metadata.fromCache),
    onError,
  );
}

/**
 * Every change he makes is two writes in one batch: the visible change on the card, so the screen
 * answers at once and offline, and an *intent* in `outbox`, which is what the sync service on the
 * loop's machine applies to state.json. The card change is only a preview; state.json decides.
 */
function intent(batch: ReturnType<typeof writeBatch>, uid: string, fields: Record<string, unknown>): void {
  const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  batch.set(doc(db, ...root(uid), 'outbox', id), { ...fields, at: new Date().toISOString(), applied: false });
}

export function markDone(uid: string, id: string, unsentDrafts: string[] = []): Promise<void> {
  const batch = writeBatch(db);
  const at = new Date().toISOString();
  batch.update(doc(db, ...root(uid), 'cards', id), { status: 'done', doneAt: at });
  // His words (nmwx0050fst8): actions on a card take effect on its drafts, so a closed card's unsent drafts
  // stop showing as pending. Same fields and intent as discardDraft, so sync applies it the usual way.
  for (const d of unsentDrafts) {
    batch.update(draftRef(uid, d), { status: 'discarded', discardedAt: at });
    intent(batch, uid, { type: 'draft', draftId: d, action: 'discarded' });
  }
  intent(batch, uid, { type: 'done', cardId: id });
  return batch.commit();
}

/** Put a finished card back on his list. Only that card; whatever it was tied to stays as it is. */
export function reopenCard(uid: string, id: string): Promise<void> {
  const at = new Date().toISOString();
  const batch = writeBatch(db);
  batch.update(doc(db, ...root(uid), 'cards', id), { status: 'open', doneAt: deleteField(), reopenedAt: at });
  intent(batch, uid, { type: 'reopen', cardId: id, at });
  return batch.commit();
}

/** He has seen the card (a short press on its ring), or takes that back. No entry, so Nexo is not called. */
export function quietCard(uid: string, card: Card, on: boolean): Promise<void> {
  const at = new Date().toISOString();
  const last = card.last?.ts ?? '';
  const batch = writeBatch(db);
  batch.update(doc(db, ...root(uid), 'cards', card.id), { quiet: on ? { at, last } : deleteField() });
  intent(batch, uid, { type: 'quiet', cardId: card.id, on, last });
  return batch.commit();
}

/** One card by id, open or done, so a finished card's thread can still be read. */
export function watchCard(uid: string, id: string, on: (c: Card | null) => void): () => void {
  return onSnapshot(doc(db, ...root(uid), 'cards', id), (snap) => {
    const d = snap.data() as (Omit<Card, 'id'> & { deleted?: boolean }) | undefined;
    on(d && !d.deleted ? normCard({ ...d, id: snap.id }) : null);
  }, () => on(null));
}

/**
 * The "call Nexo" button: the listener on the loop's machine turns this write into a tick. Merged, because the
 * same document holds the alarm's learned prefs and log, which a plain overwrite erased on every press. A full
 * call has no lane marker, so the one a lane call left is deleted here rather than by the overwrite.
 */
export function callNexo(uid: string): Promise<void> {
  return setDoc(doc(db, ...root(uid), 'meta', 'wake'), { at: serverTimestamp(), lane: deleteField(), cardId: deleteField() }, { merge: true });
}

/**
 * "Call Nexo" inside a card. First built as a lane wake (nmxo8jcx7ri5), which answered minutes later with nothing to
 * watch; his words on nmxo90hic4u9: "it combines the call nexo in one card token economy flow with the live chat
 * responsiveness ... I want the response and the messages appear in the card just as if it was live chat". So the
 * press writes his reply exactly as addEntry does (entry, card fields, outbox intent) plus a call document that the
 * responder on his PC answers at once, with only this card in view. No meta/wake: the loop is not woken.
 */
export function callNexoInCard(uid: string, card: Card, text: string, reopen = false): Promise<void> {
  const now = new Date();
  const ts = now.toISOString();
  const batch = writeBatch(db);
  let entryId: string | undefined;
  // A press that answers his message on a closed card reopens it (nmxqz4rbsv50; callReopens says when). The card
  // shows open at once, and the reopen rides on the reply intent so the sync applies both in one step, whatever
  // order the outbox is read in. With nothing typed, the plain reopen intent does it, as the Reopen button does.
  const open = reopen ? { status: 'open', doneAt: deleteField(), reopenedAt: ts } : {};
  const isOpen = reopen || card.status !== 'done';
  if (text) {
    entryId = String(now.getTime());
    const entry = { by: 'eduardo', text, ts };
    batch.set(doc(db, ...root(uid), 'cards', card.id, 'entries', entryId), entry);
    batch.update(doc(db, ...root(uid), 'cards', card.id), {
      entryCount: increment(1), last: entry, ...open, ...(card.for === 'you' && isOpen && card.type !== 'ASSIGNMENT' ? { for: 'nexo' } : {}),
    });
    intent(batch, uid, { type: 'reply', cardId: card.id, text, ts, entryId, ...(reopen ? { reopen: true } : {}) });
  } else if (reopen) {
    batch.update(doc(db, ...root(uid), 'cards', card.id), open);
    intent(batch, uid, { type: 'reopen', cardId: card.id, at: ts });
  }
  batch.set(doc(db, ...root(uid), 'cardcalls', `${now.getTime().toString(36)}${Math.random().toString(36).slice(2, 6)}`),
    { cardId: card.id, ts, status: 'new', ...(entryId ? { entryId, text } : {}), ...(reopen ? { reopen: true } : {}) });
  return batch.commit();
}

/** This card's in-card calls. One equality filter, so no composite index; the responder deletes old ones. */
export function watchCardCalls(uid: string, cardId: string, on: (c: CardCall[]) => void, onError: (e: Error) => void): () => void {
  const q = query(collection(db, ...root(uid), 'cardcalls'), where('cardId', '==', cardId));
  return onSnapshot(q, (snap) => on(snap.docs.map((d) => ({ ...(d.data() as Omit<CardCall, 'id'>), id: d.id }))), onError);
}

/** One day on. */
/**
 * Join open cards into one. Nothing is removed: the sources are marked done and point at the new card, which
 * shows at once with the first card's title and the earliest date; the sync fills in the merged thread.
 */
export function joinCards(uid: string, cards: Card[]): Promise<string> {
  const ids = cards.map((c) => c.id);
  const newId = `nj${Date.now().toString(36)}`;
  const at = new Date().toISOString();
  const due = joinedDue(cards.map((c) => c.due));
  const first = cards[0];
  const batch = writeBatch(db);
  const merged: Record<string, unknown> = { id: newId, status: 'open', for: cards.some((c) => c.for === 'you') ? 'you' : 'nexo', title: first?.title ?? newId, prio: first?.prio ?? 'normal', mergedFrom: ids, ts: at };
  if (due) merged.due = due;
  if (first?.type) merged.type = first.type;
  if (first?.place) merged.place = first.place;
  batch.set(doc(db, ...root(uid), 'cards', newId), merged);
  for (const id of ids) batch.update(doc(db, ...root(uid), 'cards', id), { status: 'done', doneAt: at, mergedInto: newId });
  intent(batch, uid, { type: 'join', ids, newId, at });
  return batch.commit().then(() => newId);
}

/** Record a file already uploaded to Drive on a card (or a receipt). The picture goes in the files subcollection. */
export function attachFile(uid: string, target: { cardId?: string; receiptId?: string }, file: { id: string; name: string; type: string; size: number; driveId: string; viewUrl: string }, thumb?: string): Promise<void> {
  const batch = writeBatch(db);
  const col = target.receiptId ? 'receipts' : 'cards';
  const parent = doc(db, ...root(uid), col, (target.receiptId ?? target.cardId) as string);
  batch.update(parent, { files: arrayUnion({ ...file }) });
  if (thumb) batch.set(doc(parent, 'files', file.id), { thumb });
  intent(batch, uid, { type: 'attach', ...(target.receiptId ? { receiptId: target.receiptId } : { cardId: target.cardId }), file, ...(thumb ? { thumb } : {}) });
  return batch.commit();
}

/** Move a card to another day. `due` is a date or a date with a time and offset, the two forms the sync accepts. */
export function moveCard(uid: string, card: Card, due: string): Promise<void> {
  const batch = writeBatch(db);
  batch.update(doc(db, ...root(uid), 'cards', card.id), { due });
  intent(batch, uid, { type: 'later', cardId: card.id, due });
  return batch.commit();
}

export const DISCARD_REASONS = ['Not needed', 'Not interested', 'Duplicate', 'Out of date', 'Can\u2019t make it', 'Nexo got it wrong'];

/** Ready on, or off again with `null`. */
export function markReady(uid: string, id: string, ready: { at: string; until?: string } | null): Promise<void> {
  const batch = writeBatch(db);
  batch.update(doc(db, ...root(uid), 'cards', id), { ready: ready ?? deleteField() });
  intent(batch, uid, { type: 'ready', cardId: id, ready });
  return batch.commit();
}

/** Close a card he does not want, with his reason; its unsent drafts go with it, as with Done. */
export function discardCard(uid: string, id: string, reason: string, unsentDrafts: string[] = []): Promise<void> {
  const batch = writeBatch(db);
  const at = new Date().toISOString();
  batch.update(doc(db, ...root(uid), 'cards', id), { status: 'done', doneAt: at, discarded: { at, reason } });
  for (const d of unsentDrafts) {
    batch.update(draftRef(uid, d), { status: 'discarded', discardedAt: at });
    intent(batch, uid, { type: 'draft', draftId: d, action: 'discarded' });
  }
  intent(batch, uid, { type: 'discard', cardId: id, reason, at });
  return batch.commit();
}

/** A fresh card id, so a caller can attach files to a card it is about to create. */
export function newCardId(now = new Date()): string {
  return `n${now.getTime().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
}

/**
 * A new card, with its first entry, in one batch. Every card gets a date, so
 * one made without a date lands on today; the entry count and last entry are
 * written with it so a list never needs the entries subcollection.
 */
export function addCard(uid: string, c: NewCard, cardId?: string, lines: string[] = [], callNow = false): Promise<void> {
  const { title, text, who: forWho, prio } = c;
  const now = new Date();
  const ts = now.toISOString();
  const id = cardId ?? newCardId(now);
  const entryId = String(now.getTime());
  const entry = { by: 'eduardo', text, ts };
  const when = c.due ?? todayYmd(now);
  const extra = { title, ...(c.dueEnd && c.due ? { dueEnd: c.dueEnd } : {}), ...(c.place ? { place: c.place } : {}) };
  const batch = writeBatch(db);
  // A checklist typed with the card travels with the add intent, so no later intent can arrive before the card exists.
  const items = checklistLines(lines).map((t, i) => ({ id: `it${now.getTime().toString(36)}${i}`, text: t, done: false }));
  batch.set(doc(db, ...root(uid), 'cards', id), {
    // No type on a card for Nexo: it is a request, not a task of his (nmxys85cnyod), and cardTags shows NEXO.
    status: 'open', for: forWho, ...(forWho === 'you' ? { type: 'TASK' } : {}), ...extra, due: when, ts, prio,
    entryCount: 1, last: entry, hasEntries: true, ...(items.length ? { items } : {}),
  });
  batch.set(doc(db, ...root(uid), 'cards', id, 'entries', entryId), entry);
  intent(batch, uid, { type: 'add', cardId: id, text, ...extra, for: forWho, due: when, ts, entryId, prio, ...(items.length ? { items: items.map(({ id: iid, text: t }) => ({ id: iid, text: t })) } : {}) });
  // "Add and call Nexo": first a lane wake, answered minutes later out of sight. His words on nmxv45763aba: "when I
  // click add and call nexo it should open the new card and show as nexo responds me". So it writes the same call
  // document as the in-card button, answered at once by the responder on his PC and shown live in the thread the
  // app opens. No entryId or text: his first entry already rides on the add intent, and repeating it here would
  // make the responder apply it as a second reply. No meta/wake either, so only one responder answers.
  if (callNow) batch.set(doc(db, ...root(uid), 'cardcalls', `${now.getTime().toString(36)}${Math.random().toString(36).slice(2, 6)}`), { cardId: id, ts, status: 'new' });
  return batch.commit();
}

/**
 * A correction to something he has just sent (a voice note heard wrong), in a batch of the caller's. The sync changes the
 * entry itself while Nexo has not answered, and adds the correction as a reply once it has.
 */
export function amend(batch: ReturnType<typeof writeBatch>, uid: string, a: { cardId: string; entryId: string; text: string; card?: NewCard }): void {
  const c = a.card;
  const due = c?.due ?? todayYmd(new Date());
  intent(batch, uid, {
    type: 'amend', cardId: a.cardId, entryId: a.entryId, text: a.text, at: new Date().toISOString(),
    ...(c ? { title: c.title, due, for: c.who, prio: c.prio, ...(c.dueEnd && c.due ? { dueEnd: c.dueEnd } : {}), ...(c.place ? { place: c.place } : {}) } : {}),
  });
}

/** The pictures attached to a card, read from its files subcollection (the card document holds only their names). */
export function watchFiles(uid: string, cardId: string, onFiles: (f: CardFile[]) => void, onError: (e: Error) => void): () => void {
  return onSnapshot(collection(db, ...root(uid), 'cards', cardId, 'files'), (snap) => {
    onFiles(snap.docs.map((d) => ({ ...(d.data() as Omit<CardFile, 'id'>), id: d.id })));
  }, onError);
}

/** A card's thread, oldest first. Entry ids sort chronologically (zero padded index, then epoch milliseconds). */
export function watchEntries(uid: string, cardId: string, onEntries: (e: Entry[]) => void, onError: (e: Error) => void): () => void {
  const q = query(collection(db, ...root(uid), 'cards', cardId, 'entries'), orderBy(documentId()));
  const when = (e: Entry) => { const t = Date.parse(e.ts); return Number.isNaN(t) ? 0 : t; };
  return onSnapshot(q, (snap) => {
    // Ids sort by position for old entries and by time for new ones, so order by the entry's own time.
    const all = snap.docs.map((d) => ({ ...(d.data() as Omit<Entry, 'id'>), id: d.id }));
    onEntries(all.sort((a, b) => when(a) - when(b) || a.id.localeCompare(b.id)));
  }, onError);
}

/**
 * His reply. The entry, the card's preview fields and the intent go in one batch. The count uses
 * increment so two appends cannot write the same number. A reply on a card that was his hands it
 * to Nexo, as the old board does, so it leaves his queue straight away.
 */
export function addEntry(uid: string, card: Card, text: string): Promise<void> {
  const now = new Date();
  const ts = now.toISOString();
  const entryId = String(now.getTime());
  const entry = { by: 'eduardo', text, ts };
  const batch = writeBatch(db);
  batch.set(doc(db, ...root(uid), 'cards', card.id, 'entries', entryId), entry);
  batch.update(doc(db, ...root(uid), 'cards', card.id), {
    entryCount: increment(1), last: entry, ...(card.for === 'you' && card.status !== 'done' && card.type !== 'ASSIGNMENT' ? { for: 'nexo' } : {}),
  });
  intent(batch, uid, { type: 'reply', cardId: card.id, text, ts, entryId });
  return batch.commit();
}

const asDrafts = (snap: { docs: { id: string; data: () => unknown }[] }): Draft[] => snap.docs.map((d) => ({ ...(d.data() as Omit<Draft, 'id'>), id: d.id }));

/** Drafts that still need him. Sent ones are asked for by the screens that show them: there are far more of those, and more each week. */
export function watchDrafts(uid: string, onDrafts: (d: Draft[]) => void, onError: (e: Error) => void): () => void {
  const q = query(collection(db, ...root(uid), 'drafts'), where('status', 'in', ['drafted', 'needs-info']));
  return onSnapshot(q, (snap) => onDrafts(asDrafts(snap)), onError);
}

/** How many days of sent drafts Drafts and the search read. */
export const SENT_DAYS = 30;

/**
 * Sent drafts, for Drafts and the search: the last month from the server, and older ones as far as this phone has them, which
 * costs no reads. `all` reads every one.
 */
export function watchSentDrafts(uid: string, all: boolean, onDrafts: (d: Draft[]) => void, onError: (e: Error) => void): () => void {
  const drafts = collection(db, ...root(uid), 'drafts');
  const every = query(drafts, where('status', '==', 'sent'));
  let older: Draft[] = [];
  let live: Draft[] | null = null;
  let on = true;
  const tell = () => { if (on && live) onDrafts(mergeDrafts(live, older)); };
  if (!all) void getDocsFromCache(every).then((snap) => { older = asDrafts(snap); tell(); }, () => {});
  const stop = onSnapshot(all ? every : query(drafts, where('sentAt', '>=', doneCutoff(new Date(), SENT_DAYS))), (snap) => { live = asDrafts(snap).filter((d) => d.status === 'sent'); tell(); }, onError);
  return () => { on = false; stop(); };
}

/** The sent drafts of one card, for the links on it. */
export function watchSentOf(uid: string, cardId: string, onDrafts: (d: Draft[]) => void): () => void {
  const q = query(collection(db, ...root(uid), 'drafts'), where('linkedNote', '==', cardId), where('status', '==', 'sent'));
  return onSnapshot(q, (snap) => onDrafts(asDrafts(snap)), (e) => console.warn('[drafts]', e));
}

const draftRef = (uid: string, id: string) => doc(db, ...root(uid), 'drafts', id);

function draftAction(uid: string, id: string, action: 'copied' | 'sent' | 'discarded', fields: Record<string, unknown>): Promise<void> {
  const batch = writeBatch(db);
  batch.update(draftRef(uid, id), fields);
  intent(batch, uid, { type: 'draft', draftId: id, action });
  return batch.commit();
}

/** Marks a draft copied. The draft stays until he says it was sent or drops it. */
export function markCopied(uid: string, id: string): Promise<void> {
  return draftAction(uid, id, 'copied', { copiedAt: new Date().toISOString() });
}

/** He sent it himself, elsewhere. The app never sends mail. */
export function markSent(uid: string, id: string, closeCard?: string): Promise<void> {
  const batch = writeBatch(db);
  const at = new Date().toISOString();
  batch.update(draftRef(uid, id), { status: 'sent', sentAt: at, sentBy: 'eduardo', sentVia: 'elsewhere' });
  intent(batch, uid, { type: 'draft', draftId: id, action: 'sent' });
  // nmwx0050fst8: "marking a card as sent out sending it should also mark a send draft card task as done".
  if (closeCard) {
    batch.update(doc(db, ...root(uid), 'cards', closeCard), { status: 'done', doneAt: at });
    intent(batch, uid, { type: 'done', cardId: closeCard });
  }
  return batch.commit();
}

/** The card a sent draft closes: its linked card, only when no other draft on it is still pending and it is
 * not an INFO or ASSIGNMENT card (a mail plus a LINE reply keeps the card open until both are out). */
export function cardClosedBySend(draft: Draft, drafts: Draft[], cards: Card[]): string | undefined {
  const card = cards.find((c) => c.id === draft.linkedNote);
  if (!card || card.status !== 'open' || card.type === 'INFO' || card.type === 'ASSIGNMENT') return undefined;
  const others = drafts.some((d) => d.id !== draft.id && d.linkedNote === card.id && (d.status === 'drafted' || d.status === 'needs-info'));
  return others ? undefined : card.id;
}

/** Drafts still pending on a card, which closing the card retires. */
export function pendingDraftsOf(cardId: string, drafts: Draft[]): string[] {
  return drafts.filter((d) => d.linkedNote === cardId && (d.status === 'drafted' || d.status === 'needs-info')).map((d) => d.id);
}

export function discardDraft(uid: string, id: string): Promise<void> {
  return draftAction(uid, id, 'discarded', { status: 'discarded', discardedAt: new Date().toISOString() });
}

/** He rewrote the draft himself. The text Copy and Send use is now his. */
/** `was`: the text his box was filled with, so the PC can tell when he had not seen the newest one. */
export function editDraft(uid: string, draft: Draft, text: string, was?: string): Promise<void> {
  const batch = writeBatch(db);
  // The English of a Japanese draft was written for the old text (card nmx6zjri8dzd); the card says so until Nexo redoes it.
  const stale = draft.translation && draft.text !== text ? { translationOutdated: true } : {};
  batch.update(draftRef(uid, draft.id), { text, editedAt: new Date().toISOString(), editedBy: 'eduardo', ...stale, ...(draft.status === 'needs-info' ? { status: 'drafted' } : {}) });
  intent(batch, uid, { type: 'draft', action: 'edit', draftId: draft.id, text, ...(was === undefined ? {} : { was }) });
  return batch.commit();
}

/** He tells Nexo what to change; Nexo rewrites it. Edit and Send stay hidden until the new text lands. */
export function reviseDraft(uid: string, draft: Draft, instruction: string): Promise<void> {
  const at = new Date().toISOString();
  const batch = writeBatch(db);
  batch.update(draftRef(uid, draft.id), { revise: { text: instruction, at, by: 'eduardo' } });
  intent(batch, uid, { type: 'draft', action: 'revise', draftId: draft.id, text: instruction, entryId: String(Date.now()) });
  return batch.commit();
}

/**
 * His list of modifications for a draft, applied by the Fude helper within seconds (card nmwx1kxvbox9, "just like fude").
 * Kept in draftEdits/{draftId}, not on the draft, because sync rewrites drafts/{id} whole from state.json and would wipe it.
 * The text travels with the request, so a draft that changes meanwhile makes the result stale instead of wrong.
 */
export function requestDraftEdits(uid: string, draft: Draft, instructions: string): Promise<void> {
  return setDoc(doc(db, ...root(uid), 'draftEdits', draft.id), { status: 'requested', text: draft.text ?? '', instructions, at: new Date().toISOString() });
}

export function clearDraftEdits(uid: string, draftId: string): Promise<void> {
  return deleteDoc(doc(db, ...root(uid), 'draftEdits', draftId));
}

/** The helper's answer for one draft, or null when nothing was asked. */
export function watchDraftEdits(uid: string, draftId: string, on: (r: EditRequest | null) => void): () => void {
  return onSnapshot(doc(db, ...root(uid), 'draftEdits', draftId), (snap) => on(snap.exists() ? (snap.data() as EditRequest) : null), () => on(null));
}

/** Attach a file to a draft. The preview goes on the draft at once; the loop attaches it when it sends. */
export function attachToDraft(uid: string, draft: Draft, file: DraftAttachment): Promise<void> {
  const batch = writeBatch(db);
  batch.update(draftRef(uid, draft.id), { attachments: arrayUnion({ ...file }) });
  intent(batch, uid, { type: 'draft', action: 'attach', draftId: draft.id, file });
  return batch.commit();
}

/** Take a file off a draft. The file stays on the card. */
export function detachFromDraft(uid: string, draft: Draft, fileId: string): Promise<void> {
  const batch = writeBatch(db);
  batch.update(draftRef(uid, draft.id), { attachments: (draft.attachments ?? []).filter((f) => f.id !== fileId) });
  intent(batch, uid, { type: 'draft', action: 'detach', draftId: draft.id, fileId });
  return batch.commit();
}

/** Replace To, Cc and Bcc on a draft. */
export function setRecipients(uid: string, draft: Draft, lists: { to: string[]; cc: string[]; bcc: string[] }): Promise<void> {
  const batch = writeBatch(db);
  batch.update(draftRef(uid, draft.id), { ...lists });
  intent(batch, uid, { type: 'draft', action: 'recipients', draftId: draft.id, ...lists });
  return batch.commit();
}

/** He supplies the missing detail on a needs-info draft; Nexo redrafts with it. */
export function answerDraft(uid: string, draft: Draft, detail: string): Promise<void> {
  const batch = writeBatch(db);
  batch.update(draftRef(uid, draft.id), { answer: detail, answeredAt: new Date().toISOString() });
  intent(batch, uid, { type: 'draft', action: 'answer', draftId: draft.id, text: detail, entryId: String(Date.now()) });
  return batch.commit();
}

/**
 * He pressed Send. This is the explicit act the sending policy asks for, for exactly this text. The
 * app sends nothing itself: the loop does, from state.json, and only if the draft is still the one he saw.
 */
export function requestSend(uid: string, draft: Draft): Promise<void> {
  const batch = writeBatch(db);
  batch.update(draftRef(uid, draft.id), { sendRequestedAt: new Date().toISOString() });
  intent(batch, uid, { type: 'draft', draftId: draft.id, action: 'send', text: draft.text ?? '',
    to: draft.to ?? [], cc: draft.cc ?? [], bcc: draft.bcc ?? [], subject: draft.subject ?? '' });   // as he saw them: sync refuses if they changed
  return batch.commit();
}

/**
 * When the sync service last completed a cycle, or null if it never has. `fromCache` is true while the
 * value is the one saved on the phone and the server has not answered yet, so the screen can tell
 * "still connecting" from "the heartbeat really stopped".
 */
export function watchSync(uid: string, onTime: (ms: number | null, fromCache: boolean, outbox?: OutboxInfo) => void): () => void {
  return onSnapshot(doc(db, ...root(uid), 'meta', 'sync'), { includeMetadataChanges: true }, (snap) => {
    const d = snap.data() as { lastCycleAt?: string; outbox?: OutboxInfo } | undefined;
    const t = Date.parse(String(d?.lastCycleAt ?? ''));
    onTime(Number.isNaN(t) ? null : t, snap.metadata.fromCache, d?.outbox);
  }, () => onTime(null, false));
}

/** What Nexo is doing right now: idle, called and waiting, or working through cards. */
export function watchNexo(uid: string, onStatus: (s: NexoStatus | null) => void): () => void {
  return onSnapshot(doc(db, ...root(uid), 'meta', 'nexo'), (snap) => onStatus(snap.exists() ? (snap.data() as NexoStatus) : null), () => onStatus(null));
}

/** Prompts waiting for him to take to another model and bring back. */
export function watchRelays(uid: string, onRelays: (r: Relay[]) => void, onError: (e: Error) => void): () => void {
  const q = query(collection(db, ...root(uid), 'relays'), where('status', '==', 'open'));
  return onSnapshot(q, (snap) => onRelays(snap.docs.map((d) => ({ ...(d.data() as Omit<Relay, 'id'>), id: d.id }))), onError);
}

/** Answers he has pasted back that Nexo has not filed yet. */
export function watchAnsweredRelays(uid: string, onRelays: (r: Relay[]) => void, onError: (e: Error) => void): () => void {
  const q = query(collection(db, ...root(uid), 'relays'), where('status', '==', 'answered'));
  return onSnapshot(q, (snap) => onRelays(snap.docs.map((d) => ({ ...(d.data() as Omit<Relay, 'id'>), id: d.id }))), onError);
}

export function answerRelay(uid: string, relay: Relay, text: string): Promise<void> {
  const batch = writeBatch(db);
  batch.update(doc(db, ...root(uid), 'relays', relay.id), { response: text, status: 'answered', answeredAt: new Date().toISOString() });
  intent(batch, uid, { type: 'relay', action: 'answer', relayId: relay.id, text });
  return batch.commit();
}

export function closeRelay(uid: string, relay: Relay): Promise<void> {
  const batch = writeBatch(db);
  batch.update(doc(db, ...root(uid), 'relays', relay.id), { status: 'closed' });
  intent(batch, uid, { type: 'relay', action: 'close', relayId: relay.id });
  return batch.commit();
}

/** The info strip's data, which board/today_strip.py writes and the sync copies to `meta/today`. */
export function watchTodayInfo(uid: string, onInfo: (t: TodayInfo | null) => void): () => void {
  return onSnapshot(doc(db, ...root(uid), 'meta', 'today'), (snap) => {
    const v = snap.exists() ? (snap.data() as { value?: TodayInfo }).value : null;
    onInfo(v ?? null);
  }, () => onInfo(null));
}

/** What the app has learned about his mornings, and the log of suggestions it asked him about. */
export function watchWake(uid: string, on: (w: WakeDoc | null) => void): () => void {
  return onSnapshot(doc(db, ...root(uid), 'meta', 'wake'), (snap) => on(snap.exists() ? (snap.data() as WakeDoc) : null), () => on(null));
}

/** Remember tomorrow's suggestion so the question the next morning can refer to it. Never overwrites an answered one. */
export function recordWake(uid: string, date: string, rec: WakeRecord): Promise<void> {
  return setDoc(doc(db, ...root(uid), 'meta', 'wake'), { log: { [date]: rec } }, { merge: true });
}

/** His answer about a morning: stores it and the updated numbers in one write. */
export function answerWake(uid: string, date: string, rec: WakeRecord, feedback: WakeFeedback, prefs: WakePrefs): Promise<void> {
  return setDoc(doc(db, ...root(uid), 'meta', 'wake'), { prefs: applyFeedback(prefs, rec.basis, feedback), log: { [date]: { ...rec, feedback } } }, { merge: true });
}

/** Pause Nexo until a time, or wake it (null). While it sleeps it makes no model calls, so it costs nothing. */
export function setSleep(uid: string, until: Date | null): Promise<void> {
  const batch = writeBatch(db);
  intent(batch, uid, { type: 'sleep', until: until ? until.toISOString() : null });
  return batch.commit();
}

/** "Check my mail now": the next tick runs the normal mail check, drafting only, instead of waiting for its slot. */
export function requestMailCheck(uid: string): Promise<void> {
  const batch = writeBatch(db);
  intent(batch, uid, { type: 'mailcheck' });
  return batch.commit();
}

/** Cards he has finished. Read only while the Shelf is open: a few hundred documents, cached after the first time. */
export function watchDoneCards(uid: string, onCards: (c: Card[]) => void, onError: (e: Error) => void): () => void {
  const q = query(collection(db, ...root(uid), 'cards'), where('status', '==', 'done'));
  return onSnapshot(q, (snap) => onCards(snap.docs.map((d) => normCard({ ...(d.data() as Omit<Card, 'id'>), id: d.id })).filter(shown)), onError);
}

/**
 * Cards he wrote on that Nexo has since answered, for News on Today. Found by the last entry's time and not `doneAt`, which
 * a card Nexo closes does not carry. The list knows only a card's last message, so whether he ever wrote is asked per card.
 */
export function watchAnswered(uid: string, onCards: (c: Asked[]) => void, onError: (e: Error) => void): () => void {
  const q = query(collection(db, ...root(uid), 'cards'), where('last.ts', '>=', doneCutoff(new Date(), NEWS_DAYS)));   // reportable() keeps the exact two days
  let turn = 0;
  const askedAt = loadAsked(uid);
  const stop = onSnapshot(q, (snap) => {
    const mine = ++turn;
    const now = new Date();
    const cards = snap.docs.map((d) => normCard({ ...(d.data() as Omit<Card, 'id'>), id: d.id })).filter((c) => shown(c) && reportable(c, now));
    void Promise.all(cards.map(async (c): Promise<Asked[]> => {
      const key = askedKey(c);
      let at = askedAt.get(key);
      if (at === undefined) {
        const his = await getDocs(query(collection(db, ...root(uid), 'cards', c.id, 'entries'), where('by', '==', 'eduardo')));
        at = his.docs.map((d) => (d.data() as Entry).ts).sort((a, b) => Date.parse(a) - Date.parse(b)).pop() ?? '';
        // Offline, an empty answer only means the phone does not have it.
        if (at || !his.metadata.fromCache) askedAt.set(key, at);
      }
      return at ? [{ ...c, askedAt: at }] : [];
    })).then((r) => { if (mine === turn) { saveAsked(uid, askedAt, cards); onCards(r.flat()); } }, onError);
  }, onError);
  return () => { turn = -1; stop(); };
}

/**
 * Cards finished since `sinceIso`. The Shelf shows the newest forty anyway, so it asks for the last month instead
 * of every card he has ever finished (hundreds of reads each time the listener has been closed for half an hour).
 * One range on one field needs no composite index. A reopened card loses `doneAt`, and onlyDone covers the gap.
 */
export function watchRecentDoneCards(uid: string, sinceIso: string, onCards: (c: Card[]) => void, onError: (e: Error) => void): () => void {
  const q = query(collection(db, ...root(uid), 'cards'), where('doneAt', '>=', sinceIso));
  return onSnapshot(q, (snap) => onCards(onlyDone(snap.docs.map((d) => normCard({ ...(d.data() as Omit<Card, 'id'>), id: d.id })).filter(shown))), onError);
}

export function watchClosedRelays(uid: string, onRelays: (r: Relay[]) => void, onError: (e: Error) => void): () => void {
  const q = query(collection(db, ...root(uid), 'relays'), where('status', 'in', ['filed', 'closed']));
  return onSnapshot(q, (snap) => onRelays(snap.docs.map((d) => ({ ...(d.data() as Omit<Relay, 'id'>), id: d.id }))), onError);
}

export function watchResources(uid: string, onItems: (r: Resource[]) => void, onError: (e: Error) => void): () => void {
  return onSnapshot(collection(db, ...root(uid), 'resources'), (snap) => onItems(snap.docs.map((d) => ({ ...(d.data() as Omit<Resource, 'id'>), id: d.id }))), onError);
}

export function addResource(uid: string, r: { title: string; url: string; note: string; kind: string }): Promise<void> {
  const id = `res-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
  const batch = writeBatch(db);
  batch.set(doc(db, ...root(uid), 'resources', id), { id, ...r, ts: new Date().toISOString() });
  intent(batch, uid, { type: 'resource', action: 'add', resourceId: id, ...r });
  return batch.commit();
}

/** Resources are archived and restored, never deleted. */
export function archiveResource(uid: string, r: Resource, archived: boolean): Promise<void> {
  const batch = writeBatch(db);
  batch.update(doc(db, ...root(uid), 'resources', r.id), { archived });
  intent(batch, uid, { type: 'resource', action: archived ? 'archive' : 'restore', resourceId: r.id });
  return batch.commit();
}

export function watchMemos(uid: string, onItems: (m: Memo[]) => void, onError: (e: Error) => void): () => void {
  return onSnapshot(collection(db, ...root(uid), 'memos'), (snap) => onItems(snap.docs.map((d) => ({ ...(d.data() as Omit<Memo, 'id'>), id: d.id })).filter(shown)), onError);
}

/** Keep a thought. Tags are set by hand now: the old board asked a model on the page to tag it, which the page can no longer do. */
export function addMemo(uid: string, text: string, tags: string[]): Promise<void> {
  const id = `m-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
  const batch = writeBatch(db);
  batch.set(doc(db, ...root(uid), 'memos', id), { id, text, tags, ts: new Date().toISOString() });
  intent(batch, uid, { type: 'memo', action: 'add', memoId: id, text, tags });
  return batch.commit();
}

export function watchAllocations(uid: string, onItems: (a: Alloc[]) => void, onError: (e: Error) => void): () => void {
  return onSnapshot(collection(db, ...root(uid), 'allocations'), (snap) => onItems(snap.docs.map((d) => ({ ...(d.data() as Omit<Alloc, 'id'>), id: d.id }))), onError);
}

const allocRef = (uid: string, id: string) => doc(db, ...root(uid), 'allocations', id);

export function addAlloc(uid: string, a: { label: string; amount: number; tag: string; month: string }): Promise<void> {
  const id = `a${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
  const batch = writeBatch(db);
  batch.set(allocRef(uid, id), { id, label: a.label, amount: a.amount, done: false, recurring: true, month: a.month, ts: new Date().toISOString(), ...(a.tag ? { tag: a.tag } : {}) });
  intent(batch, uid, { type: 'alloc', action: 'add', allocId: id, ...a });
  return batch.commit();
}

export function toggleAlloc(uid: string, a: Alloc): Promise<void> {
  const batch = writeBatch(db);
  batch.update(allocRef(uid, a.id), { done: !a.done });
  intent(batch, uid, { type: 'alloc', action: 'toggle', allocId: a.id, done: !a.done });
  return batch.commit();
}

export function editAlloc(uid: string, a: Alloc, change: { label?: string; amount?: number; tag?: string }): Promise<void> {
  const batch = writeBatch(db);
  batch.update(allocRef(uid, a.id), { ...change, editedAt: new Date().toISOString() });
  intent(batch, uid, { type: 'alloc', action: 'edit', allocId: a.id, ...change });
  return batch.commit();
}

export function repeatAlloc(uid: string, a: Alloc): Promise<void> {
  const next = a.recurring === false;
  const batch = writeBatch(db);
  batch.update(allocRef(uid, a.id), { recurring: next });
  intent(batch, uid, { type: 'alloc', action: 'repeat', allocId: a.id, recurring: next });
  return batch.commit();
}

/** The first time the Money tab opens in a month with no lines, ask for the month to be seeded from the last one. */
export function seedAllocMonth(uid: string, month: string): Promise<void> {
  const batch = writeBatch(db);
  intent(batch, uid, { type: 'alloc', action: 'seed', month });
  return batch.commit();
}

/** The market list and its log live in one document, `meta/market`, under `value`. */
export function watchMarket(uid: string, onMarket: (m: Market | null) => void): () => void {
  return onSnapshot(doc(db, ...root(uid), 'meta', 'market'), (snap) => onMarket(snap.exists() ? liveMarket((snap.data() as { value?: Market }).value ?? null) : null), () => onMarket(null));
}

export function watchReceipts(uid: string, onItems: (r: Receipt[]) => void, onError: (e: Error) => void): () => void {
  return onSnapshot(collection(db, ...root(uid), 'receipts'), (snap) => onItems(snap.docs.map((d) => ({ ...(d.data() as Omit<Receipt, 'id'>), id: d.id })).filter(shown)), onError);
}

const rid = (p: string) => `${p}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;

/** One tap logs a purchase. The preview goes into the document's own log; the sync writes the real one. */
export function logPurchase(uid: string, item: { id: string; name: string }): Promise<void> {
  const id = rid('ml');
  const batch = writeBatch(db);
  batch.update(doc(db, ...root(uid), 'meta', 'market'), { 'value.log': arrayUnion({ id, itemId: item.id, name: item.name, ts: new Date().toISOString(), price: null }) });
  intent(batch, uid, { type: 'market', action: 'log', logId: id, itemId: item.id, name: item.name });
  return batch.commit();
}

export function addMarketItem(uid: string, name: string): Promise<void> {
  const id = rid('mi');
  const batch = writeBatch(db);
  batch.update(doc(db, ...root(uid), 'meta', 'market'), { 'value.items': arrayUnion({ id, name }) });
  intent(batch, uid, { type: 'market', action: 'item', itemId: id, name });
  return batch.commit();
}

export function addReceipt(uid: string, r: { amount: number; cat: string; vendor: string }): Promise<void> {
  const id = rid('r');
  const batch = writeBatch(db);
  batch.set(doc(db, ...root(uid), 'receipts', id), { id, ...r, ts: new Date().toISOString() });
  intent(batch, uid, { type: 'receipt', action: 'add', receiptId: id, ...r });
  return batch.commit();
}

/** Tick one line of a card's "Bring" or "Steps" list. A fully ticked list never closes the card. */
export function tickBring(uid: string, card: Card, index: number, got: boolean): Promise<void> {
  const bring = (card.bring ?? []).map((b, i) => (i === index ? { ...b, got } : b));
  const batch = writeBatch(db);
  batch.update(doc(db, ...root(uid), 'cards', card.id), { bring });
  intent(batch, uid, { type: 'checklist', action: 'bring', cardId: card.id, index, got });
  return batch.commit();
}

/**
 * Choose the train journey he took or will take on a trip card. Only plan.<side>.selected is written, by dotted path, so the rest of
 * the plan stays as it is; null goes back to the planned one. The intent carries the choice into the loop's copy of the card.
 */
export function selectTrip(uid: string, card: Card, side: 'out' | 'back', id: string | null): Promise<void> {
  const batch = writeBatch(db);
  batch.update(doc(db, ...root(uid), 'cards', card.id), { [`plan.${side}.selected`]: id === null ? deleteField() : id });
  intent(batch, uid, { type: 'tripselect', cardId: card.id, side, id });
  return batch.commit();
}

const departRef = (uid: string, cardId: string) => doc(db, ...root(uid), 'departs', cardId);

/** Ask the PC for routes from this minute (PM relaunch/depart.py). It does not wait in the outbox, which stands still while Nexo is writing. */
export function askDepart(uid: string, cardId: string): Promise<void> {
  return setDoc(departRef(uid, cardId), { status: 'asked', at: new Date().toISOString() });
}

export function watchDepart(uid: string, cardId: string, on: (d: DepartDoc | null) => void): () => void {
  return onSnapshot(departRef(uid, cardId), (s) => on(s.exists() ? (s.data() as DepartDoc) : null), () => on(null));
}

/** Take a late route: it joins the ones on the card and becomes the chosen one. The planned one stays in the list, and the way back is left as it is. */
export function takeDepart(uid: string, card: Card, route: LateRoute, due: string | null | undefined): Promise<void> {
  const { lateMin: _, ...option } = route;
  const out = card.plan?.out, batch = writeBatch(db);
  batch.update(doc(db, ...root(uid), 'cards', card.id), {
    'plan.out.options': withLate(out, option), 'plan.out.selected': option.id, ...(due && !out?.dueArrive ? { 'plan.out.dueArrive': due } : {}),
  });
  batch.delete(departRef(uid, card.id));
  intent(batch, uid, { type: 'tripdepart', cardId: card.id, option, due: due ?? null });
  return batch.commit();
}

export function tickItem(uid: string, card: Card, itemId: string, done: boolean): Promise<void> {
  const items = (card.items ?? []).map((x) => (x.id === itemId ? { ...x, done } : x));
  const batch = writeBatch(db);
  batch.update(doc(db, ...root(uid), 'cards', card.id), { items });
  intent(batch, uid, { type: 'checklist', action: 'item-toggle', cardId: card.id, itemId, done });
  return batch.commit();
}

export function addItem(uid: string, card: Card, text: string): Promise<void> {
  const itemId = `it${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
  const items = [...(card.items ?? []), { id: itemId, text, done: false }];
  const batch = writeBatch(db);
  batch.update(doc(db, ...root(uid), 'cards', card.id), { items });
  intent(batch, uid, { type: 'checklist', action: 'item-add', cardId: card.id, itemId, text });
  return batch.commit();
}

const NEXT_PRIO: Record<string, 'high' | 'normal' | 'low'> = { high: 'normal', normal: 'low', low: 'high', med: 'low' };

/** Cycle Now, Soon, Whenever. */
export function cyclePriority(uid: string, card: Card): Promise<void> {
  const next = NEXT_PRIO[card.prio ?? 'normal'] ?? 'high';
  const batch = writeBatch(db);
  batch.update(doc(db, ...root(uid), 'cards', card.id), { prio: next });
  intent(batch, uid, { type: 'priority', cardId: card.id, prio: next });
  return batch.commit();
}

/** Give a card another tag. What else changes with it is in `retagged` (cardmeta.ts). */
export function setTag(uid: string, card: Card, tag: string): Promise<void> {
  const batch = writeBatch(db);
  batch.update(doc(db, ...root(uid), 'cards', card.id), { type: tag, typeBy: 'him', ...(tag === 'QUESTION' ? {} : { ask: deleteField(), askOptions: deleteField() }), ...(tag === 'ASSIGNMENT' ? { for: 'you' } : {}) });
  intent(batch, uid, { type: 'tag', cardId: card.id, value: tag });
  return batch.commit();
}

/** Easy-to-miss flag: true always alerts 15 minutes before, false never, null goes back to Auto. */
export function setIncoming(uid: string, card: Card, value: boolean | null): Promise<void> {
  const batch = writeBatch(db);
  batch.update(doc(db, ...root(uid), 'cards', card.id), { incoming: value === null ? deleteField() : value });
  intent(batch, uid, { type: 'incoming', cardId: card.id, value });
  return batch.commit();
}

/** The last 80 chat messages with Nexo, oldest first. Works from the local cache when offline. */
export function watchChat(uid: string, onMsgs: (m: ChatMsg[]) => void, onError: (e: Error) => void): () => void {
  const q = query(collection(db, ...root(uid), 'chat'), orderBy('ts'), limitToLast(80));
  return onSnapshot(q, (snap) => onMsgs(sortChat(snap.docs.map((d) => ({ ...(d.data() as Omit<ChatMsg, 'id'>), id: d.id })))), onError);
}

/** One message from him. `via` says it was written beside the open page in the Web tab. Firestore queues the write offline, so this resolves when it is saved or synced. */
export function sendChat(uid: string, text: string, files: ChatFile[] = [], via?: 'browser'): Promise<void> {
  const id = String(Date.now());
  return setDoc(doc(db, ...root(uid), 'chat', id), { by: 'you', text, ts: new Date().toISOString(), status: 'new', ...(via ? { via } : {}), ...(files.length ? { files } : {}) });
}

// ---- Ask: deep search ----------------------------------------------------------------------------

/** His searches, newest first. The engine writes progress and the answer back into the same document. */
export function watchAsks(uid: string, onAsks: (a: Ask[]) => void, onError: (e: Error) => void): () => void {
  const q = query(collection(db, ...root(uid), 'searches'), orderBy('ts', 'desc'), limit(40));
  return onSnapshot(q, (snap) => onAsks(snap.docs.map((d) => ({ ...(d.data() as Omit<Ask, 'id'>), id: d.id }))), onError);
}

/** Ask a question. `parent` makes it a follow-up, so the engine reads it against the earlier answer. */
export function startAsk(uid: string, question: string, mode: AskMode, parent?: Ask): Promise<void> {
  const id = String(Date.now());
  return setDoc(doc(db, ...root(uid), 'searches', id), {
    question, mode, status: 'new', ts: new Date().toISOString(),
    ...(parent?.answer ? { parent: { id: parent.id, question: parent.question, answer: parent.answer } } : {}),
  });
}

export function deleteAsk(uid: string, id: string): Promise<void> {
  return deleteDoc(doc(db, ...root(uid), 'searches', id));
}

// ---- deletes -------------------------------------------------------------------------------------
// Nothing is removed. The record gets `deleted: true` in state.json (the sync does that) and is left out of
// Firestore; here the flag is written at once so the row leaves the screen before the sync answers.

const DELETED = () => ({ deleted: true, deletedAt: new Date().toISOString() });

/** Delete a card. An open one is closed with it, so no list can pick it up again. */
export function deleteCard(uid: string, id: string): Promise<void> {
  const batch = writeBatch(db);
  batch.update(doc(db, ...root(uid), 'cards', id), { ...DELETED(), status: 'done' });
  intent(batch, uid, { type: 'delete', kind: 'card', targetId: id });
  return batch.commit();
}

/** "Clear done": the finished cards on the Shelf, by id, so a card finished a moment later is not swept up. */
export function clearDoneCards(uid: string, ids: string[]): Promise<void> {
  const out: Promise<void>[] = [];
  for (let i = 0; i < ids.length; i += 200) {
    const part = ids.slice(i, i + 200);
    const batch = writeBatch(db);
    for (const id of part) batch.update(doc(db, ...root(uid), 'cards', id), DELETED());
    intent(batch, uid, { type: 'delete', kind: 'done-cards', ids: part });
    out.push(batch.commit());
  }
  return Promise.all(out).then(() => undefined);
}

export function deleteMemo(uid: string, id: string): Promise<void> {
  const batch = writeBatch(db);
  batch.update(doc(db, ...root(uid), 'memos', id), DELETED());
  intent(batch, uid, { type: 'delete', kind: 'memo', targetId: id });
  return batch.commit();
}

export function deleteReceipt(uid: string, id: string): Promise<void> {
  const batch = writeBatch(db);
  batch.update(doc(db, ...root(uid), 'receipts', id), DELETED());
  intent(batch, uid, { type: 'delete', kind: 'receipt', targetId: id });
  return batch.commit();
}

/** Undo a market log line. The log is one document, so the line is rewritten with the flag. */
/** Marks one line undone. Only that line is touched: writing the whole list back would lose one logged on another device meanwhile. */
export function lineUndone(batch: WriteBatch, uid: string, market: Market, logId: string): void {
  const ref = doc(db, ...root(uid), 'meta', 'market'), line = market.log.find((l) => l.id === logId);
  if (!line) return;
  batch.update(ref, { 'value.log': arrayRemove(line) });
  batch.update(ref, { 'value.log': arrayUnion({ ...line, deleted: true }) });
}

export function undoPurchase(uid: string, market: Market, logId: string): Promise<void> {
  const batch = writeBatch(db);
  lineUndone(batch, uid, market, logId);
  intent(batch, uid, { type: 'market', action: 'undo', logId });
  return batch.commit();
}

/** Remove a line from a card's free checklist. */
export function removeItem(uid: string, card: Card, itemId: string): Promise<void> {
  const batch = writeBatch(db);
  batch.update(doc(db, ...root(uid), 'cards', card.id), { items: (card.items ?? []).map((x) => (x.id === itemId ? { ...x, deleted: true } : x)) });
  intent(batch, uid, { type: 'checklist', cardId: card.id, action: 'item-remove', itemId });
  return batch.commit();
}

/** The photos on a receipt, from its files subcollection (the receipt document holds only their names). */
export function watchReceiptFiles(uid: string, receiptId: string, onFiles: (f: CardFile[]) => void): () => void {
  return onSnapshot(collection(db, ...root(uid), 'receipts', receiptId, 'files'), (snap) => {
    onFiles(snap.docs.map((d) => ({ ...(d.data() as Omit<CardFile, 'id'>), id: d.id })));
  }, () => onFiles([]));
}

// ---- Sleep: users/{uid}/sleep/{night}. Written straight to Firestore with merge; no sync intent is involved. ----

const sleepDoc = (uid: string, night: string) => doc(db, ...root(uid), 'sleep', night);

/** The last 90 nights, oldest first. */
export function watchSleep(uid: string, on: (recs: SleepRec[]) => void, onError: (e: Error) => void = () => {}): () => void {
  const q = query(collection(db, ...root(uid), 'sleep'), orderBy('night'), limitToLast(90));
  return onSnapshot(q, (snap) => on(snap.docs.map((d) => d.data() as SleepRec)), onError);
}

/** One count per screen opened, a document per local day. The weekly report reads them (PM/nexo/usage.py). */
export function countScreen(uid: string, screen: string, now = new Date()) {
  const day = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  return setDoc(doc(db, ...root(uid), 'meta', `usage-${day}`), { screens: { [screen]: increment(1) } }, { merge: true });
}

/** Pressed when going to bed: the bedtime recorded is `now`. The night is the date of the bedtime from 12:00 on, else the day before. */
export function goToBed(uid: string, now: Date): Promise<string> {
  const bedAt = new Date(now.getTime());
  const night = nightKey(bedAt);
  return setDoc(sleepDoc(uid, night), { night, bed: isoLocal(bedAt), wake: null, rating: null, factors: {}, note: '', source: 'nexo-app', createdAt: serverTimestamp(), updatedAt: serverTimestamp() }, { merge: true }).then(() => night);
}

/** Undo a bedtime pressed by mistake. */
export function undoBed(uid: string, night: string): Promise<void> {
  return deleteDoc(sleepDoc(uid, night));
}

export function imUp(uid: string, night: string, now: Date): Promise<void> {
  return setDoc(sleepDoc(uid, night), { wake: isoLocal(now), updatedAt: serverTimestamp() }, { merge: true });
}

export function rateSleep(uid: string, night: string, rating: number | null, factors: Record<string, boolean | number>, note: string): Promise<void> {
  return setDoc(sleepDoc(uid, night), { rating, factors, note, updatedAt: serverTimestamp() }, { merge: true });
}

/** A night he forgot to record, written afterwards with its times and rating. The `night` field is what watchSleep orders by. */
export function addNight(uid: string, night: string, bed: [number, number], wake: [number, number], rating: number | null, factors: Record<string, boolean | number>, note: string): Promise<void> {
  return setDoc(sleepDoc(uid, night), { night, bed: isoLocal(bedDate(night, bed[0], bed[1])), wake: isoLocal(wakeDate(night, wake[0], wake[1])), rating, factors, note, source: 'nexo-app-late', createdAt: serverTimestamp(), updatedAt: serverTimestamp() }, { merge: true });
}

/** Fix a forgotten bedtime or wake time. Times are clock values on the night's own dates. */
export function editSleep(uid: string, night: string, times: { bed?: [number, number]; wake?: [number, number] | null }): Promise<void> {
  const data: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (times.bed) data['bed'] = isoLocal(bedDate(night, times.bed[0], times.bed[1]));
  if (times.wake !== undefined) data['wake'] = times.wake === null ? null : isoLocal(wakeDate(night, times.wake[0], times.wake[1]));
  return setDoc(sleepDoc(uid, night), data, { merge: true });
}

// ---- Rest: users/{uid}/rest/{date}. Like sleep, written straight to Firestore with merge; only rest days exist, so the list stays short. ----

const restDoc = (uid: string, date: string) => doc(db, ...root(uid), 'rest', date);

/** The last 30 rest days, oldest first. */
export function watchRest(uid: string, on: (recs: RestRec[]) => void, onError: (e: Error) => void = () => {}): () => void {
  const q = query(collection(db, ...root(uid), 'rest'), orderBy('date'), limitToLast(30));
  // A day marked but not yet rated has no rating fields at all, so they are filled in as null here; writing null on marking would wipe a rating.
  return onSnapshot(q, (snap) => on(snap.docs.map((d) => ({ kind: 'full', wellbeing: null, performance: null, ...(d.data() as Partial<RestRec>) }) as RestRec)), onError);
}

/** Mark a day as a rest day. Marking it again keeps any rating already given. */
export function markRestDay(uid: string, date: string, kind: 'full' | 'light'): Promise<void> {
  return setDoc(restDoc(uid, date), { date, kind, source: 'nexo-app', updatedAt: serverTimestamp() }, { merge: true });
}

/** A rest day marked by mistake. */
export function undoRestDay(uid: string, date: string): Promise<void> {
  return deleteDoc(restDoc(uid, date));
}

/** Wellbeing is asked in the evening of the rest day, performance the evening after. Each answer is saved on its own. */
export function rateRest(uid: string, date: string, patch: { wellbeing?: number | null; performance?: number | null; activities?: Record<string, boolean>; note?: string }): Promise<void> {
  const data: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (patch.wellbeing !== undefined) data['wellbeing'] = patch.wellbeing;
  if (patch.performance !== undefined) data['performance'] = patch.performance;
  if (patch.activities !== undefined) data['activities'] = patch.activities;
  if (patch.note !== undefined) data['note'] = patch.note;
  return setDoc(restDoc(uid, date), data, { merge: true });
}

/** What the sync reads to send the bedtime reminder. */
export function writeSleepPlan(uid: string, plan: SleepPlan): Promise<void> {
  return setDoc(doc(db, ...root(uid), 'meta', 'sleepPlan'), { ...planDoc(plan), updatedAt: serverTimestamp() });
}

/** A card with its thread and attached pictures, for a module that starts work from it (Fude's "Work on it"). */
export async function cardContext(uid: string, card: Card): Promise<Card & { entries: Entry[]; files: CardFile[] }> {
  const [es, fs] = await Promise.all([
    getDocs(query(collection(db, ...root(uid), 'cards', card.id, 'entries'), orderBy(documentId()))),
    getDocs(collection(db, ...root(uid), 'cards', card.id, 'files')),
  ]);
  const thumbs = new Map(fs.docs.map((d) => [d.id, (d.data() as { thumb?: string }).thumb] as const));
  const files = (card.files ?? []).map((f) => { const t = thumbs.get(f.id); return t ? { ...f, thumb: t } : f; });
  return { ...card, entries: es.docs.map((d) => ({ ...(d.data() as Omit<Entry, 'id'>), id: d.id })), files };
}

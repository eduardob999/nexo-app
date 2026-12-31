import { collection, deleteDoc, deleteField, doc, getDoc, getDocFromServer, getDocsFromServer, increment, limit as limitTo, onSnapshot, orderBy, query, runTransaction, setDoc, updateDoc, where, type WriteBatch, writeBatch } from 'firebase/firestore';
import { db } from '../../firebase';
import type { Award, AwardLists } from './awards';
import { AWAY_LOG, type AwaySpan } from './home';
import type { HouseholdDoc } from './household';
import { SEED } from './catalog';
import type { FoodDoc, Place } from './food';
import type { LedgerEntry } from './ledger';
import type { Interval, LogEvent, Member, PlannedItem, Settings, SwapRecord, TaskType } from './model';
import { DEFAULT_SETTINGS } from './model';
import { PLAN_VERSION } from './planner';
import { DAY, dayKey, dayStart } from './time';

/** Everything Kaji keeps lives in `households/{hid}`, a space the people who live together share. Rules: members only. */
const house = (hid: string) => doc(db, 'households', hid);
const sub = (hid: string, name: string) => collection(db, 'households', hid, name);

/** Firestore refuses undefined anywhere in a document. */
export function clean<T>(x: T): T {
  return JSON.parse(JSON.stringify(x)) as T;
}

export type { HouseholdDoc } from './household';
export type Swap = SwapRecord;
export interface PlanDoc { items: PlannedItem[]; at: number; by: string; v?: number }
export interface BusyDoc { events: Record<string, Interval[]>; at: number }
export interface SurveyDoc { answers: Record<string, number>; at: number }
/** Also the Go out / Back home press (home.ts Presence): `out`, `home` and `at` beside `until`. The rules already let members write any field here. */
export interface AwayDoc { until: number; out?: boolean; home?: boolean; at?: number; spans?: Record<string, AwaySpan> }

/** Security rules read the household a moment after it is written, so a write or read made at once can be refused for a split second.
 * Found by testing the live rules with throwaway users: same call, 1.5 seconds later, allowed. Retry only that error. */
export async function retryDenied<T>(fn: () => Promise<T>, tries = 6, ms = 600): Promise<T> {
  let last: unknown;
  for (let i = 0; i < tries; i++) {
    try { return await fn(); } catch (e) {
      last = e;
      if ((e as { code?: string }).code !== 'permission-denied') throw e;
      await new Promise((r) => setTimeout(r, ms));
    }
  }
  throw last;
}

const newId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

// ---- which household is this person in
export function watchMyHousehold(uid: string, on: (hid: string | null) => void): () => void {
  // A missing document read from an empty local copy is not proof that there is no household: on a fresh
  // login the cache is empty, and answering "none" there offers to create a second household. Only the
  // server can say there is none, so a cached "missing" waits, and an error leaves the screen loading.
  return onSnapshot(
    doc(db, 'users', uid, 'meta', 'household'),
    { includeMetadataChanges: true },
    (s) => {
      if (!s.exists() && s.metadata.fromCache) return;
      const id = (s.data() as { id?: string } | undefined)?.id ?? null;
      if (id) { on(id); return; }
      // The listener says there is no household. Ask the server directly before believing it, and say why on screen.
      const diag = window as unknown as { __nexoDiag?: string };
      getDocFromServer(doc(db, 'users', uid, 'meta', 'household')).then(
        (d) => {
          const sid = (d.data() as { id?: string } | undefined)?.id ?? null;
          diag.__nexoDiag = `${diag.__nexoDiag ?? ''} | server says ${d.exists() ? `household ${sid}` : 'no household'} for ${uid}`;
          if (sid) { on(sid); return; }
          // The pointer is missing for this session. Look for the household itself: if this account is a member, use it.
          getDocFromServer(doc(db, 'households', 'casa')).then(
            (h) => {
              const members = (h.data() as { members?: Record<string, string> } | undefined)?.members ?? {};
              diag.__nexoDiag += ` | casa ${h.exists() ? 'exists' : 'missing'}, you ${members[uid] ?? 'not a member'}`;
              if (members[uid]) { void setDoc(doc(db, 'users', uid, 'meta', 'household'), { id: 'casa' }).catch(() => {}); on('casa'); return; }
              on(null);
            },
            (e: unknown) => { diag.__nexoDiag += ` | casa read failed: ${(e as { code?: string }).code ?? String(e)}`; },
          );
        },
        (e: unknown) => { diag.__nexoDiag = `${diag.__nexoDiag ?? ''} | server read failed: ${(e as { code?: string }).code ?? String(e)}`; },
      );
    },
    () => {},
  );
}

export async function createHousehold(uid: string, name: string, myName: string, lang: 'en' | 'es' | 'ja'): Promise<string> {
  // Last line of defence: a second household beside the real one splits the housework in two. Ask the server, and
  // refuse if it already names one, whatever the screen believed when the button was pressed.
  const existing = await getDocFromServer(doc(db, 'users', uid, 'meta', 'household'));
  if (existing.exists()) throw new Error('You already have a household. Reload the app.');
  const hid = newId();
  const now = Date.now();
  await setDoc(house(hid), clean({ name, members: { [uid]: 'owner' }, names: { [uid]: myName }, langs: { [uid]: lang }, createdAt: now } satisfies HouseholdDoc));
  await retryDenied(async () => {
    const batch = writeBatch(db);
    for (const t of SEED) batch.set(doc(sub(hid, 'tasks'), t.id), clean(t.who ? { ...t, who: [] } : t));   // anyone, until they choose
    batch.set(doc(sub(hid, 'settings'), 'main'), clean(DEFAULT_SETTINGS));
    await batch.commit();
  });
  await setDoc(doc(db, 'users', uid, 'meta', 'household'), { id: hid });
  return hid;
}

/** The owner invites a person by the Google address they sign in with. */
export function invite(hid: string, email: string, by: string): Promise<void> {
  return setDoc(doc(sub(hid, 'invites'), email.trim().toLowerCase()), { role: 'member', at: Date.now(), by });
}

/** The invited person adds only their own uid. The rules check the invite and the role. */
export async function join(uid: string, hid: string, myName: string, lang: 'en' | 'es' | 'ja'): Promise<void> {
  await updateDoc(house(hid), { [`members.${uid}`]: 'member', [`names.${uid}`]: myName, [`langs.${uid}`]: lang });
  await retryDenied(() => getDoc(house(hid)));      // wait until the new membership is readable before the screens start listening
  await setDoc(doc(db, 'users', uid, 'meta', 'household'), { id: hid });
}

export function members(h: HouseholdDoc | null): Member[] {
  if (!h) return [];
  return Object.entries(h.members).map(([uid, role]) => ({ uid, role, name: h.names?.[uid] ?? uid.slice(0, 5), lang: 'en' }));
}

// ---- watching
function watchDoc<T>(ref: ReturnType<typeof doc>, on: (x: T | null) => void): () => void {
  return onSnapshot(ref, (s) => on(s.exists() ? (s.data() as T) : null), () => on(null));
}
export const watchHousehold = (hid: string, on: (h: HouseholdDoc | null) => void) => watchDoc<HouseholdDoc>(house(hid), on);
export const watchSettings = (hid: string, on: (s: Settings) => void) => watchDoc<Settings>(doc(sub(hid, 'settings'), 'main'), (s) => on({ ...DEFAULT_SETTINGS, ...(s ?? {}) }));
/** `fresh`: the server's plan, not only this phone's copy of an earlier one. */
export function watchPlan(hid: string, on: (p: PlanDoc | null, fresh: boolean) => void): () => void {
  return onSnapshot(doc(sub(hid, 'plan'), 'current'), { includeMetadataChanges: true }, (s) => on(s.exists() ? (s.data() as PlanDoc) : null, !s.metadata.fromCache), () => on(null, false));
}
export const watchBusy = (hid: string, on: (b: BusyDoc | null) => void) => watchDoc<BusyDoc>(doc(sub(hid, 'busy'), 'main'), on);

export function watchTasks(hid: string, on: (t: TaskType[]) => void): () => void {
  return onSnapshot(sub(hid, 'tasks'), (s) => on(s.docs.map((d) => d.data() as TaskType)), () => on([]));
}
/** From the start of a day, not from this very moment: the same question asked again within half an hour is charged for changes only. */
export function watchLog(hid: string, on: (l: LogEvent[]) => void, days = 120): () => void {
  const q = query(sub(hid, 'log'), where('at', '>=', dayStart(Date.now() - days * DAY)), orderBy('at'));
  return onSnapshot(q, (s) => on(s.docs.map((d) => d.data() as LogEvent)), () => on([]));
}
export function watchSurvey(hid: string, on: (s: Record<string, Record<string, number>>) => void): () => void {
  return onSnapshot(sub(hid, 'survey'), (s) => on(Object.fromEntries(s.docs.map((d) => [d.id, (d.data() as SurveyDoc).answers ?? {}]))), () => on({}));
}
export function watchAway(hid: string, on: (a: Record<string, number>) => void): () => void {
  return onSnapshot(sub(hid, 'away'), (s) => on(Object.fromEntries(s.docs.map((d) => [d.id, (d.data() as AwayDoc).until]))), () => on({}));
}
/** The whole away documents, for who is home: the planner's away-until map is derived from these. */
export function watchAwayDocs(hid: string, on: (a: Record<string, AwayDoc>) => void): () => void {
  return onSnapshot(sub(hid, 'away'), (s) => on(Object.fromEntries(s.docs.map((d) => [d.id, d.data() as AwayDoc]))), () => on({}));
}
/** Swaps were removed on 2026-12-27. Old records stay, and only the planner still reads them (oldDeclines). */
export function watchSwaps(hid: string, on: (s: Swap[]) => void): () => void {
  return onSnapshot(sub(hid, 'swaps'), (s) => on(s.docs.map((d) => d.data() as Swap)), () => on([]));
}

// ---- writing: every edit leaves a line in the history
export function addHistory(hid: string, by: string, what: string, before?: unknown, after?: unknown): Promise<void> {
  return setDoc(doc(sub(hid, 'history'), newId()), clean({ by, what, before: before ?? null, after: after ?? null, at: Date.now() }));
}

// Both writes are made at once: with no signal the first is only confirmed later, and a second waiting for it would be lost with the app.
export async function saveTask(hid: string, by: string, task: TaskType, before?: TaskType): Promise<void> {
  await Promise.all([setDoc(doc(sub(hid, 'tasks'), task.id), clean(task)), addHistory(hid, by, before ? `edit ${task.id}` : `add ${task.id}`, before, task)]);
}
/** Only what changed is written, so a phone with an older copy cannot put back a setting the other one has changed since. */
export async function saveSettings(hid: string, by: string, s: Settings, before: Settings): Promise<void> {
  const keys = ([...new Set([...Object.keys(before), ...Object.keys(s)])] as (keyof Settings)[]).filter((k) => JSON.stringify(s[k]) !== JSON.stringify(before[k]));
  if (!keys.length) return;
  const patch = Object.fromEntries(keys.map((k) => [k, s[k] === undefined ? deleteField() : clean(s[k])]));
  await Promise.all([setDoc(doc(sub(hid, 'settings'), 'main'), patch, { mergeFields: keys }), addHistory(hid, by, 'settings', before, s)]);
}
export function saveSurvey(hid: string, uid: string, answers: Record<string, number>): Promise<void> {
  return setDoc(doc(sub(hid, 'survey'), uid), { answers, at: Date.now() });
}
export function logEvent(hid: string, ev: Omit<LogEvent, 'id'>): Promise<string> {
  const id = newId();
  return setDoc(doc(sub(hid, 'log'), id), clean({ ...ev, id })).then(() => id);
}
export const undoLog = (hid: string, id: string) => deleteDoc(doc(sub(hid, 'log'), id));
/** Undo of that: the same record under the same id. */
export const restoreLog = (hid: string, e: LogEvent) => setDoc(doc(sub(hid, 'log'), e.id), clean(e));
/** The week worked out again, written only over the plan it was worked out from. False when that one changed meanwhile. */
export function replan(hid: string, by: string, from: number | undefined, items: PlannedItem[]): Promise<boolean> {
  const ref = doc(sub(hid, 'plan'), 'current');
  return runTransaction(db, async (t) => {
    const s = await t.get(ref);
    if ((s.exists() ? (s.data() as PlanDoc).at : undefined) !== from) return false;
    t.set(ref, clean({ items, at: Date.now(), by, v: PLAN_VERSION } satisfies PlanDoc));
    return true;
  });
}
/** Someone moved or removed a chore: done on the plan as it is on the server. Gives the plan as it is then; fails with no signal. */
export function changePlan(hid: string, by: string, change: (items: PlannedItem[]) => PlannedItem[]): Promise<PlanDoc> {
  const ref = doc(sub(hid, 'plan'), 'current');
  return runTransaction(db, async (t) => {
    const s = await t.get(ref);
    const next: PlanDoc = { items: change(s.exists() ? (s.data() as PlanDoc).items : []), at: Date.now(), by, v: PLAN_VERSION };
    t.set(ref, clean(next));
    return next;
  });
}
export interface NotToday { uid: string; taskId: string; day: string }
export function watchNotToday(hid: string, on: (n: NotToday[]) => void): () => void {
  return onSnapshot(query(sub(hid, 'requests'), where('kind', '==', 'notToday')), (s) => on(s.docs.map((d) => d.data() as NotToday)), () => on([]));
}
export const addNotToday = (hid: string, uid: string, taskId: string, day: string) =>
  setDoc(doc(sub(hid, 'requests'), `nt-${uid}-${taskId}-${day}`), { kind: 'notToday', uid, taskId, day, at: Date.now() });
/** Away until then, and the stretch itself, which stays when it is over (home.ts AWAY_LOG). `open`: the stretch already running, made longer or shorter. */
export function setAway(hid: string, uid: string, until: number, open?: [string, AwaySpan]): Promise<void> {
  const now = Date.now(), [id, from] = open ? [open[0], open[1].from] : [`${uid}-${now}`, now];
  const batch = writeBatch(db);
  batch.set(doc(sub(hid, 'away'), uid), { until });
  batch.set(doc(sub(hid, 'away'), AWAY_LOG), { spans: { [id]: { uid, from, to: until } } }, { merge: true });
  return batch.commit();
}
const endSpan = (batch: WriteBatch, hid: string, open: [string, AwaySpan] | undefined) => { if (open) batch.set(doc(sub(hid, 'away'), AWAY_LOG), { spans: { [open[0]]: { ...open[1], to: Date.now() } } }, { merge: true }); };
export function clearAway(hid: string, uid: string, open?: [string, AwaySpan]): Promise<void> {
  const batch = writeBatch(db);
  batch.delete(doc(sub(hid, 'away'), uid));
  endSpan(batch, hid, open);
  return batch.commit();
}
/** Go out or Back home, for either person: whoever is at the phone can press it for the other too. */
export function setPresence(hid: string, uid: string, p: AwayDoc, open?: [string, AwaySpan]): Promise<void> {
  const batch = writeBatch(db);
  batch.set(doc(sub(hid, 'away'), uid), clean(p));
  if (p.home) endSpan(batch, hid, open);
  return batch.commit();
}

export async function householdExists(hid: string): Promise<boolean> {
  try { return (await getDoc(house(hid))).exists(); } catch { return false; }
}

// ---- awards (awards.ts): one document per finished week or season under `settings`, which the rules already open to both; merged, so a
// medal from one phone and a prize from the other never overwrite each other. Only award documents carry `start`.
export function watchAwards(hid: string, on: (a: Award[]) => void): () => void {
  return onSnapshot(query(sub(hid, 'settings'), where('start', '>', 0)), (s) => on(s.docs.map((d) => d.data() as Award)), () => on([]));
}
export const saveAward = (hid: string, a: Pick<Award, 'id' | 'kind' | 'start' | 'winner'> & Partial<Award>): Promise<void> => setDoc(doc(sub(hid, 'settings'), a.id), clean(a), { merge: true });
export const watchAwardLists = (hid: string, on: (x: AwardLists) => void) => watchDoc<AwardLists>(doc(sub(hid, 'settings'), 'awards'), (x) => on(x ?? {}));
export const saveAwardLists = (hid: string, x: AwardLists): Promise<void> => setDoc(doc(sub(hid, 'settings'), 'awards'), clean(x), { merge: true });

/**
 * The last season's total, written down once while its chores can still be read, so it does not shrink as they leave the phone. Its own
 * reading of the season's log, from the server, because a phone's copy may be short. Costs one read, and the season's log once per household.
 */
export async function closeSeason(hid: string, start: number, end: number, add: (log: LogEvent[]) => Record<string, number>): Promise<void> {
  const ref = doc(sub(hid, 'settings'), 'awards'), key = dayKey(start);
  const saved = (await getDocFromServer(ref)).data() as AwardLists | undefined;
  if (saved?.seasons?.[key]) return;
  const log = (await getDocsFromServer(query(sub(hid, 'log'), where('at', '>=', start), where('at', '<', end)))).docs.map((d) => d.data() as LogEvent);
  const totals = add(log);
  if (Object.values(totals).some((v) => v > 0)) await setDoc(ref, { seasons: { [key]: totals } }, { merge: true });
}

// ---- shared lists (shopping, trips, anything the two of them keep together). One document per item, so two people editing at once never overwrite each other.
export interface KList { id: string; title: string; at: number; by: string }
export interface KItem { id: string; listId: string; text: string; done: boolean; by: string; at: number; doneBy?: string; doneAt?: number; /** Whole yen, optional. */ price?: number; /** The Money entry this purchase became, once logged. */ ledgerId?: string }
export function watchLists(hid: string, on: (l: KList[]) => void): () => void {
  return onSnapshot(sub(hid, 'lists'), (s) => on(s.docs.map((d) => d.data() as KList).sort((a, b) => a.at - b.at)), () => on([]));
}
export function watchItems(hid: string, on: (i: KItem[]) => void): () => void {
  return onSnapshot(sub(hid, 'listitems'), (s) => on(s.docs.map((d) => d.data() as KItem)), () => on([]));
}
/** The id comes back at once: a write is only acknowledged by the server, and with no signal whatever waited for that would never happen. */
export function addList(hid: string, by: string, title: string): string {
  const id = newId();
  void setDoc(doc(sub(hid, 'lists'), id), clean({ id, title: title.trim(), at: Date.now(), by } satisfies KList));
  return id;
}
export const addItem = (hid: string, by: string, listId: string, text: string, price?: number, at = Date.now()) => {
  const id = newId();
  return setDoc(doc(sub(hid, 'listitems'), id), clean({ id, listId, text: text.trim(), done: false, by, at, ...(price ? { price } : {}) } satisfies KItem));
};
export const setItemMoney = (hid: string, id: string, price: number, ledgerId?: string) =>
  updateDoc(doc(sub(hid, 'listitems'), id), ledgerId ? { price, ledgerId } : { price });
export const tickItem = (hid: string, by: string, id: string, done: boolean) =>
  updateDoc(doc(sub(hid, 'listitems'), id), done ? { done: true, doneBy: by, doneAt: Date.now() } : { done: false, doneBy: '', doneAt: 0 });
export const removeItem = (hid: string, id: string) => deleteDoc(doc(sub(hid, 'listitems'), id));
/** Correct an item, or move it. A price of 0 takes the price away. */
export const editItem = (hid: string, id: string, x: { text: string; price: number; listId: string }) =>
  updateDoc(doc(sub(hid, 'listitems'), id), { text: x.text.trim(), listId: x.listId, price: x.price > 0 ? x.price : deleteField() });
export const renameList = (hid: string, id: string, title: string) => updateDoc(doc(sub(hid, 'lists'), id), { title: title.trim() });
/** The list and its items go together, or none do. */
export function removeList(hid: string, id: string, items: readonly KItem[]): Promise<void> {
  const b = writeBatch(db);
  for (const i of items.slice(0, 450)) b.delete(doc(sub(hid, 'listitems'), i.id));
  b.delete(doc(sub(hid, 'lists'), id));
  return b.commit();
}
/** Undo of a removal: the same documents, as they were. */
export function putBackList(hid: string, list: KList | null, items: readonly KItem[]): Promise<void> {
  const b = writeBatch(db);
  if (list) b.set(doc(sub(hid, 'lists'), list.id), clean(list));
  for (const i of items.slice(0, 450)) b.set(doc(sub(hid, 'listitems'), i.id), clean(i));
  return b.commit();
}

// ---- money ledger
export function watchLedger(hid: string, on: (e: LedgerEntry[]) => void): () => void {
  return onSnapshot(sub(hid, 'ledger'), (s) => on(s.docs.map((d) => d.data() as LedgerEntry).sort((a, b) => b.at - a.at)), () => on([]));
}
/** The id comes back at once, as in `addList`. */
export function addLedger(hid: string, e: Omit<LedgerEntry, 'id'>): string {
  const id = newId();
  void setDoc(doc(sub(hid, 'ledger'), id), clean({ ...e, id }));
  return id;
}
export const removeLedger = (hid: string, id: string) => deleteDoc(doc(sub(hid, 'ledger'), id));

// ---- money splits she asked for (Do it now): pending until one of them confirms here (splits.ts)
/** Only pending splits, at most 20: one small listener, mounted only while the owner has Shared money open. */
export function watchPendingSplits(hid: string, on: (r: import('./splits').SplitRequest[]) => void): () => void {
  return onSnapshot(query(sub(hid, 'requests'), where('kind', '==', 'moneySplit'), where('state', '==', 'pending'), limitTo(20)),
    (s) => on(s.docs.map((d) => ({ ...(d.data() as import('./splits').SplitRequest), id: d.id }))), () => on([]));
}
/** The ledger line (same shape and id scheme as addLedger) and the request marked confirmed, in one batch. */
export async function confirmSplit(hid: string, line: Omit<LedgerEntry, 'id'>, requestId: string, me: string): Promise<string> {
  const id = newId();
  const batch = writeBatch(db);
  batch.set(doc(sub(hid, 'ledger'), id), clean({ ...line, id }));
  batch.update(doc(sub(hid, 'requests'), requestId), { state: 'confirmed', ledgerId: id, decidedBy: me, decidedAt: Date.now() });
  await batch.commit();
  return id;
}
export const declineSplit = (hid: string, requestId: string, me: string) =>
  updateDoc(doc(sub(hid, 'requests'), requestId), { state: 'declined', decidedBy: me, decidedAt: Date.now() });

// ---- the change history, newest first
export interface HistoryEntry { id?: string; by: string; what: string; at: number }
export function watchHistory(hid: string, on: (h: HistoryEntry[]) => void, limit = 40): () => void {
  return onSnapshot(query(sub(hid, 'history'), orderBy('at', 'desc'), limitTo(limit)), (s) => on(s.docs.map((d) => ({ id: d.id, ...(d.data() as HistoryEntry) }))), () => on([]));
}

// ---- requests from the other person to the owner (become cards on his board; nothing happens until he answers)
export function watchAsks(hid: string, uid: string, on: (a: import('./asks').StoredAsk[]) => void): () => void {
  return onSnapshot(query(sub(hid, 'asks'), where('by', '==', uid)), (s) => on(s.docs.map((d) => d.data() as import('./asks').StoredAsk).sort((a, b) => b.at - a.at)), () => on([]));
}

// ---- guest actions (CONTRACT 5): written by her tap, applied by the backend (relaunch/guest_actions.py), never by a model
/** The ask under its own id, so a retry of the same tap writes the same document and the applier never sees it twice. */
export function sendAction(hid: string, a: import('./actions').ActionAsk): Promise<void> {
  return setDoc(doc(sub(hid, 'asks'), a.id), clean(a));
}
/** Undo (or cancel, if it was never applied): the applier runs the stored inverse once. `state: 'new'` is what makes the service look again. */
export function requestUndo(hid: string, id: string, now = Date.now()): Promise<void> {
  return updateDoc(doc(sub(hid, 'asks'), id), { undo: { requestedAt: now }, state: 'new' });
}
export function sendAsk(hid: string, a: Omit<import('./asks').Ask, 'id' | 'state' | 'at'>): Promise<void> {
  const id = newId();
  return setDoc(doc(sub(hid, 'asks'), id), clean({ ...a, id, at: Date.now(), state: 'new' }));
}

/** The doer fills in or changes how it went, later. Only these fields can change on a log entry (the rules enforce it). */
export function rateEvent(hid: string, id: string, r: { effort?: number | undefined; dislike?: number | undefined; enjoyment?: number | undefined; note?: string; minutes?: number }): Promise<void> {
  const patch: Record<string, unknown> = { ratedAt: Date.now() };
  if (typeof r.minutes === 'number' && r.minutes >= 1) patch.minutes = Math.min(Math.round(r.minutes), 1440);
  // a face that was taken off is there without a value; one that is not mentioned stays as it is
  for (const k of ['effort', 'dislike', 'enjoyment'] as const) if (k in r) patch[k] = r[k] ?? deleteField();
  if (typeof r.note === 'string') patch.note = r.note.trim().slice(0, 500);
  return updateDoc(doc(sub(hid, 'log'), id), patch);
}

// ---- the shared-house search (housing.ts). One document per piece in households/{hid}/settings with kind 'kaji-housing', the place and the
// filter the household money share already uses, so the existing rules cover it and no rules change is needed.
export function watchHousing(hid: string, on: (docs: import('./housing').HAny[], fromServer: boolean) => void): () => void {
  const q = query(sub(hid, 'settings'), where('kind', '==', 'kaji-housing'));
  return onSnapshot(q, (s) => on(s.docs.map((d) => d.data() as import('./housing').HAny), !s.metadata.fromCache), () => on([], false));
}
export function saveHousing(hid: string, d: import('./housing').HAny): Promise<void> {
  return setDoc(doc(sub(hid, 'settings'), d.id), clean({ ...d, kind: 'kaji-housing' }));
}
export function patchHousing(hid: string, id: string, patch: Record<string, unknown>): Promise<void> {
  return updateDoc(doc(sub(hid, 'settings'), id), clean(patch) as Record<string, unknown>);
}
export const removeHousing = (hid: string, id: string) => deleteDoc(doc(sub(hid, 'settings'), id));
/** The seed has fixed ids, so two phones seeding at once write the same documents and nothing doubles. */
export async function seedHousing(hid: string, all: import('./housing').HAny[]): Promise<void> {
  const batch = writeBatch(db);
  for (const d of all) batch.set(doc(sub(hid, 'settings'), d.id), clean({ ...d, kind: 'kaji-housing' }));
  await batch.commit();
}
export const housingId = (part: string) => `housing-${part}-${newId()}`;

// ---- sleep for both of them (sharedsleep.ts): households/{hid}/settings, kind 'kaji-sleep', same place and rules as House.
export function watchSharedSleep(hid: string, on: (n: import('./sharedsleep').SharedNight[]) => void): () => void {
  const q = query(sub(hid, 'settings'), where('kind', '==', 'kaji-sleep'));
  return onSnapshot(q, (s) => on(s.docs.map((d) => d.data() as import('./sharedsleep').SharedNight)), () => on([]));
}
export async function saveSharedNights(hid: string, nights: import('./sharedsleep').SharedNight[]): Promise<void> {
  for (let i = 0; i < nights.length; i += 400) {
    const batch = writeBatch(db);
    for (const n of nights.slice(i, i + 400)) batch.set(doc(sub(hid, 'settings'), n.id), clean(n));
    await batch.commit();
  }
}

// ---- leisure (leisure.ts): two docs in households/{hid}/settings, 'leisure' (their list) and 'free-games' (written by PM freegames.py).
export function watchLeisure(hid: string, on: (list: import('./leisure').LeisureDoc | null, free: import('./leisure').FreeDoc | null) => void): () => void {
  let list: import('./leisure').LeisureDoc | null = null;
  let free: import('./leisure').FreeDoc | null = null;
  let seen = 0;                                   // bit 1: list read, bit 2: free games read; nothing is shown before both
  const got = (bit: number) => { seen |= bit; if (seen === 3) on(list, free); };
  const a = onSnapshot(doc(sub(hid, 'settings'), 'leisure'), (s) => { list = s.exists() ? s.data() as import('./leisure').LeisureDoc : null; got(1); }, () => got(1));
  const b = onSnapshot(doc(sub(hid, 'settings'), 'free-games'), (s) => { free = s.exists() ? s.data() as import('./leisure').FreeDoc : null; got(2); }, () => got(2));
  return () => { a(); b(); };
}
export function saveLeisure(hid: string, items: import('./leisure').LeisureItem[]): Promise<void> {
  return setDoc(doc(sub(hid, 'settings'), 'leisure'), clean({ id: 'leisure', kind: 'kaji-leisure', items, at: Date.now() }));
}

// ---- food (food.ts): households/{hid}/settings, kind 'kaji-food', one document per dish, so the existing rules cover it
export function watchFood(hid: string, on: (docs: FoodDoc[]) => void): () => void {
  return onSnapshot(query(sub(hid, 'settings'), where('kind', '==', 'kaji-food')), (s) => on(s.docs.map((d) => d.data() as FoodDoc)), () => on([]));
}
export function saveDish(hid: string, dishId: string, patch: Partial<FoodDoc>): Promise<void> {
  const id = `food-${dishId}`;
  return setDoc(doc(sub(hid, 'settings'), id), clean({ ...patch, id, dishId, kind: 'kaji-food' }), { merge: true });
}
/** One portion more or less. Counted with increment, so two phones pressing at once are both kept. */
export function adjustPortions(hid: string, dishId: string, place: Place, delta: number, current: number): Promise<void> {
  const id = `food-${dishId}`;
  const value = current < 0 ? Math.max(0, delta) : increment(delta);
  return setDoc(doc(sub(hid, 'settings'), id), { id, dishId, kind: 'kaji-food', [place]: value }, { merge: true });
}
export function saveReserve(hid: string, reserve: number): Promise<void> {
  return setDoc(doc(sub(hid, 'settings'), 'food-config'), { id: 'food-config', kind: 'kaji-food', reserve: Math.max(0, reserve) }, { merge: true });
}

/**
 * Files on their way to a card, kept on the phone until they have really arrived.
 *
 * A photo used to be uploaded straight after the card was made, and if the upload failed (the hour-long Google
 * token had lapsed, a bad signal, the popup closed) the file was gone and only a warning flashed. 2026-12-02: the
 * QR photo for a parcel was lost that way, twice. Now a file is written to this queue first, before anything
 * else, and is removed only after both the upload and the card write have succeeded. A failure leaves it here
 * with its error, and `drain` is run again on resume, on coming back online, and from a visible button.
 *
 * Pure logic with injected store and steps, so it can be tested without a browser.
 */
import type { Uploaded } from './drive';
import { PcFailed, PcWaiting } from './pcupload';

/** A course answer written on paper: the question and its model answer go with the photo, to be checked. */
export interface CourseAnswer { id: string; qid: string; q: string; a: string; at: number }

export interface QueueItem {
  id: string;
  uid: string;
  /**
   * Where the file goes. `receiptId` with `guest` is a receipt under a household member's own uid (her Money);
   * `homeworkSet` is a Fude photo, thumbnailed at `thumbMax` px (default 1600, smaller when the thumb is too big).
   */
  target: { cardId?: string; receiptId?: string; guest?: boolean; homeworkSet?: string; thumbMax?: number; courseAnswer?: CourseAnswer };
  draftId?: string;
  /** When set, a reply is added to this card once the file has arrived, because the upload alone tells Nexo nothing. */
  announce?: { id: string; for?: string; status?: string; type?: string };
  file: Blob;
  name: string;
  type: string;
  size: number;
  at: string;
  tries: number;
  /** Failures that waiting does not mend: not a lost connection, not a PC that is off, not a Google tap. */
  refused?: number;
  error?: string;
  /** Kept once the Drive upload has worked, so a retry after a failed card write does not upload it twice. */
  uploaded?: Uploaded;
  /** His PC was asked to save it (pcupload.ts). */
  pc?: boolean;
}

export interface QueueStore {
  all(): Promise<QueueItem[]>;
  put(item: QueueItem): Promise<void>;
  del(id: string): Promise<void>;
}

/** Google needs a tap (a popup) to renew access, which cannot be done unattended. */
export class NeedsTap extends Error {
  constructor(message = 'Google needs one tap to renew access') { super(message); this.name = 'NeedsTap'; }
}

export interface Steps {
  upload(file: File, item: QueueItem): Promise<Uploaded>;
  thumb(file: File, item: QueueItem): Promise<string | undefined>;
  attach(item: QueueItem, up: Uploaded, thumb: string | undefined): Promise<void>;
  announce?(item: QueueItem, up: Uploaded): Promise<void>;
}

/** A file that was refused too often to believe it will ever arrive. He decides; it is never dropped by itself. */
export interface Stuck { id: string; name: string; inDrive: boolean }
export const STUCK_AFTER = 5;
export const stuckOf = (items: readonly QueueItem[]): Stuck[] => items.filter((i) => (i.refused ?? 0) >= STUCK_AFTER).map((i) => ({ id: i.id, name: i.name, inDrive: !!i.uploaded }));

export interface DrainResult { done: number; waiting: number; needsTap: boolean; error?: string; pc?: boolean; stuck?: Stuck[] }

/** How long a window waits for another one that is sending. Past it the files stay queued and that window goes on with them. */
const TURN_MS = 20_000;
/**
 * One window at a time on the queue, which every window of the app shares: two at once sent and announced a file twice.
 * Null when another window kept it. Without Web Locks it just runs.
 */
export async function alone<T>(work: () => Promise<T>, wait = TURN_MS): Promise<T | null> {
  const locks = typeof navigator === 'undefined' ? undefined : navigator.locks;
  if (!locks) return work();
  let mine = false;
  try { return await locks.request('nexo-uploads', { signal: AbortSignal.timeout(wait) }, () => { mine = true; return work(); }); }
  catch (e) { if (mine) throw e; return null; }
}

export function plainError(e: unknown): string {
  const msg = e instanceof Error ? e.message : typeof e === 'string' ? e : 'upload failed';
  return /failed to fetch|network|offline/i.test(msg) ? 'No connection' : msg;
}

export async function drain(store: QueueStore, steps: Steps, only?: (i: QueueItem) => boolean): Promise<DrainResult> {
  return await alone(() => drainNow(store, steps, only)) ?? { done: 0, waiting: (await store.all()).length, needsTap: false };
}

async function drainNow(store: QueueStore, steps: Steps, only?: (i: QueueItem) => boolean): Promise<DrainResult> {
  const items = (await store.all()).filter((i) => (only ? only(i) : true)).sort((a, b) => a.at.localeCompare(b.at));
  let done = 0;
  let needsTap = false;
  let error: string | undefined;
  let pc = false;
  for (const item of items) {
    try {
      const file = new File([item.file], item.name, { type: item.type });
      const up = item.uploaded ?? await steps.upload(file, item);
      if (!item.uploaded) { item.uploaded = up; await store.put(item); }
      await steps.attach(item, up, await steps.thumb(file, item));
      if (item.announce && steps.announce) await steps.announce(item, up).catch(() => undefined);
      await store.del(item.id);
      done += 1;
    } catch (e) {
      item.tries += 1;
      item.error = plainError(e);
      if (!(e instanceof PcWaiting) && !(e instanceof NeedsTap) && item.error !== 'No connection') item.refused = (item.refused ?? 0) + 1;
      await store.put(item);
      error = item.error;
      pc = e instanceof PcWaiting || e instanceof PcFailed;
      if (e instanceof PcWaiting) break;                         // nor would the PC answer for the next one
      if (e instanceof NeedsTap) { needsTap = true; break; }   // every later file would ask for the same tap
    }
  }
  const left = await store.all();
  const stuck = stuckOf(left);
  return { done, waiting: left.length, needsTap, ...(stuck.length ? { stuck } : {}), ...(error ? { error } : {}), ...(pc ? { pc } : {}) };
}

/** The writers a queued file can end in. Each is the same call the screen used to make inline. */
export interface Writers {
  card(uid: string, target: { cardId?: string; receiptId?: string }, up: Uploaded, thumb: string | undefined): Promise<void>;
  guestReceipt(uid: string, receiptId: string, up: Uploaded, thumb: string | undefined): Promise<void>;
  homework(uid: string, setId: string, up: Uploaded, thumb: string | undefined): Promise<void>;
  draft(uid: string, draftId: string, up: Uploaded): Promise<void>;
  courseAnswer(uid: string, answer: CourseAnswer, up: Uploaded, thumb: string | undefined): Promise<void>;
}

/** Routes a file to its writer by target. Pure, so each target is tested with injected writers. */
export function attachWith(w: Writers): Steps['attach'] {
  return async (item, up, thumb) => {
    const t = item.target;
    if (t.courseAnswer) await w.courseAnswer(item.uid, t.courseAnswer, up, thumb);
    else if (t.homeworkSet) await w.homework(item.uid, t.homeworkSet, up, thumb);
    else if (t.receiptId && t.guest) await w.guestReceipt(item.uid, t.receiptId, up, thumb);
    else if (t.cardId || t.receiptId) await w.card(item.uid, { ...(t.cardId ? { cardId: t.cardId } : {}), ...(t.receiptId ? { receiptId: t.receiptId } : {}) }, up, thumb);
    if (item.draftId) await w.draft(item.uid, item.draftId, up);
  };
}

/** A Fude photo keeps a large thumb (it is read by the transcriber), shrunk once if it would not fit in a document. */
export const FUDE_THUMB_LIMIT = 900_000;
export function thumbWith(make: (f: File, max?: number) => Promise<string | undefined>): Steps['thumb'] {
  return async (file, item) => {
    if (!item.target.homeworkSet && !item.target.courseAnswer) return make(file);
    const max = item.target.thumbMax ?? 1600;
    const t = await make(file, max);
    return t && t.length > FUDE_THUMB_LIMIT ? make(file, Math.min(1200, Math.round(max * 0.75))) : t;
  };
}

export function newItemId(): string { return `u${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`; }

export function toItems(uid: string, files: File[], extra: Pick<QueueItem, 'target'> & Partial<Pick<QueueItem, 'draftId' | 'announce'>>): QueueItem[] {
  const at = new Date().toISOString();
  return files.map((f, i) => ({
    id: newItemId(), uid, ...extra, file: f, name: f.name || 'attachment', type: f.type || 'application/octet-stream',
    size: f.size, at: `${at}#${String(i).padStart(3, '0')}`, tries: 0,
  }));
}

/** In memory, for tests. */
export function memoryStore(): QueueStore {
  const m = new Map<string, QueueItem>();
  return { all: async () => [...m.values()], put: async (i) => { m.set(i.id, i); }, del: async (id) => { m.delete(id); } };
}

/** IndexedDB, so the files survive a closed tab, a reload and a restart of the phone. */
export function idbStore(): QueueStore {
  const open = () => new Promise<IDBDatabase>((res, rej) => {
    const r = indexedDB.open('nexo-uploads', 1);
    r.onupgradeneeded = () => { r.result.createObjectStore('items', { keyPath: 'id' }); };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error ?? new Error('Could not open the upload queue'));
  });
  const run = <T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>) => open().then((db) => new Promise<T>((res, rej) => {
    const r = f(db.transaction('items', mode).objectStore('items'));
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error ?? new Error('Upload queue error'));
  }));
  return {
    all: () => run('readonly', (s) => s.getAll() as IDBRequest<QueueItem[]>),
    put: async (i) => { await run('readwrite', (s) => s.put(i)); },
    del: async (id) => { await run('readwrite', (s) => s.delete(id)); },
  };
}

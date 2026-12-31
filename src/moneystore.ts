import { arrayUnion, collection, deleteField, doc, getDocsFromServer, onSnapshot, query, runTransaction, setDoc, updateDoc, where, writeBatch } from 'firebase/firestore';
import { lineUndone } from './cards';
import { db } from './firebase';
import { fromShare, needsSeed, seedLines } from './money';
import type { Alloc, CardFile, Market, Receipt } from './types';

const allocRef = (uid: string, id: string) => doc(db, 'users', uid, 'allocations', id);
const marketRef = (uid: string) => doc(db, 'users', uid, 'meta', 'market');
const receiptRef = (uid: string, id: string) => doc(db, 'users', uid, 'receipts', id);
const newId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

/**
 * His request, 2026-11-22: "dismiss [a line] for this month, ideally ... either for a month or permanently." The line changes
 * here at once and an intent goes to the outbox, as every Money write does (cards.ts), so state.json keeps the dismissal
 * (sync_core.py `_alloc` 'dismiss'). 'forever' also stops the line repeating.
 */
export function dismissAlloc(uid: string, a: Alloc, scope: 'month' | 'forever'): Promise<void> {
  const batch = writeBatch(db);
  const repeat = scope === 'forever' && a.recurring !== false;
  batch.update(allocRef(uid, a.id), { dismissed: scope, ...(scope === 'forever' ? { recurring: false } : {}), ...(repeat ? { dismissedRepeat: true } : {}) });
  batch.set(doc(db, 'users', uid, 'outbox', newId()), { type: 'alloc', action: 'dismiss', allocId: a.id, scope, at: new Date().toISOString(), applied: false });
  return batch.commit();
}

export function restoreAlloc(uid: string, a: Alloc): Promise<void> {
  const batch = writeBatch(db);
  batch.update(allocRef(uid, a.id), { dismissed: deleteField(), dismissedRepeat: deleteField(), ...(a.dismissedRepeat ? { recurring: true } : {}) });
  batch.set(doc(db, 'users', uid, 'outbox', newId()), { type: 'alloc', action: 'restore', allocId: a.id, at: new Date().toISOString(), applied: false });
  return batch.commit();
}

/**
 * A household member's own set-aside list, in her own users/{uid}/allocations (the rules already give each person their own area).
 * No sync service reads her outbox, so these write the line directly and nothing else, and a new month is seeded here.
 */
export const guestMoney = {
  add: (uid: string, a: { label: string; amount: number; tag: string; month: string }) => {
    const id = newId();
    return setDoc(allocRef(uid, id), { id, label: a.label, amount: a.amount, done: false, recurring: true, month: a.month, ts: new Date().toISOString(), ...(a.tag ? { tag: a.tag } : {}) });
  },
  toggle: (uid: string, a: Alloc) => updateDoc(allocRef(uid, a.id), { done: !a.done }),
  edit: (uid: string, a: Alloc, change: { label?: string; amount?: number; tag?: string }) => updateDoc(allocRef(uid, a.id), { ...change, editedAt: new Date().toISOString() }),
  repeat: (uid: string, a: Alloc) => updateDoc(allocRef(uid, a.id), { recurring: a.recurring === false }),
  dismiss: (uid: string, a: Alloc, scope: 'month' | 'forever') => {
    const repeat = scope === 'forever' && a.recurring !== false;
    return updateDoc(allocRef(uid, a.id), { dismissed: scope, ...(scope === 'forever' ? { recurring: false } : {}), ...(repeat ? { dismissedRepeat: true } : {}) });
  },
  restore: (uid: string, a: Alloc) => updateDoc(allocRef(uid, a.id), { dismissed: deleteField(), dismissedRepeat: deleteField(), ...(a.dismissedRepeat ? { recurring: true } : {}) }),
  /**
   * The ids are the same on every device, so a device that last saw December must not write over January lines already ticked or
   * edited on another. The list is read again from the server (her whole list once, only on a device that has no line for the
   * month) and a line is created only where none exists. Without signal it fails and the next opening tries again.
   */
  seed: async (uid: string, month: string) => {
    const fresh = await getDocsFromServer(collection(db, 'users', uid, 'allocations'));
    const all = fresh.docs.map((d) => ({ ...(d.data() as Omit<Alloc, 'id'>), id: d.id }));
    if (!needsSeed(all, month)) return;
    const lines = seedLines(all, month, new Date().toISOString());
    if (!lines.length) return;
    await runTransaction(db, async (t) => {
      const there = await Promise.all(lines.map((l) => t.get(allocRef(uid, l.id))));
      lines.forEach((l, i) => { if (!there[i]?.exists()) t.set(allocRef(uid, l.id), l); });
    });
  },
};

/**
 * A household member's own market list and receipts (his request, 2026-11-25: every feature his Money has, on her data). Same
 * documents as his, under her uid, written directly for the same reason as guestMoney. The market document may not exist yet,
 * so lines are merged into it.
 */
export const guestMarket = {
  log: (uid: string, item: { id: string; name: string }) =>
    setDoc(marketRef(uid), { value: { log: arrayUnion({ id: `ml${newId()}`, itemId: item.id, name: item.name, ts: new Date().toISOString(), price: null }) } }, { merge: true }),
  addItem: (uid: string, name: string) => setDoc(marketRef(uid), { value: { items: arrayUnion({ id: `mi${newId()}`, name }) } }, { merge: true }),
  undo: (uid: string, market: Market, logId: string) => { const batch = writeBatch(db); lineUndone(batch, uid, market, logId); return batch.commit(); },
  addReceipt: (uid: string, r: { amount: number; cat: string; vendor: string }) => {
    const id = `r${newId()}`;
    return setDoc(receiptRef(uid, id), { id, ...r, ts: new Date().toISOString() });
  },
  deleteReceipt: (uid: string, id: string) => updateDoc(receiptRef(uid, id), { deleted: true, deletedAt: new Date().toISOString() }),
  /** Record a photo already uploaded to her Drive; the picture goes in the files subcollection. */
  attach: (uid: string, receiptId: string, file: Omit<CardFile, 'thumb'>, thumb?: string) => {
    const batch = writeBatch(db);
    batch.update(receiptRef(uid, receiptId), { files: arrayUnion({ ...file }) });
    if (thumb) batch.set(doc(receiptRef(uid, receiptId), 'files', file.id), { thumb });
    return batch.commit();
  },
};

/** His market and household receipts as the household sees them: the copy the sync service keeps in households/{hid}/settings. */
export function watchShare(hid: string, on: (s: { market: Market | null; receipts: Receipt[] }) => void): () => void {
  const q = query(collection(db, 'households', hid, 'settings'), where('kind', '==', 'nexo-money'));
  return onSnapshot(q, (snap) => on(fromShare(snap.docs.map((d) => d.data()))), () => on({ market: null, receipts: [] }));
}

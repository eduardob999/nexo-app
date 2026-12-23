import { collection, doc, getDoc, getDocFromCache, getDocsFromCache, query, where, type DocumentReference } from 'firebase/firestore';
import { db } from '../firebase';
import { normCard, shown } from '../cards';
import type { Card } from '../types';
import type { HistoryRow } from './items';

/** The server rebuilds the index at most this often (CONTRACT 11.2), so asking sooner costs reads and finds nothing. */
export const FRESH_MS = 30 * 60_000;
const MAX_PARTS = 20;

/** Rows out of one part. Anything malformed is skipped, never thrown: a bad row must not take the search down. */
export function parseRows(raw: unknown): HistoryRow[] {
  let v: unknown = raw;
  if (typeof raw === 'string') { try { v = JSON.parse(raw); } catch { return []; } }
  if (!Array.isArray(v)) return [];
  const s = (x: unknown) => (typeof x === 'string' ? x : typeof x === 'number' ? String(x) : '');
  return v.flatMap((r: unknown): HistoryRow[] => {
    if (!Array.isArray(r) || typeof r[0] !== 'string' || !r[0]) return [];
    return [{ id: r[0], title: s(r[1]), status: s(r[2]), type: s(r[3]), due: s(r[4]), day: s(r[5]).slice(0, 10), text: s(r[6]) }];
  });
}

export function parseHead(raw: unknown): { updatedAt: number; parts: number } | null {
  const h = raw as { v?: unknown; updatedAt?: unknown; parts?: unknown } | undefined;
  if (!h || h.v !== 1 || typeof h.parts !== 'number' || !(h.parts >= 1)) return null;
  return { updatedAt: typeof h.updatedAt === 'number' ? h.updatedAt : 0, parts: Math.min(MAX_PARTS, Math.floor(h.parts)) };
}

/** Whether to ask the server again. A clock that moved back counts as stale. */
export function stale(checkedAt: number, now: number): boolean {
  return !checkedAt || now - checkedAt > FRESH_MS || now < checkedAt;
}

const CHECKED = (uid: string) => `nexo-find-checked:${uid}`;
const readChecked = (uid: string) => { try { return Number(window.localStorage.getItem(CHECKED(uid))) || 0; } catch { return 0; } };
const saveChecked = (uid: string, t: number) => { try { window.localStorage.setItem(CHECKED(uid), String(t)); } catch { /* storage blocked */ } };

let held: { uid: string; updatedAt: number; rows: HistoryRow[] } | null = null;

const ref = (uid: string, id: string) => doc(db, 'users', uid, 'meta', id);
const cached = async (r: DocumentReference) => { try { const s = await getDocFromCache(r); return s.exists() ? s.data() : undefined; } catch { return undefined; } };

/** Finished cards already on the phone, free of reads: what the search falls back on until the server's index exists. */
async function localDone(uid: string): Promise<HistoryRow[]> {
  try {
    const snap = await getDocsFromCache(query(collection(db, 'users', uid, 'cards'), where('status', '==', 'done')));
    return snap.docs.map((d) => normCard({ ...(d.data() as Omit<Card, 'id'>), id: d.id })).filter(shown)
      .map((c) => ({ id: c.id, title: c.title ?? '', status: 'done', type: c.type ?? '', due: c.due ?? '', day: (c.doneAt ?? '').slice(0, 10), text: c.last?.text ?? '' }));
  } catch { return []; }
}

/**
 * The finished cards. Answers first from what is on the phone (no reads), then asks the server only when the last check is
 * over 30 minutes old: one read, plus one per part when the index changed. Nothing listens. `on` may be called twice.
 */
export async function loadHistory(uid: string, on: (rows: HistoryRow[]) => void, now = Date.now()): Promise<void> {
  let head = held?.uid === uid ? held.updatedAt : 0;
  if (held?.uid === uid) on(held.rows);
  else {
    const h = parseHead(await cached(ref(uid, 'searchIndex')));
    if (h) {
      const parts = await Promise.all(Array.from({ length: h.parts }, (_, k) => cached(ref(uid, `searchIndex-${k}`))));
      if (parts.every(Boolean)) {
        const rows = parts.flatMap((p) => parseRows(p?.['rows']));
        held = { uid, updatedAt: h.updatedAt, rows };
        head = h.updatedAt;
        on(rows);
      }
    }
    if (!head) on(await localDone(uid));
  }
  if (head && !stale(readChecked(uid), now)) return;
  try {
    const snap = await getDoc(ref(uid, 'searchIndex'));
    if (snap.metadata.fromCache) return;   // offline: try again the next time it opens
    const h = parseHead(snap.data());
    if (!h) return;
    if (h.updatedAt !== head) {
      const parts = await Promise.all(Array.from({ length: h.parts }, (_, k) => getDoc(ref(uid, `searchIndex-${k}`))));
      const rows = parts.flatMap((p) => parseRows(p.data()?.['rows']));
      held = { uid, updatedAt: h.updatedAt, rows };
      on(rows);
    }
    saveChecked(uid, now);
  } catch (e) { console.warn('[find]', e); }
}

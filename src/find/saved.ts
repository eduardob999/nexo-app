import { collection, doc, query, where, getDoc, getDocFromCache, getDocs, getDocsFromCache, type DocumentReference, type Query } from 'firebase/firestore';
import { db } from '../firebase';
import type { Memo, Relay, Resource } from '../types';
import { readIndex } from '../modules/fude/doclist';
import { stale } from './history';

/** What he keeps outside the cards, as much of it as the search needs. */
export interface Saved {
  memos: Memo[]; resources: Resource[];
  reports: { id: string; title: string; text: string; at: string }[];
  /** Things still to buy or pack. */
  lines: { id: string; listId: string; list: string; text: string }[];
  /** Closed threads with outside models. */
  threads: { id: string; topic: string }[];
}

type Row = Record<string, unknown> & { id: string };
const s = (x: unknown) => (typeof x === 'string' ? x : '');

/** The records as they are stored, into what the search holds. Anything deleted or malformed is left out. Pure. */
export function toSaved(memos: Row[], resources: Row[], documents: Row[], homework: Row[], lists: Row[], items: Row[], relays: Row[] = []): Saved {
  const live = (x: Row) => !x.deleted;
  const names = new Map(lists.map((l) => [l.id, s(l.title)]));
  return {
    memos: memos.filter(live).filter((m) => s(m.text)).map((m) => ({ id: m.id, text: s(m.text), ts: s(m.ts), tags: Array.isArray(m.tags) ? m.tags.filter((t): t is string => typeof t === 'string') : [] })),
    resources: resources.filter(live).filter((r) => s(r.title)).map((r) => ({ id: r.id, title: s(r.title), kind: s(r.kind), url: s(r.url), note: s(r.note), archived: r.archived === true })),
    reports: [
      ...documents.filter(live).map((d) => ({ id: d.id, title: s(d.title), text: s(d.text), at: s(d.updatedAt) })),
      ...homework.filter(live).map((h) => ({ id: h.id, title: s(h.title), at: s(h.updatedAt),
        text: Object.values((h.items && typeof h.items === 'object' ? h.items : {}) as Record<string, { prompt?: unknown } | null>).map((q) => s(q?.prompt)).filter(Boolean).join(' / ') })),
    ].filter((x) => x.title),
    lines: items.filter((i) => live(i) && !i.done && s(i.text) && names.has(s(i.listId))).map((i) => ({ id: i.id, listId: s(i.listId), list: names.get(s(i.listId)) as string, text: s(i.text) })),
    threads: relays.filter(live).map((r) => ({ id: r.id, topic: s(r.topic) || r.id })),
  };
}

/** What the open screens already hold, on top of what was read: a link saved a minute ago is newer than the last read. Pure. */
export interface Live { memos?: readonly Memo[]; resources?: readonly Resource[]; threads?: readonly Relay[] }
export function withLive(v: Saved, live: Live): Saved {
  const over = <T extends { id: string }>(old: T[], now: readonly T[] = []) => { const ids = new Set(now.map((x) => x.id)); return now.length ? [...now, ...old.filter((x) => !ids.has(x.id))] : old; };
  return { ...v, memos: over(v.memos, live.memos), resources: over(v.resources, live.resources), threads: over(v.threads, live.threads) };
}

/**
 * Reports for the search without reading them all from the server: the PC's list says which there are and how each begins, and the
 * whole text comes from this phone wherever its copy is as new. Pure. Null when there is no list, and the documents are read.
 */
export function reportsFrom(index: unknown, kept: readonly Row[]): Row[] | null {
  const list = readIndex(index);
  if (!list) return null;
  const here = new Map(kept.map((d) => [d.id, d]));
  const listedIds = new Set(list.rows.map((r) => r.id));
  const rows = list.rows.map((r): Row => { const own = here.get(r.id); return own && s(own.updatedAt) >= r.updatedAt ? own : { ...r }; });
  // One written here a moment ago is not in the list yet. An older one the list does not name was removed.
  return [...rows, ...kept.filter((d) => !listedIds.has(d.id) && s(d.updatedAt) > list.updatedAt)];
}

let held: { uid: string; at: number; saved: Saved } | null = null;

/** From this phone at once, then from the server when that is more than half an hour old. A part that cannot be read is left out. */
export async function loadSaved(uid: string, on: (v: Saved) => void): Promise<void> {
  if (held?.uid === uid) { on(held.saved); if (!stale(held.at, Date.now())) return; }
  const read = async (fromServer: boolean): Promise<Saved> => {
    const all = async (q: Query): Promise<Row[]> => (await (fromServer ? getDocs(q) : getDocsFromCache(q))).docs.map((d) => ({ ...d.data(), id: d.id }));
    const safe = (q: Query) => all(q).catch((): Row[] => []);
    const mine = (name: string) => safe(collection(db, 'users', uid, name));
    const home: DocumentReference = doc(db, 'users', uid, 'meta', 'household');
    const hid = await (fromServer ? getDoc(home) : getDocFromCache(home)).then((d) => s(d.data()?.id), () => '');
    const documents = async (): Promise<Row[]> => {
      if (!fromServer) return mine('documents');
      const [index, kept] = await Promise.all([getDoc(doc(db, 'users', uid, 'meta', 'fudeIndex')).then((d) => d.data(), () => undefined),
        getDocsFromCache(collection(db, 'users', uid, 'documents')).then((r) => r.docs.map((d): Row => ({ ...d.data(), id: d.id })), (): Row[] => [])]);
      return reportsFrom(index, kept) ?? mine('documents');
    };
    const house = (name: string) => (hid ? safe(collection(db, 'households', hid, name)) : Promise.resolve([]));
    return toSaved(...(await Promise.all([mine('memos'), mine('resources'), documents(), mine('homework'), house('lists'), house('listitems'),
      // Closed threads come from this phone only, where the Shelf left them: no read is made for them here.
      getDocsFromCache(query(collection(db, 'users', uid, 'relays'), where('status', 'in', ['filed', 'closed']))).then((r) => r.docs.map((d): Row => ({ ...d.data(), id: d.id })), (): Row[] => [])])));
  };
  if (held?.uid !== uid) on(await read(false));
  if (!navigator.onLine) return;
  const saved = await read(true);
  held = { uid, at: Date.now(), saved };
  on(saved);
}

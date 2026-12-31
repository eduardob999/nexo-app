/**
 * What he has opened on one device is seen on the others (audit ask 5, 31 Dec 2026). One document, users/{uid}/meta/seen
 * {seen: {cardId: iso}}: one read when the app opens and one for each change while it is open; a write a few seconds after
 * he opens a card. Each device keeps its own copy (seen.ts) and works without this one.
 */
import { deleteField, doc, onSnapshot, setDoc } from 'firebase/firestore';
import { db } from './firebase';
import { mergeSeen, SEEN_EVENT, seenTimes } from './seen';
import { queueSend } from './quicksend';

type Times = Record<string, string>;
const DAY = 86_400_000;
const at = (iso: string | undefined) => Date.parse(iso ?? '') || 0;

/** What this device knows better than the shared copy, from the last 30 days. Pure. */
export function toShare(local: Times, shared: Times, now: number): Times {
  return Object.fromEntries(Object.entries(local).filter(([id, t]) => at(t) > at(shared[id]) && at(t) > now - 30 * DAY));
}
/** What has been in the shared copy so long that it can go. Older than what is shared, so no device puts it back. Pure. */
export const tooOld = (shared: Times, now: number): string[] => Object.keys(shared).filter((id) => at(shared[id]) < now - 40 * DAY);

export function syncSeen(uid: string): () => void {
  const ref = doc(db, 'users', uid, 'meta', 'seen');
  let shared: Times | null = null;                 // null until the server has said what is there
  let queued: (() => boolean) | null = null;
  const write = () => {
    queued = null;
    if (!shared) return;
    const now = Date.now();
    const news = toShare(seenTimes(), shared, now);
    if (Object.keys(news).length === 0) return;
    const old = tooOld(shared, now);
    shared = { ...shared, ...news };
    void setDoc(ref, { seen: { ...news, ...Object.fromEntries(old.map((id) => [id, deleteField()])) } }, { merge: true }).catch((e) => console.warn('[seen]', e));
  };
  const later = () => { if (shared && !queued && Object.keys(toShare(seenTimes(), shared, Date.now())).length > 0) queued = queueSend(write); };
  const stop = onSnapshot(ref, { includeMetadataChanges: true }, (snap) => {
    const got = (snap.data() as { seen?: Times } | undefined)?.seen ?? {};
    mergeSeen(got);
    if (!snap.metadata.fromCache && !snap.metadata.hasPendingWrites) shared = got;
    later();
  }, (e) => console.warn('[seen]', e));
  const onSeen = (e: Event) => { if ((e as CustomEvent).detail !== 'remote') later(); };
  window.addEventListener(SEEN_EVENT, onSeen);
  return () => { stop(); queued?.(); window.removeEventListener(SEEN_EVENT, onSeen); };
}

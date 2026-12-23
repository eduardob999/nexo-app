import { collection, deleteField, doc, onSnapshot, query, setDoc, where, writeBatch } from 'firebase/firestore';
import { db } from '../../firebase';
import type { LogEvent } from './model';
import { logIdOf, TIMER_KIND, timerDocId, type RunPatch, type Snap, type TimerDoc } from './sharedtimer';

/**
 * The running timer in Firestore (sharedtimer.ts): one document per person, households/{hid}/settings/timer-{uid}, kind 'kaji-timer'.
 * Apart from store.ts because that file is part of what the app loads first.
 */
const sub = (hid: string, name: string) => collection(db, 'households', hid, name);
const clean = <T,>(x: T): T => JSON.parse(JSON.stringify(x)) as T;      // Firestore refuses undefined

/** Both people's timers: at most one document each. Mounted only while Kaji's Today is on screen. */
export function watchTimers(hid: string, on: (s: Snap) => void): () => void {
  return onSnapshot(query(sub(hid, 'settings'), where('kind', '==', TIMER_KIND)), { includeMetadataChanges: true },
    (s) => on({ docs: s.docs.map((d) => d.data() as TimerDoc), fromServer: !s.metadata.fromCache, settled: !s.metadata.hasPendingWrites }), () => {});
}
const timerWrite = (uid: string, patch: RunPatch) =>
  ({ id: timerDocId(uid), kind: TIMER_KIND, uid, v: 1, runs: Object.fromEntries(Object.entries(patch).map(([id, p]) => [id, p ? clean(p) : deleteField()])) });
/** Merged field by field, so a write that waited offline changes only its own run. */
export function patchTimer(hid: string, uid: string, patch: RunPatch): Promise<void> {
  return setDoc(doc(sub(hid, 'settings'), timerDocId(uid)), timerWrite(uid, patch), { merge: true });
}
/** The log entry (and any chore done in the same go) with the end of the timer, all or nothing: a second finish elsewhere is refused by the rules. */
export function finishRun(hid: string, uid: string, runId: string, events: Omit<LogEvent, 'id'>[], end: RunPatch): Promise<void> {
  const batch = writeBatch(db);
  events.forEach((e, i) => { const id = logIdOf(runId, i ? e.taskId : undefined); batch.set(doc(sub(hid, 'log'), id), clean({ ...e, id })); });
  batch.set(doc(sub(hid, 'settings'), timerDocId(uid)), timerWrite(uid, end), { merge: true });
  return batch.commit();
}

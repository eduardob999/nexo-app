import { collection, deleteField, doc, getDoc, getDocFromCache, getDocs, getDocsFromCache, increment, setDoc } from 'firebase/firestore';
import { db } from '../../firebase';
import { changes, courseSummary, EMPTY, toLessons, toProgress, type CourseLesson, type Progress } from './model';

const lessonsCol = (uid: string) => collection(db, 'users', uid, 'course');
const stateDoc = (uid: string) => doc(db, 'users', uid, 'courseProgress', 'state');
const FRESH = 12 * 3600_000;
const stampKey = (uid: string) => `nexo-course-read:${uid}`;
const readAt = (uid: string) => { try { return Number(localStorage.getItem(stampKey(uid))) || 0; } catch { return 0; } };

export interface Loaded { lessons: CourseLesson[]; progress: Progress; /** The server answered, so an empty list means there is no course. */ sure: boolean }

/** The copy on this device at once, then the server's: progress every time, the lessons twice a day. */
export async function load(uid: string, show: (x: Loaded) => void): Promise<void> {
  const [ls, st] = await Promise.all([
    getDocsFromCache(lessonsCol(uid)).then((s) => toLessons(s.docs.map((d) => d.data())), () => []),
    getDocFromCache(stateDoc(uid)).then((d) => toProgress(d.data()), () => EMPTY),
  ]);
  if (ls.length) show({ lessons: ls, progress: st, sure: false });
  const old = !ls.length || Date.now() - readAt(uid) > FRESH;
  const [fresh, state] = await Promise.all([
    old ? getDocs(lessonsCol(uid)).then((s) => {
      if (s.metadata.fromCache) return null;
      try { localStorage.setItem(stampKey(uid), String(Date.now())); } catch { /* storage blocked */ }
      return toLessons(s.docs.map((d) => d.data()));
    }) : null,
    getDoc(stateDoc(uid)).then((d) => toProgress(d.data())),
  ]);
  show({ lessons: fresh ?? ls, progress: state, sure: !!fresh });
}

/** Saves what changed since `from`, and the line the rest of Nexo shows. Offline both wait on the device and go out later. */
export function save(uid: string, lessons: readonly CourseLesson[], from: Progress, p: Progress): void {
  const c = changes(from, p);
  const days = Object.fromEntries(Object.entries(c.days).map(([k, d]) => [k, { n: increment(d.n), l: increment(d.l) }]));
  // A merge writes an empty map as it is, which would empty the saved one.
  const maps = Object.fromEntries(Object.entries({ done: c.done, at: c.at, recall: { ...c.recall, ...Object.fromEntries((c.gone ?? []).map((k) => [k, deleteField()])) }, days, diag: c.diag }).filter(([, m]) => Object.keys(m).length));
  void setDoc(stateDoc(uid), { v: 1, ...maps, ...(c.skip === undefined ? {} : { skip: c.skip }), last: c.last, updatedAt: Date.now() }, { merge: true }).catch((e: unknown) => console.warn('[course]', e));
  void setDoc(doc(db, 'users', uid, 'eco', 'course'), courseSummary(lessons, p, Date.now())).catch((e: unknown) => console.warn('[course]', e));
}

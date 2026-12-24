import { collection, doc, getDoc, getDocFromCache, getDocs, getDocsFromCache, setDoc } from 'firebase/firestore';
import { db } from '../../firebase';
import { courseSummary, EMPTY, merge, toLessons, toProgress, type CourseLesson, type Progress } from './model';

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
  show({ lessons: fresh ?? ls, progress: merge(st, state), sure: !!fresh });
}

/** Saves the progress and the line the rest of Nexo shows. Offline both wait on the device and go out later. */
export function save(uid: string, lessons: readonly CourseLesson[], p: Progress): void {
  void setDoc(stateDoc(uid), { ...p, updatedAt: Date.now() }, { merge: true }).catch((e: unknown) => console.warn('[course]', e));
  void setDoc(doc(db, 'users', uid, 'eco', 'course'), courseSummary(lessons, p, Date.now())).catch((e: unknown) => console.warn('[course]', e));
}

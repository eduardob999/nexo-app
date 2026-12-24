import { doc, getDoc } from 'firebase/firestore';
import { db } from '../../firebase';
import type { SleepRec } from '../../sleepmodel';
import { toShared } from './sharedsleep';
import { saveSharedNights } from './store';

/**
 * His last two nights, copied to the household as soon as they change, so her sleep tab has his times the same morning without him
 * opening Kaji. Writes only what changed on this phone; the household id is read once and kept.
 */
export async function mirrorRecent(uid: string, own: SleepRec[], now = Date.now()): Promise<void> {
  const since = new Date(now - 3 * 86_400_000).toISOString().slice(0, 10);
  const recent = own.filter((r) => r.night >= since && r.bed && r.wake);
  if (!recent.length) return;
  const sig = JSON.stringify(recent.map((r) => [r.night, r.bed, r.wake, r.rating]));
  if (localStorage.getItem(`nexo-sleepmirror-${uid}`) === sig) return;
  let hid = localStorage.getItem(`nexo-hid-${uid}`);
  if (!hid) {
    hid = ((await getDoc(doc(db, 'users', uid, 'meta', 'household'))).data()?.['id'] as string | undefined) ?? '';
    if (!hid) return;
    localStorage.setItem(`nexo-hid-${uid}`, hid);
  }
  await saveSharedNights(hid, recent.map((r) => toShared(uid, r, now)));
  localStorage.setItem(`nexo-sleepmirror-${uid}`, sig);
}

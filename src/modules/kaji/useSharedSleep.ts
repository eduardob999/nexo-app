import { useEffect, useState } from 'react';
import { watchSleep } from '../../cards';
import type { SleepRec } from '../../sleepmodel';
import { toMirror, type SharedNight } from './sharedsleep';
import { saveSharedNights, watchSharedSleep } from './store';

/**
 * The household's sleep nights, live, and this person's own nights copied in whenever they differ (sharedsleep.ts). Runs whenever Kaji
 * is open, so his nights reach the other person's view without a separate service. Writes only what changed.
 */
export function useSharedSleep(hid: string | null | undefined, uid: string, withNote = false): SharedNight[] {
  const [shared, setShared] = useState<SharedNight[] | null>(null);
  const [own, setOwn] = useState<SleepRec[] | null>(null);
  useEffect(() => (hid ? watchSharedSleep(hid, setShared) : undefined), [hid]);
  useEffect(() => watchSleep(uid, setOwn, () => setOwn([])), [uid]);
  useEffect(() => {
    if (!hid || !shared || !own || !own.length) return;
    const diff = toMirror(uid, own, shared, 90, new Date(), withNote);
    if (diff.length) void saveSharedNights(hid, diff).catch((e: unknown) => console.warn('[sleep share]', e));
  }, [hid, uid, shared, own, withNote]);
  return shared ?? [];
}

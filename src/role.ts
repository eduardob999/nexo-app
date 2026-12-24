import { useEffect, useState } from 'react';
import { watchHouseholdStrict, watchMyHouseholdStrict, type HouseholdDoc } from './modules/kaji/household';

/**
 * Which app a signed-in person gets. A person who belongs to a household as a plain member (Carla) gets the guest app: the household
 * and nothing else. Everyone else (the owner, and anyone with no household) gets the full app. Pure, so it can be tested.
 */
export type Role = 'guest' | 'owner' | 'unknown';

export function roleOf(uid: string, hid: string | null | undefined, house: HouseholdDoc | null | undefined, joining: boolean): Role {
  if (hid === undefined) return 'unknown';
  if (!hid) return joining ? 'guest' : 'owner';
  if (house === undefined) return 'unknown';
  if (!house) return 'owner';
  return house.members[uid] === 'member' ? 'guest' : 'owner';
}

const KEY = (uid: string) => `nexo-role:${uid}`;
/** The last role this device resolved for uid, without a read. 'unknown' when it never resolved one. */
export function cachedRole(uid: string): Role { return cached(uid); }
function cached(uid: string): Role {
  try { const v = window.localStorage.getItem(KEY(uid)); return v === 'guest' || v === 'owner' ? v : 'unknown'; } catch { return 'unknown'; }
}

/**
 * Resolves the role from Firestore, answers at once from the last answer saved on this device, and keeps that copy fresh.
 * `offline` is true while the household is not on the phone and the server cannot be asked: the first opening without a connection.
 */
export function useRole(uid: string | null | undefined): { role: Role; offline: boolean } {
  const [offline, setOffline] = useState(false);
  const joining = typeof window !== 'undefined' && window.location.hash.startsWith('#/kaji/join-');
  // Kept with the person they were read for: after a change of account, the last person's household says nothing about the next one.
  const [mine, setMine] = useState<{ uid: string; hid: string | null | undefined }>();
  const [home, setHome] = useState<{ uid: string; house: HouseholdDoc | null | undefined }>();
  const hid = mine?.uid === uid ? mine?.hid : undefined;
  const house = home?.uid === uid ? home?.house : undefined;
  const setHid = (h: string | null | undefined) => { if (uid) setMine({ uid, hid: h }); };
  const setHouse = (h: HouseholdDoc | null | undefined) => { if (uid) setHome({ uid, house: h }); };
  const saved = uid ? cached(uid) : 'unknown';
  const [retry, setRetry] = useState(0);
  // A failed read leaves the answer unknown and tries again in three seconds; it never turns into "no household".
  const again = () => { setHid(undefined); setHouse(undefined); window.setTimeout(() => setRetry((n) => n + 1), 3000); };
  useEffect(() => (uid ? watchMyHouseholdStrict(uid, (h) => { setHid(h); setOffline(h === undefined); }, again) : undefined), [uid, retry]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!hid) { setHouse(undefined); return undefined; }
    return watchHouseholdStrict(hid, (h) => { setHouse(h); setOffline(h === undefined); }, again);
  }, [hid, retry]); // eslint-disable-line react-hooks/exhaustive-deps
  const live = uid ? roleOf(uid, hid, hid ? house : null, joining) : 'unknown';
  useEffect(() => {
    if (uid && live !== 'unknown') { try { window.localStorage.setItem(KEY(uid), live); } catch { /* private mode */ } }
  }, [uid, live]);
  return { role: live !== 'unknown' ? live : saved, offline: live === 'unknown' && offline };
}

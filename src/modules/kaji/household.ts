import { doc, onSnapshot } from 'firebase/firestore';
import { db } from '../../firebase';
import { answered } from './answered';

// Apart from store.ts, which brings the whole planner: Nexo reads these two at every start to know who opened it.

export interface HouseholdDoc { name: string; members: Record<string, 'owner' | 'member'>; createdAt: number; names?: Record<string, string>; langs?: Record<string, 'en' | 'es' | 'ja'> }

/** Like watchMyHousehold and watchHousehold, but a failed read is reported as a failure and not as "no household", so a guest is never mistaken for the owner. */
/** Both answer `undefined` when the document is only absent from the phone's own copy: that is not an answer from the server. */
export function watchMyHouseholdStrict(uid: string, on: (hid: string | null | undefined) => void, onError: () => void): () => void {
  return onSnapshot(doc(db, 'users', uid, 'meta', 'household'), { includeMetadataChanges: true }, (s) => on(answered(s.exists() ? (s.data() as { id?: string }).id ?? null : null, s.exists(), s.metadata.fromCache)), onError);
}
export function watchHouseholdStrict(hid: string, on: (h: HouseholdDoc | null | undefined) => void, onError: () => void): () => void {
  return onSnapshot(doc(db, 'households', hid), { includeMetadataChanges: true }, (s) => on(answered(s.exists() ? (s.data() as HouseholdDoc) : null, s.exists(), s.metadata.fromCache)), onError);
}

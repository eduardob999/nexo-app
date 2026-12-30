import { Bytes, collection, doc, getDocs, onSnapshot, query, where, writeBatch } from 'firebase/firestore';
import { amend, newCardId } from '../cards';
import { db } from '../firebase';
import type { Hand, NewCard } from '../addmodel';
import { MAX_BYTES, retryFields, splitBytes, type VoiceNote, type VoiceTarget } from './core';
import { setVoiceOpen, VOICE_EVENT } from './flag';
import type { Take } from './recorder';

const col = (uid: string) => collection(db, 'users', uid, 'voice');

/** What was already set in the form when he spoke. */
export interface VoiceSet { day?: string | undefined; hand?: Hand; places?: string[] }

/**
 * Puts a recording in his Firestore, in one write, for the PC to turn into text. With no connection it waits on the
 * phone and goes by itself later, so this resolves once it is safely queued, not when the server has it.
 */
export async function sendVoice(uid: string, take: Take, target: VoiceTarget | null, set: VoiceSet = {}, onFail: (e: Error) => void = () => {}): Promise<string> {
  const bytes = new Uint8Array(await take.blob.arrayBuffer());
  if (bytes.length > MAX_BYTES) throw new Error('The recording is too large to send.');
  const parts = splitBytes(bytes);
  const now = new Date();
  const id = newCardId(now);
  const batch = writeBatch(db);
  batch.set(doc(col(uid), id), {
    ts: now.toISOString(), ...(take.at ? { spokenAt: new Date(take.at).toISOString() } : {}), status: 'new', open: true, seconds: Math.round(take.ms / 1000), mime: take.mime, parts: parts.length,
    kind: target?.kind ?? 'card', cardId: target?.cardId ?? id, entryId: String(now.getTime()),
    ...(set.day ? { day: set.day } : {}), ...(set.hand && Object.keys(set.hand).length ? { hand: JSON.parse(JSON.stringify(set.hand)) as Hand } : {}),
    ...(set.places?.length ? { places: set.places.slice(0, 40) } : {}),
  });
  parts.forEach((p, i) => batch.set(doc(col(uid), id, 'parts', String(i)), { data: Bytes.fromUint8Array(p) }));
  // Not waited for: offline the server never answers.
  batch.commit().catch(onFail);
  setVoiceOpen(true);
  return id;
}

/** His notes still on show, live. One read for each note each time it changes. */
export function watchVoice(uid: string, on: (n: VoiceNote[]) => void, onError: (e: Error) => void): () => void {
  return onSnapshot(query(col(uid), where('open', '==', true)), { includeMetadataChanges: true }, (snap) => {
    on(snap.docs.map((d) => ({ ...(d.data() as Omit<VoiceNote, 'id'>), id: d.id, local: d.metadata.hasPendingWrites })));
  }, onError);
}

export function retryVoice(uid: string, n: VoiceNote): Promise<void> {
  const b = writeBatch(db);
  b.update(doc(col(uid), n.id), retryFields(n));
  return b.commit();
}

/** Off his screen. The PC clears the record away later. */
export function closeVoice(uid: string, id: string): Promise<void> {
  const b = writeBatch(db);
  b.update(doc(col(uid), id), { open: false });
  return b.commit();
}

/** A note he does not want: the sound goes too. */
export async function deleteVoice(uid: string, n: VoiceNote): Promise<void> {
  const b = writeBatch(db);
  for (let i = 0; i < n.parts; i += 1) b.delete(doc(col(uid), n.id, 'parts', String(i)));
  b.delete(doc(col(uid), n.id));
  await b.commit();
}

/** The sound of a note that failed, to listen to it. */
export async function voiceSound(uid: string, n: VoiceNote): Promise<Blob> {
  const s = await getDocs(collection(col(uid), n.id, 'parts'));
  const parts = s.docs.sort((a, b) => Number(a.id) - Number(b.id)).map((d) => (d.data()['data'] as Bytes).toUint8Array());
  if (parts.length === 0) throw new Error('The sound is no longer there.');
  return new Blob(parts as BlobPart[], { type: n.mime });
}

/** He corrected what was heard. */
export function fixVoice(uid: string, n: VoiceNote, text: string, card?: NewCard): Promise<void> {
  const b = writeBatch(db);
  b.update(doc(col(uid), n.id), { open: false, text });
  amend(b, uid, { cardId: n.cardId, entryId: n.entryId, text, ...(card ? { card } : {}) });
  return b.commit();
}

/* A recording stopped because the app left the screen is kept on the phone until he says what to do with it. Each has its own place. */
const KEPT = 'nexo-voice-kept';
const keptPath = (t: Take): string => (t.at ? `/voice-kept/${t.at}` : '/voice-kept');
export async function keepTake(t: Take): Promise<void> {
  try {
    const c = await caches.open(KEPT);
    await c.put(keptPath(t), new Response(t.blob, { headers: { 'Content-Type': t.mime, 'X-Ms': String(Math.round(t.ms)) } }));
    setVoiceOpen(true);
  } catch { /* no storage: it is still on the screen */ }
}
/** All of them, the first one spoken first. One kept by an older version has no time. */
export async function keptTakes(): Promise<Take[]> {
  try {
    const c = await caches.open(KEPT);
    const all = await Promise.all((await c.keys()).map(async (k): Promise<Take | null> => {
      const r = await c.match(k);
      const at = Number(new URL(k.url).pathname.split('/')[2]) || 0;
      return r ? { blob: await r.blob(), ms: Number(r.headers.get('X-Ms')) || 0, mime: r.headers.get('Content-Type') ?? 'audio/webm', ...(at ? { at } : {}) } : null;
    }));
    return all.filter((t): t is Take => t !== null).sort((a, b) => (a.at ?? 0) - (b.at ?? 0));
  } catch { return []; }
}
/** Lets go of this one only. */
export async function dropKept(t: Take): Promise<void> {
  try { await (await caches.open(KEPT)).delete(keptPath(t)); } catch { /* nothing kept */ }
  window.dispatchEvent(new Event(VOICE_EVENT));
}

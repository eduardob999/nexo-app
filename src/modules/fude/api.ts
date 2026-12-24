/**
 * What the host calls to start Fude work from somewhere else in Nexo. Each returns the id it opened and moves the URL
 * there. They only create; nothing is written to the card or the draft until he chooses to send text back.
 */
import { getDocs, query, where, collection } from 'firebase/firestore';
import { db } from '../../firebase';
import { newDoc, type FudeDoc } from './documents';
import { buildContext, kindForCard } from './link';
import { newSet } from './model';
import { createDocument, createSet, savePhoto } from './store';
import { flash } from '../../toast';
import type { CardFile } from '../../types';

/** A card as Fude sees it. The host fills `entries` and `files` (with `thumb`) so the document starts with everything Nexo knows. */
export interface CardLike {
  id: string;
  title?: string | undefined;
  due?: string | null | undefined;
  place?: string | undefined;
  type?: string | undefined;
  last?: { text: string } | undefined;
  entries?: { by: string; text: string; ts?: string }[] | undefined;
  files?: CardFile[] | undefined;
}
export interface DraftLike { id: string; text?: string | undefined; subject?: string | undefined }

const go = (id: string) => { window.location.hash = `#/homework/${id}`; return id; };

/** "Work on it": reuse what was already started from this card, else create the right kind. */
export async function openForCard(uid: string, card: CardLike, startNew = false): Promise<string> {
  let unsure = false;
  for (const name of ['homework', 'documents']) {
    const hit = await getDocs(query(collection(db, 'users', uid, name), where('cardId', '==', card.id)));
    if (!hit.empty) return go(hit.docs[0]?.id ?? '');
    unsure ||= hit.metadata.fromCache;
  }
  // With no connection only this device's copy was searched, and Nexo starts most reports itself. He decides, so no second one appears.
  if (unsure && !startNew) {
    flash('No connection. This may be started already.', 'warn', { label: 'Start new', run: () => { void openForCard(uid, card, true); } });
    return '';
  }
  const now = new Date();
  const k = kindForCard(card.title ?? '', card.last?.text ?? card.entries?.[card.entries.length - 1]?.text ?? '');
  const context = buildContext(card);
  if (k.kind === 'set') {
    const s = { ...newSet(card.title ?? 'Homework', now, card.due ?? undefined), cardId: card.id, ...(context ? { context } : {}) };
    // The server's answer is not waited for: with no connection it never comes, and the set is already on the phone.
    void createSet(uid, s);
    // Photos already on the card become the set's book pages, so "Read the questions" works at once.
    for (const f of card.files ?? []) {
      if (!(f.type ?? '').startsWith('image/') && !f.thumb) continue;
      const { thumb, ...rec } = f;
      void savePhoto(uid, s.id, rec, thumb, new Date());
    }
    return go(s.id);
  }
  // An assignment opens in the composer (Compose.tsx): draft, dictate and clean, check, submit.
  const assignment = (card.type ?? '').toUpperCase() === 'ASSIGNMENT';
  const d: FudeDoc = { ...newDoc(card.title ?? 'Untitled', k.profile, now, card.due ?? undefined), cardId: card.id, ...(context ? { context } : {}),
    ...(assignment ? { compose: { v: 3, stage: 'prepare' }, flow: { v: 2, step: 1 }, ...(context ? { requirements: context } : {}) } : {}) };
  void createDocument(uid, d);
  return go(d.id);
}

/** "Edit in Fude": an email document holding the draft's text, remembering which draft it came from. */
export async function openForDraft(uid: string, draft: DraftLike): Promise<string> {
  const hit = await getDocs(query(collection(db, 'users', uid, 'documents'), where('draftId', '==', draft.id)));
  if (!hit.empty) return go(hit.docs[0]?.id ?? '');
  const d: FudeDoc = { ...newDoc(draft.subject || 'Email draft', 'email', new Date()), text: draft.text ?? '', draftId: draft.id };
  void createDocument(uid, d);
  return go(d.id);
}

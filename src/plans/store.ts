import { collection, deleteDoc, deleteField, doc, FieldPath, onSnapshot, setDoc, updateDoc } from 'firebase/firestore';
import { useEffect, useState } from 'react';
import { db } from '../firebase';
import type { PlanDoc, PlanStep } from './model';

/** `users/{uid}/plans/{id}`: name, day, ts, steps {cardId: {title, due}}, not {cardId: true}. Maps, so two devices adding at once both keep theirs. */
const ref = (uid: string, id: string) => doc(db, 'users', uid, 'plans', id);
type Saved = { name?: string; day?: string | null; ts?: number; steps?: Record<string, { title?: string; due?: string | null; n?: number }>; not?: Record<string, true> };

const read = (id: string, d: Saved): PlanDoc & { ts: number } => ({
  id, name: d.name ?? '', ts: d.ts ?? 0, ...(d.day ? { day: d.day } : {}), not: Object.keys(d.not ?? {}),
  steps: Object.entries(d.steps ?? {}).map(([k, s]) => ({ id: k, title: s.title ?? k, ...(s.due ? { due: s.due } : {}) })),
});
const saved = (steps: readonly PlanStep[]) => Object.fromEntries(steps.map((s) => [s.id, { title: s.title, due: s.due ?? null }]));

/** His plans, live. Undefined until the first answer. */
export function usePlans(uid: string): PlanDoc[] | undefined {
  const [list, setList] = useState<PlanDoc[]>();
  useEffect(() => onSnapshot(collection(db, 'users', uid, 'plans'),
    (s) => setList(s.docs.map((d) => read(d.id, d.data() as Saved)).sort((a, b) => (a.day ?? '9').localeCompare(b.day ?? '9') || a.ts - b.ts)),
    (e) => { console.warn('[plans]', e); setList([]); }), [uid]);
  return list;
}

const quiet = (p: Promise<void>) => { p.catch((e: unknown) => console.error('[plans] Could not save.', e)); };

export function makePlan(uid: string, name: string, day: string, steps: readonly PlanStep[]): string {
  const id = `p${Date.now().toString(36)}`;
  quiet(setDoc(ref(uid, id), { name, day: day || null, ts: Date.now(), steps: saved(steps), not: {} }));
  return id;
}
export function addSteps(uid: string, id: string, steps: readonly PlanStep[]): void {
  if (steps.length) quiet(setDoc(ref(uid, id), { steps: saved(steps) }, { merge: true }));   // an empty map would wipe the saved one
}
export const dropStep = (uid: string, id: string, card: string) => quiet(updateDoc(ref(uid, id), new FieldPath('steps', card), deleteField(), new FieldPath('not', card), true));
export const notThis = (uid: string, id: string, card: string) => quiet(updateDoc(ref(uid, id), new FieldPath('not', card), true));
export const renamePlan = (uid: string, id: string, name: string, day: string) => quiet(updateDoc(ref(uid, id), { name, day: day || null }));
export const deletePlan = (uid: string, id: string) => quiet(deleteDoc(ref(uid, id)));

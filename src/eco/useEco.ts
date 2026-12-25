import { useEffect, useState, useSyncExternalStore } from 'react';
import { collection, doc, onSnapshot, setDoc } from 'firebase/firestore';
import { db } from '../firebase';
import { dueAt, ECO_APPS, ECO_STALE_MS, isEcoStudyPlan, isEcoSummary, type EcoSummary, type EcoSummaryExtras } from './contract';
import { isKanjiGoal, type KanjiGoal, type NexoStudyPlan } from './plan';

/**
 * The ecosystem summaries (CONTRACT 3.4): one onSnapshot on users/{uid}/eco, a few small docs, for the owner.
 * The same listener carries the study plan doc (`eco/plan`, CONTRACT 10.5), which Nexo itself writes.
 * The listener is shared by every screen that asks for it and kept for the session, so switching tabs costs no read.
 * Counts are re-derived from memory on a 60 s clock; nothing polls.
 */

export type EcoDocs = Partial<Record<EcoSummary['app'], EcoSummary>>;
/** Starts a listener for uid and returns its stop function. Replaced by tests and the preview harness. */
/** `plan` is the stored plan, null when there is none, or undefined when it is not known (a source without plans, an error).
 *  `fromCache`: only this device's copy, which may still hold yesterday's goal and plan. */
export type EcoSource = (uid: string, onDocs: (docs: EcoDocs, plan?: NexoStudyPlan | null, goal?: KanjiGoal | null, fromCache?: boolean) => void) => () => void;
/** Writes the plan doc. Replaced by tests and the preview harness, which never touch Firestore. */
export type PlanWriter = (uid: string, plan: NexoStudyPlan) => Promise<void>;

/** A time the calendar functions accept. They throw on anything else, and one throw takes Today down. */
const isTime = (x: unknown) => typeof x === 'number' && Math.abs(x) < 8e15;

/** Keeps only valid docs, keyed by their own app field. */
export function pickDocs(raw: { id: string; data: unknown }[]): EcoDocs {
  const out: EcoDocs = {};
  for (const r of raw) if (isEcoSummary(r.data) && r.data.app === r.id && isTime(r.data.updatedAt) && (r.data.lastAnswerAt == null || isTime(r.data.lastAnswerAt))) out[r.data.app] = r.data;
  return out;
}

/** Kanjiba's adaptive goal doc (`eco/goal`), if it is valid. */
export function pickGoal(raw: { id: string; data: unknown }[]): KanjiGoal | null {
  const r = raw.find((x) => x.id === 'goal');
  return r && isKanjiGoal(r.data) ? r.data : null;
}

/** The plan doc among the raw docs, if it is valid. */
export function pickPlan(raw: { id: string; data: unknown }[]): NexoStudyPlan | null {
  const r = raw.find((x) => x.id === 'plan');
  return r && isEcoStudyPlan(r.data) ? r.data as NexoStudyPlan : null;
}

const firestoreSource: EcoSource = (uid, onDocs) => onSnapshot(collection(db, 'users', uid, 'eco'), { includeMetadataChanges: true },
  (snap) => {
    const raw = snap.docs.map((d) => ({ id: d.id, data: d.data() }));
    onDocs(pickDocs(raw), pickPlan(raw), pickGoal(raw), snap.metadata.fromCache);
  },
  // An error leaves the plan unknown (undefined), so nothing is written over a plan that could not be read.
  () => onDocs({}, undefined));

const firestoreWriter: PlanWriter = (uid, plan) => setDoc(doc(db, 'users', uid, 'eco', 'plan'), plan);

/** `loaded`: the server has answered, so the stored plan and today's goal are known and a write may replace the plan. Before that
 *  a phone opened in the morning planned from yesterday's goal: 90 reviews on a day whose goal was 10 (25 Dec 2026). */
export interface EcoSnap { docs: EcoDocs; plan: NexoStudyPlan | null; loaded: boolean; goal?: KanjiGoal | null }

let source: EcoSource = firestoreSource;
let writer: PlanWriter = firestoreWriter;
/** Set only by the preview harness: the uid used when no one is signed in. Always null in the app. */
let previewUid: string | null = null;
let cur: { uid: string; stop: () => void; snap: EcoSnap } | null = null;
const subs = new Set<() => void>();
const EMPTY: EcoDocs = {};
const NONE: EcoSnap = { docs: EMPTY, plan: null, loaded: false };

/**
 * For tests and the preview harness only: where docs come from and where the plan goes. Resets the shared listener.
 * With a replacement source and no writer, a written plan is only fed back to the screen, as if the listener saw it.
 */
export function setEcoSource(s: EcoSource | null, uidWhenSignedOut: string | null = null, w: PlanWriter | null = null): void {
  cur?.stop();
  cur = null;
  source = s ?? firestoreSource;
  writer = w ?? (s ? memoryWriter : firestoreWriter);
  previewUid = s ? uidWhenSignedOut : null;
}

const memoryWriter: PlanWriter = async (uid, plan) => {
  if (cur?.uid !== uid) return;
  cur.snap = { ...cur.snap, plan };
  subs.forEach((f) => f());
};

/** Writes the plan doc for uid. The listener then brings it back like any other change. */
export function writePlan(uid: string, plan: NexoStudyPlan): Promise<void> {
  return writer(uid, plan);
}

/** Starts the one shared listener for uid (idempotent). Exported for the test that asserts a single listener. */
export function ensureEco(uid: string): void {
  if (cur?.uid === uid) return;
  cur?.stop();
  const c: { uid: string; stop: () => void; snap: EcoSnap } = { uid, stop: () => {}, snap: NONE };
  cur = c;
  c.stop = source(uid, (docs, plan, goal, fromCache = false) => {
    if (cur !== c) return;
    c.snap = { docs, plan: plan ?? null, loaded: plan !== undefined && !fromCache, goal: goal ?? null };
    subs.forEach((f) => f());
  });
}

/** The docs the shared listener holds for uid right now. */
export function ecoDocsFor(uid: string): EcoDocs {
  return cur?.uid === uid ? cur.snap.docs : EMPTY;
}

/** The owner's summaries and the stored plan. Pass no uid (signed out, guest) and nothing is read. */
export function useEco(signedIn: string | undefined | null): { docs: EcoDocs; plan: NexoStudyPlan | null; loaded: boolean; now: number; uid: string | null; goal: KanjiGoal | null } {
  const uid = signedIn || previewUid;
  useEffect(() => { if (uid) ensureEco(uid); }, [uid]);
  const snap = useSyncExternalStore(
    (f) => { subs.add(f); return () => { subs.delete(f); }; },
    () => (uid && cur?.uid === uid ? cur.snap : NONE),
    () => NONE,
  );
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(t);
  }, []);
  return { docs: snap.docs, plan: snap.plan, loaded: snap.loaded, now, uid: uid || null, goal: snap.goal ?? null };
}

/** Everything the tile shows, from the doc and the clock alone. */
export interface EcoView {
  app: EcoSummary['app'];
  name: string;
  due: number;
  /** Only when the doc was written today (Tokyo), since the app paces new items per day. */
  newToday: number | null;
  doneToday: number;
  sessionToday: boolean;
  /** Consecutive days, only while it is still alive (last answer today or yesterday). */
  streak: number;
  stale: boolean;
  /** "Tue 2 Dec 14:20", shown when stale. */
  asOf: string;
  headline: string;
  href: string;
  label: string;
}

const tokyoDay = (ms: number) => new Date(ms).toLocaleDateString('en-CA', { timeZone: 'Asia/Tokyo' });

export function asOfLabel(ms: number): string {
  const d = new Date(ms);
  const day = d.toLocaleDateString('en-GB', { timeZone: 'Asia/Tokyo', weekday: 'short', day: 'numeric', month: 'short' });
  const t = d.toLocaleTimeString('en-GB', { timeZone: 'Asia/Tokyo', hour: '2-digit', minute: '2-digit', hour12: false });
  return `${day.replace(',', '')} ${t}`;
}

/** The deep link, with ?from=nexo so the app shows its "Back to Nexo" chip (CONTRACT 3.3). */
export function withFromNexo(href: string): string {
  try {
    const u = new URL(href);
    u.searchParams.set('from', 'nexo');
    return u.toString();
  } catch { return href; }
}

export function ecoView(s: EcoSummary, now: number): EcoView {
  const today = tokyoDay(now);
  const writtenToday = tokyoDay(s.updatedAt) === today;
  const lastDay = s.lastAnswerAt != null ? tokyoDay(s.lastAnswerAt) : '';
  const sessionToday = lastDay === today;
  const alive = sessionToday || lastDay === tokyoDay(now - 86_400_000);
  return {
    app: s.app,
    name: ECO_APPS[s.app].name,
    due: Math.max(0, dueAt(s, now)),
    newToday: writtenToday ? s.newToday : null,
    doneToday: sessionToday && writtenToday ? s.doneToday : 0,
    sessionToday,
    streak: alive ? s.streakDays : 0,
    stale: now - s.updatedAt > ECO_STALE_MS,
    asOf: asOfLabel(s.updatedAt),
    headline: s.headline.slice(0, 80),
    href: withFromNexo(s.primary.href),
    label: s.app === 'guitar' ? 'Play' : 'Study',
  };
}

/** The line under the app name: what the big number does not already say. Facts derived now, never the stored headline. */
export function ecoLine(v: EcoView): string {
  if (v.stale) return `as of ${v.asOf}`;
  const parts = [v.newToday ? `${v.newToday} new` : '', v.doneToday ? `${v.doneToday} done today` : '',
    v.streak > 1 ? `${v.streak}-day streak` : ''].filter(Boolean);
  return parts.join(' · ') || (v.due ? 'Ready for a round' : 'Nothing due');
}

/** The course in a line. Its lesson does not change with the days, so an old summary is still right and is not greyed. */
export function courseLine(s: EcoSummary, now: number): string {
  const due = ecoView(s, now).due;
  return [s.headline.slice(0, 80), due ? `${due} to recall` : ''].filter(Boolean).join(' · ');
}

/** The course on the study block: today's part of it is one lesson, or the questions due when no lesson is left. */
export function courseToday(s: (EcoSummary & EcoSummaryExtras) | undefined, now: number): { line: string; due: number; met: boolean } | null {
  if (!s) return null;
  const v = ecoView(s, now);
  const met = v.newToday != null && (s.todayDone ?? 0) > 0;
  const left = s.headline.startsWith('Lesson ');
  return met || left || v.due ? { line: courseLine(s, now), due: v.due, met } : null;
}

/** Today shows the tile only when there is something to study or a session happened today. */
export const showOnToday = (v: EcoView) => v.due > 0 || v.sessionToday;

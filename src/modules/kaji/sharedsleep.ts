/**
 * Sleep for both of them, side by side. His words, 2026-12-20 (nmxvw24rq6di): "You can create a sleep tab on nexo with all the sleep
 * days for both of us, that might help us improve our sleeping times".
 *
 * Each person's own sleep lives under users/{uid}/sleep, which only that person can read. So the household keeps a copy: one document
 * per person and night in households/{hid}/settings with kind 'kaji-sleep', the place House already uses, so the existing rules cover
 * it. His app copies his nights there; the second person's app writes theirs there directly, since they have no other sleep record. Pure functions here.
 */
import { durationHours, type SleepRec } from '../../sleepmodel';

export const SLEEP_KIND = 'kaji-sleep';

export interface SharedNight { id: string; kind: typeof SLEEP_KIND; uid: string; night: string; bed: string; wake: string | null; rating: number | null; note?: string; at: number }

export const sharedId = (uid: string, night: string) => `sleep-${uid}-${night}`;

/** `note` goes across only when asked: her comments are for both of them, his sleep notes stay his. */
export function toShared(uid: string, r: SleepRec, at = Date.now(), withNote = false): SharedNight {
  return { ...(withNote ? { note: r.note ?? '' } : {}), id: sharedId(uid, r.night), kind: SLEEP_KIND, uid, night: r.night, bed: r.bed, wake: r.wake ?? null, rating: r.rating ?? null, at };
}

/** His nights that the household copy lacks or has differently. Only what changed is written. */
export function toMirror(uid: string, own: SleepRec[], shared: SharedNight[], days = 90, today = new Date(), withNote = false): SharedNight[] {
  const since = new Date(today.getTime() - days * 86_400_000).toISOString().slice(0, 10);
  const have = new Map(shared.filter((s) => s.uid === uid).map((s) => [s.night, s]));
  return own.filter((r) => r.night >= since && r.bed).flatMap((r) => {
    const h = have.get(r.night);
    const same = h && h.bed === r.bed && (h.wake ?? null) === (r.wake ?? null) && (h.rating ?? null) === (r.rating ?? null) && (!withNote || (h.note ?? '') === (r.note ?? ''));
    return same ? [] : [toShared(uid, r, Date.now(), withNote)];
  });
}

const asRec = (s: SharedNight): SleepRec => ({ night: s.night, bed: s.bed, wake: s.wake, rating: s.rating });

export interface Cell { bed: string; wake: string | null; hours: number | null; rating: number | null; note: string }
export interface Row { night: string; cells: Record<string, Cell | undefined> }

const hhmm = (iso: string) => { const d = new Date(iso); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };

/** Every recorded night, newest first, one cell per person. */
export function rows(shared: SharedNight[], uids: string[]): Row[] {
  const nights = [...new Set(shared.map((s) => s.night))].sort().reverse();
  return nights.map((night) => ({
    night,
    cells: Object.fromEntries(uids.map((u) => {
      const s = shared.find((x) => x.uid === u && x.night === night);
      return [u, s ? { bed: hhmm(s.bed), wake: s.wake ? hhmm(s.wake) : null, hours: durationHours(asRec(s)), rating: s.rating, note: s.note ?? '' } : undefined];
    })),
  }));
}

export interface Trend { nights: number; hours: number | null; bed: string | null; wake: string | null; hoursBefore: number | null; bedBefore: string | null }

function meanClock(isos: string[], fromNoon: boolean): number | null {
  if (!isos.length) return null;
  const ms = isos.map((i) => { const d = new Date(i); const m = d.getHours() * 60 + d.getMinutes(); return fromNoon ? (m - 720 + 1440) % 1440 : m; });
  return ms.reduce((a, b) => a + b, 0) / ms.length;
}
const clockOf = (m: number | null, fromNoon: boolean) => {
  if (m === null) return null;
  const t = Math.round(fromNoon ? m + 720 : m) % 1440;
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
};

/** The last 14 nights against the 14 before: hours slept, and when they lay down and got up. */
export function trend(shared: SharedNight[], uid: string, lastNight: string): Trend {
  const back = (n: number) => { const d = new Date(`${lastNight}T12:00:00`); d.setDate(d.getDate() - n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const mine = shared.filter((s) => s.uid === uid);
  const recent = mine.filter((s) => s.night > back(14) && s.night <= lastNight);
  const before = mine.filter((s) => s.night > back(28) && s.night <= back(14));
  const hrs = (xs: SharedNight[]) => { const h = xs.map((s) => durationHours(asRec(s))).filter((x): x is number => x !== null); return h.length ? h.reduce((a, b) => a + b, 0) / h.length : null; };
  return {
    nights: recent.length,
    hours: hrs(recent),
    bed: clockOf(meanClock(recent.map((s) => s.bed), true), true),
    wake: clockOf(meanClock(recent.filter((s) => s.wake && durationHours(asRec(s)) !== null).map((s) => s.wake as string), false), false),
    hoursBefore: hrs(before),
    bedBefore: clockOf(meanClock(before.map((s) => s.bed), true), true),
  };
}

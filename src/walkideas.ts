import { addDays, daysBetween, dayText, itemOf, nowIn } from './agenda';
import { findNearby, haversine, type FetchLike, type Pos, type Sight } from './nearby';
import { UJI } from './sky/sky';
import type { TodayInfo } from './strip';
import { isTrip } from './trips';
import { KYOTO, SHOWN } from './tripwalk';
import type { Card } from './types';

/**
 * A few places for a walk on a day with no trip. The map is asked around a fixed public point, the middle of Uji (the one
 * the weather already uses) or Kyoto station, and only after he opens the list. Around himself only when he asks for
 * that, with his position moved to the middle of a block of about 500 m before it is sent, and kept nowhere.
 */
export type Centre = 'uji' | 'kyoto';
export const CENTRES: Record<Centre, { label: string; at: Pos }> = {
  uji: { label: 'Uji', at: { lat: UJI.lat, lon: UJI.lon } },
  kyoto: { label: 'Kyoto Station', at: KYOTO },
};

/** Rain that is not worth walking in: a warning or a forecast that says heavy, or three hours at 70% or more still ahead that day. */
export function heavyRain(info: TodayInfo | null | undefined, day: string, fromHour = 0, today = day): boolean {
  if (day === today && (info?.alerts ?? []).some((a) => /heavy rain|storm|typhoon|大雨|暴風|台風/i.test(`${a?.kind ?? ''} ${a?.text ?? ''}`))) return true;
  const w = info?.weather?.days?.find((d) => d?.date === day);
  if (!w) return false;
  if (/heavy rain|violent|thunder|storm|大雨/i.test(w.text ?? '')) return true;
  const pop = w.h?.pop;
  return pop ? pop.slice(fromHour).filter((p) => p >= 70).length >= 3 : (w.rain ?? 0) >= 80;
}

/** After this there is not enough daylight left for a walk to be worth suggesting. */
const LAST_START = 16 * 60;
const FREE_MIN = 90;
const LOOK_AHEAD = 14;

/** The day to suggest a walk for: today when no trip is planned and there is time, else the next weekend day, holiday or break without a trip. */
export function walkDay(cards: Card[], info: TodayInfo | null | undefined, now: Date): { day: string; label: string } | null {
  const { day: today, min } = nowIn(now);
  const items = cards.filter((c) => c.status !== 'done' && !c.deleted).flatMap((c) => itemOf(c) ?? []);
  const trips = new Set(items.filter((i) => isTrip(i.card)).map((i) => i.day));
  const next = items.filter((i) => i.day === today && i.start !== null && i.start > min).map((i) => i.start as number).sort((a, b) => a - b)[0];
  if (!trips.has(today) && min < LAST_START && (next === undefined || next - min >= FREE_MIN) && !heavyRain(info, today, Math.floor(min / 60))) return { day: today, label: 'today' };
  const free = [info?.freeDay, info?.nextFree];
  for (let n = 1; n <= LOOK_AHEAD; n++) {
    const day = addDays(today, n);
    const off = [0, 6].includes(new Date(`${day}T00:00:00Z`).getUTCDay()) || (info?.holidays ?? []).some((h) => h?.date === day)
      || free.some((f) => !!f?.start && f.start <= day && day <= (f.end ?? f.start));
    if (off && !trips.has(day) && !heavyRain(info, day, 8, today)) return { day, label: dayText(day, { weekday: 'short', day: 'numeric', month: 'short' }).replace(',', '') };
  }
  return null;
}

/** Up to three, starting further along each day, so a free week does not show the same three every time. */
export function forDay(walk: Sight[], day: string): Sight[] {
  if (walk.length <= SHOWN) return walk;
  const k = daysBetween('2026-01-01', day) % walk.length;
  return [...walk.slice(k), ...walk.slice(0, k)].slice(0, SHOWN).sort((a, b) => a.metres - b.metres);
}

type Store = Pick<Storage, 'getItem' | 'setItem'>;
interface Kept { at: number; walk: Sight[]; partial: boolean }
const KEY = 'nexo-walk-ideas';
const DAY = 86_400_000;
/** A month, or a day when it came from the poorer backup map or came back empty. */
const fresh = (k: Kept, now: number) => now - k.at < (k.partial || k.walk.length === 0 ? 1 : 30) * DAY;
const running = new Map<Centre, Promise<Sight[]>>();

function read(store: Store | undefined): Partial<Record<Centre, Kept>> {
  try { return (JSON.parse(store?.getItem(KEY) ?? '{}') as Partial<Record<Centre, Kept>> | null) ?? {}; } catch { return {}; }
}

/** What is already on the phone for a centre, without asking anyone. */
export function keptIdeas(centre: Centre, store?: Store, now = Date.now()): Sight[] | null {
  const k = read(store)[centre];
  return k && Array.isArray(k.walk) && fresh(k, now) ? k.walk : null;
}

/** The backup map cannot tell a known temple from any hall, so those are left out when it answered. */
const known = (walk: Sight[], partial: boolean) => walk.filter((w) => !(partial && w.what === 'Place of worship'));

/** Places around a fixed centre, asked once and then kept on the phone. Rejects when no map server answers. */
export function ideasAround(centre: Centre, fetchFn: FetchLike, store?: Store, clock: () => number = Date.now): Promise<Sight[]> {
  const kept = keptIdeas(centre, store, clock());
  if (kept) return Promise.resolve(kept);
  let job = running.get(centre);
  if (!job) {
    job = findNearby(CENTRES[centre].at, fetchFn).then((got) => {
      const walk = known(got.walk, got.walkPartial);
      try { store?.setItem(KEY, JSON.stringify({ ...read(store), [centre]: { at: clock(), walk, partial: got.walkPartial } })); } catch { /* storage full or blocked */ }
      return walk;
    }).finally(() => { running.delete(centre); });
    running.set(centre, job);
  }
  return job;
}

const STEP = 0.005;
/** The middle of the block of about 500 m he is in. */
export const blur = (p: Pos): Pos => ({ lat: (Math.floor(p.lat / STEP) + 0.5) * STEP, lon: (Math.floor(p.lon / STEP) + 0.5) * STEP });

/** Places around him. Only the blurred point leaves the phone; the distances are worked out here from where he is. */
export async function ideasNear(me: Pos, fetchFn: FetchLike, signal?: AbortSignal): Promise<Sight[]> {
  const got = await findNearby(blur(me), fetchFn, signal);
  return known(got.walk, got.walkPartial).map((w) => ({ ...w, metres: haversine(me, w) })).sort((a, b) => a.metres - b.metres);
}

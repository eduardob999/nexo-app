/**
 * Places worth a walk near where a trip is going.
 *
 * His words on nmxyqfymfy1s: "implementing it along nexo trip planning would be great as it can suggest places when I know
 * I have to move". A trip names its destination in words and has no coordinates, so the name is looked up once in the free
 * place search and the map is asked around it. His own position is never requested here.
 *
 * The place search answers loosely: on 2026-12-23 "Uji campus" gave a university in Hiroshima and "Kawaramachi" a station
 * in Takamatsu. A wrong suggestion is worse than none, so only a result with exactly the name asked for counts, it has to be
 * in the city the card names or around Kyoto, and several of them have to be the same spot. Otherwise nothing is shown.
 */
import { directionsUrl, findNearby, GEOCODE_URL, haversine, SPOT_MS, type FetchLike, type Pos, type Sight } from './nearby';
import { isTrip } from './trips';
import type { Card } from './types';

export const SHOWN = 3;
/** Nobody is waiting for this one, so the full map gets longer before the poorer backup is asked. */
const PATIENT_MS = 10_000;
/** Kyoto station. A day trip reaches Kobe (65 km); a namesake further off is taken only when the card names its city. */
export const KYOTO: Pos = { lat: 34.9858, lon: 135.7588 };
const REACH_M = 80_000;
const SAME_SPOT_M = 1000;
const DAY = 86_400_000;

/** Someone's home is not sent to a map server, and a place not chosen yet is not a place. */
const NOT_LOOKED_UP = /\b(home|house|apartment)\b|['’]s?$|['’]s\b(?=\s*(,|\(|$))|not set|自宅|[のん]家|宅$/i;
/** A street address is not on the map under its own name, and it may be where someone lives. */
const ADDRESS = /\d\s*[-－−]\s*\d|[市区町村].*\d|[市区]$/;
const GENERIC = /^(lab|the lab|station|campus|there|venue|gion|kyoto|uji|osaka|kobe)$/i;

const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** Upcoming, or under way today. A trip left open from another day is over for this purpose. */
export function wantsWalk(card: Card, now: Date): boolean {
  return isTrip(card) && card.status !== 'done' && !card.deleted && !!card.due && card.due.slice(0, 10) >= ymd(now);
}

/** "Home, to X", "黄檗 station, to X" and "Yoshida campus to X" say where the trip starts first. "X, from Home" says it last. */
const afterTo = (s: string) => s.replace(/^.*?(?:^|[\s,])to\s+/i, '').replace(/[\s,(]+from\s.*$/i, '');
/** The names inside one line, without floor and room. */
const names = (s: string) => s.replace(/https?:\S+/g, '').split(/[,、()（）]|\bthen\b/).map((x) => x.replace(/\s+\d+\s*(?:F|階|号室).*$/i, '').trim());

/** What to look up, best first. Empty when the trip goes to somebody's home or nowhere that has a name. */
export function destinationNames(card: Card): string[] {
  const { to, out } = card.plan ?? {};
  const place = afterTo(card.place ?? '');
  if ([to, out?.to, place].some((s) => s && NOT_LOOKED_UP.test(s.trim()))) return [];
  // On some cards `out.to` is only where he gets off, so a stop on the way is not taken for the destination.
  const stops = new Set((out?.options ?? []).flatMap((o) => (o.steps ?? []).filter((s) => s.kind === 'train').map((s) => s.to)));
  const all = [...names(to ?? ''), ...names(place), ...(out?.to && !stops.has(out.to) ? names(out.to) : [])];
  return [...new Set(all)].filter((n) => n.length >= 2 && !GENERIC.test(n) && !ADDRESS.test(n)).slice(0, 4);
}

interface Feature { geometry?: { coordinates?: number[] }; properties?: { name?: string; osm_key?: string; type?: string; city?: string; state?: string; countrycode?: string } }
const plain = (s: string) => s.normalize('NFKC').replace(/\s+/g, '').toLowerCase();

/** The one spot these results agree on, or null. `context` is the card's own wording, which may name the city. */
export function sureSpot(name: string, features: Feature[], context: string): Pos | null {
  const hits = features.flatMap((f) => {
    const p = f.properties ?? {};
    const [lon, lat] = f.geometry?.coordinates ?? [];
    // A district, a city or a street is an area; its middle says nothing about where he will be.
    if (lat == null || lon == null || p.countrycode !== 'JP' || !p.name || plain(p.name) !== plain(name)) return [];
    if (p.osm_key === 'place' || p.osm_key === 'boundary' || /^(street|locality|district|city|county|state)$/.test(p.type ?? '')) return [];
    return [{ lat, lon, named: [p.city, p.state].some((c) => !!c && context.includes(c)) }];
  });
  const named = hits.filter((h) => h.named);
  const use = named.length ? named : hits.filter((h) => haversine(KYOTO, h) <= REACH_M);
  const first = use[0];
  if (!first || use.some((h) => haversine(first, h) > SAME_SPOT_M)) return null;
  return { lat: first.lat, lon: first.lon };
}

export interface TripWalk { near: string; at: Pos; walk: Sight[]; partial: boolean }

async function lookUp(list: string[], context: string, fetchFn: FetchLike): Promise<TripWalk | null> {
  for (const name of list) {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), SPOT_MS);
    let features: Feature[] | undefined;
    try {
      const lang = /^[\x20-\x7e]+$/.test(name) ? '&lang=en' : '';
      const res = await fetchFn(`${GEOCODE_URL}?limit=10${lang}&q=${encodeURIComponent(name)}`, { method: 'GET', signal: ctl.signal });
      if (!res.ok) throw new Error(`status ${res.status}`);
      features = ((await res.json()) as { features?: Feature[] }).features;
    } finally { clearTimeout(timer); }
    if (!Array.isArray(features)) throw new Error('no features');
    const at = sureSpot(name, features, context);
    if (!at) continue;
    const got = await findNearby(at, fetchFn, undefined, PATIENT_MS);
    // The destination itself is not a walk from the destination, and the backup cannot tell a known church from any hall.
    const walk = got.walk.filter((w) => !(got.walkPartial && w.what === 'Place of worship') && w.metres >= 100 && !plain(w.name).startsWith(plain(name))).slice(0, SHOWN);
    return { near: name, at, walk, partial: got.walkPartial };
  }
  return null;
}

type Store = Pick<Storage, 'getItem' | 'setItem'>;
interface Kept { at: number; got: TripWalk | null; partial?: boolean }
const KEY = 'nexo-trip-walk';
const KEEP = 20;
const RETRY_MS = 10 * 60_000;
const running = new Map<string, Promise<TripWalk | null>>();
const failed = new Map<string, number>();

function read(store: Store | undefined): Record<string, Kept> {
  try { return (JSON.parse(store?.getItem(KEY) ?? '{}') as Record<string, Kept> | null) ?? {}; } catch { return {}; }
}

/** Kept for a month, a name nobody knows for a week, an answer from the poorer backup map for a day. */
const fresh = (k: Kept, now: number) => now - k.at < (k.got === null ? 7 : k.got.partial ? 1 : 30) * DAY;

/**
 * The suggestions for one trip, looked up once per destination and then kept on the phone, so redraws and the weekly trip
 * to the same place ask the map servers nothing. What is kept is where the trip goes, never where he is. A failed lookup is
 * silent and is not repeated for ten minutes.
 */
export async function tripWalk(card: Card, fetchFn: FetchLike, store?: Store, clock: () => number = Date.now): Promise<TripWalk | null> {
  const list = destinationNames(card);
  if (list.length === 0) return null;
  const key = list.join('|');
  const kept = read(store)[key];
  if (kept && fresh(kept, clock())) return kept.got;
  if (clock() - (failed.get(key) ?? -Infinity) < RETRY_MS) return null;
  let job = running.get(key);
  if (!job) {
    job = lookUp(list, `${card.place ?? ''} ${card.plan?.to ?? ''} ${card.plan?.out?.to ?? ''}`, fetchFn).then((got) => {
      const all = Object.entries({ ...read(store), [key]: { at: clock(), got } }).sort((a, b) => b[1].at - a[1].at).slice(0, KEEP);
      try { store?.setItem(KEY, JSON.stringify(Object.fromEntries(all))); } catch { /* storage full or blocked: looked up again next time */ }
      return got;
    }, () => { failed.set(key, clock()); return null; }).finally(() => { running.delete(key); });
    running.set(key, job);
  }
  return job;
}

/** Walking directions that start at the destination, since he may open them from home the day before. */
export function walkFromUrl(from: Pos, to: Pos): string {
  return `${directionsUrl(to)}&origin=${from.lat.toFixed(6)},${from.lon.toFixed(6)}`;
}

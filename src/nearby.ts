/**
 * Nearby places, from one OpenStreetMap (Overpass) query around his position.
 *
 * His request, card nmw9woh8bpsx: "relevant places around me, like the closest
 * combini, bathroom, station", with free APIs, and "it can work with its own
 * button so no micro consumption of tokens piles up". So nothing here runs on
 * its own: Nearby.tsx calls `findNearby` only when he presses the button, it
 * costs a free map request (two or three when a server is down) and no model call, and the position it is
 * given is never stored anywhere. The same goes for a place name he types: it is
 * sent once to Photon's free search when he submits it, and kept nowhere. The pure parts live here so they are tested
 * without a network or a phone.
 */

export type Kind = 'combini' | 'station' | 'toilet' | 'pharmacy';

export interface Pos { lat: number; lon: number }

export interface Place {
  kind: Kind;
  name: string;
  lat: number;
  lon: number;
  /** Straight-line metres, not a walking route. */
  metres: number;
}

export const RADIUS_M = 1500;
/** About 80 m a minute is a normal walking pace; the figure is a straight line, so it reads low. */
export const WALK_M_PER_MIN = 80;

export const KINDS: Kind[] = ['combini', 'station', 'toilet', 'pharmacy'];
export const KIND_LABEL: Record<Kind, string> = { combini: 'Combini', station: 'Station', toilet: 'Toilet', pharmacy: 'Pharmacy' };

/** How far the walk list looks. Further than a combini, because the walk is the point. */
export const WALK_RADIUS_M = 2000;
export const WALK_MAX = 5;

/** One query for the four kinds and the walk list, so a press costs one request. `bb` gives ways and areas their bounds, used as a point and a size (seen live: with `bb`, `center` is not sent). */
export function buildQuery(p: Pos, radius = RADIUS_M): string {
  const a = `around:${radius},${p.lat.toFixed(6)},${p.lon.toFixed(6)}`;
  const w = `around:${WALK_RADIUS_M},${p.lat.toFixed(6)},${p.lon.toFixed(6)}`;
  return [
    '[out:json][timeout:20];',
    '(',
    `  nwr(${a})["shop"="convenience"];`,
    `  nwr(${a})["railway"="station"];`,
    `  nwr(${a})["public_transport"="station"];`,
    `  nwr(${a})["amenity"="toilets"];`,
    `  nwr(${a})["amenity"="pharmacy"];`,
    `  nwr(${w})["leisure"="park"]["name"];`,
    `  nwr(${w})["leisure"="garden"]["name"];`,
    `  nwr(${w})["tourism"="attraction"]["name"];`,
    `  nwr(${w})["tourism"="museum"]["name"];`,
    `  nwr(${w})["tourism"="viewpoint"]["name"];`,
    `  nwr(${w})["historic"]["name"]["wikidata"];`,
    `  nwr(${w})["amenity"="place_of_worship"]["name"]["wikidata"];`,
    ');',
    'out center tags bb;',
  ].join('\n');
}

const R = 6371000;
const rad = (d: number) => (d * Math.PI) / 180;
export function haversine(a: Pos, b: Pos): number {
  const dLat = rad(b.lat - a.lat);
  const dLon = rad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

type Tags = Record<string, string>;
export interface OsmElement { type?: string; lat?: number; lon?: number; center?: { lat: number; lon: number }; bounds?: { minlat: number; minlon: number; maxlat: number; maxlon: number }; tags?: Tags }

/** A node has its own point. For an area the server sends `bounds` and then no `center`, so the middle of those is used. */
function pointOf(e: OsmElement): { lat?: number | undefined; lon?: number | undefined } {
  const b = e.bounds;
  return { lat: e.lat ?? e.center?.lat ?? (b && (b.minlat + b.maxlat) / 2), lon: e.lon ?? e.center?.lon ?? (b && (b.minlon + b.maxlon) / 2) };
}

/**
 * Which kind an element is, or null. A bus terminal is often tagged
 * public_transport=station; "station" here means a train, so one that is only a
 * bus station is dropped rather than sent as the nearest station.
 */
export function kindOf(t: Tags): Kind | null {
  if (t['shop'] === 'convenience') return 'combini';
  if (t['amenity'] === 'toilets') return 'toilet';
  if (t['amenity'] === 'pharmacy') return 'pharmacy';
  if (t['railway'] === 'station') return 'station';
  if (t['public_transport'] === 'station') {
    const busOnly = t['bus'] === 'yes' && !t['train'] && !t['subway'] && !t['light_rail'] && !t['tram'] && !t['monorail'];
    return busOnly ? null : 'station';
  }
  return null;
}

/** Name, then brand, then operator, then the kind itself, so a row is never blank. */
export function nameOf(t: Tags, kind: Kind): string {
  const n = t['name'] || t['brand'] || t['operator'];
  if (!n) return KIND_LABEL[kind];
  const en = t['name:en'];
  return en && en !== n && t['name'] ? `${n} (${en})` : n;
}

/**
 * The single nearest place of each kind; a kind with nothing in range is absent from the map.
 * A station is drawn in OSM as a named point plus unnamed platform and building areas, and
 * on the real Uji data an unnamed area was nearer than 宇治 itself. So for stations a named
 * one wins over an unnamed one; an unnamed station is used only when no named one is in range.
 */
export function pickNearest(elements: OsmElement[], from: Pos): Partial<Record<Kind, Place>> {
  const best: Partial<Record<Kind, Place>> = {};
  const named: Partial<Record<Kind, boolean>> = {};
  for (const e of elements) {
    const t = e.tags ?? {};
    const kind = kindOf(t);
    const { lat, lon } = pointOf(e);
    if (!kind || typeof lat !== 'number' || typeof lon !== 'number') continue;
    const metres = haversine(from, { lat, lon });
    const hasName = kind !== 'station' || !!(t['name'] || t['brand'] || t['operator']);
    const cur = best[kind];
    const better = !cur || (hasName && !named[kind]) || (hasName === !!named[kind] && metres < cur.metres);
    if (better) { best[kind] = { kind, name: nameOf(t, kind), lat, lon, metres }; named[kind] = hasName; }
  }
  return best;
}

export interface Sight { name: string; what: string; lat: number; lon: number; metres: number }

/** Marker stones, battle sites and the like: on the map with an article of their own, and nothing to walk to. */
const NOT_A_SIGHT = /^(memorial|battlefield|archaeological_site|boundary_stone|milestone|wayside_shrine|wayside_cross|district)$/;
/** Neighbourhood playgrounds. They outnumber real parks about ten to one around Uji. */
const PLAYGROUND = /児童|幼児|ちびっこ|こども|子供|子ども|遊園$|playground/i;

/** What to call a sight in one word, or null when it does not belong in the walk list. */
export function sightOf(t: Tags): string | null {
  if (!t['name'] || t['access'] === 'private' || t['access'] === 'no') return null;
  if (t['amenity'] === 'place_of_worship') return t['religion'] === 'shinto' || /神社|神宮|大社|宮$/.test(t['name']) ? 'Shrine' : t['religion'] === 'buddhist' || /寺|院$/.test(t['name']) ? 'Temple' : 'Place of worship';
  if (t['leisure'] === 'park') return PLAYGROUND.test(t['name']) ? null : 'Park';
  if (t['leisure'] === 'garden') return 'Garden';
  if (t['tourism'] === 'museum') return 'Museum';
  if (t['tourism'] === 'viewpoint') return 'Viewpoint';
  if (t['tourism'] === 'attraction') return 'Sight';
  if (t['historic'] && !NOT_A_SIGHT.test(t['historic'])) return 'Historic';
  return null;
}

/** Longer side in metres; 0 when it is only a point. */
function sizeOf(e: OsmElement): number {
  const b = e.bounds;
  if (!b) return 0;
  return Math.max(haversine({ lat: b.minlat, lon: b.minlon }, { lat: b.maxlat, lon: b.minlon }), haversine({ lat: b.minlat, lon: b.minlon }, { lat: b.minlat, lon: b.maxlon }));
}

/**
 * Up to WALK_MAX places worth walking to, nearest first.
 *
 * "make it find notable touristic places and parks too ... so that whenever I go somewhere I would know where to go for
 * a walk" (nmxyqfymfy1s). Nearest alone gives a pocket park on every corner, so a place earns points for having a
 * Wikipedia or Wikidata entry, a heritage listing, being a tourist sight and being large, and loses one per kilometre.
 * Two places are kept for parks and gardens when there are any worth it, or a temple town would show none. Something
 * inside or beside a place already picked (the main hall of a temple) is the same walk and is left out.
 */
export function pickWalk(elements: OsmElement[], from: Pos): Sight[] {
  const all: (Sight & { score: number; green: boolean })[] = [];
  for (const e of elements) {
    const t = e.tags ?? {};
    const { lat, lon } = pointOf(e);
    const what = sightOf(t);
    if (!what || typeof lat !== 'number' || typeof lon !== 'number') continue;
    const size = sizeOf(e);
    if (size > 5000) continue; // a listing that covers three cities is not a place
    const metres = haversine(from, { lat, lon });
    const merit = (t['wikidata'] || t['wikipedia'] ? 2 : 0) + (t['heritage'] || t['historic'] === 'heritage' ? 1 : 0)
      + (t['tourism'] && t['tourism'] !== 'artwork' ? 1 : 0) + (size >= 150 ? 2 : size >= 60 ? 1 : 0);
    if (merit < 1) continue;
    all.push({ name: nameOf(t, 'combini'), what, lat, lon, metres, score: merit - metres / 1000, green: what === 'Park' || what === 'Garden' });
  }
  all.sort((a, b) => b.score - a.score);
  const picked: typeof all = [];
  const take = (list: typeof all, max: number) => {
    for (const s of list) {
      if (picked.length >= max) return;
      if (!picked.some((q) => q === s || q.name === s.name || haversine(q, s) < 150)) picked.push(s);
    }
  };
  take(all.filter((s) => s.green), 2);
  take(all, WALK_MAX);
  return picked.sort((a, b) => a.metres - b.metres).map(({ name, what, lat, lon, metres }) => ({ name, what, lat, lon, metres }));
}

export function distanceText(m: number): string {
  if (m < 1000) return `${Math.max(10, Math.round(m / 10) * 10)} m`;
  return `${(m / 1000).toFixed(1)} km`;
}

export function walkMinutes(m: number): number {
  return Math.max(1, Math.round(m / WALK_M_PER_MIN));
}

export function directionsUrl(p: { lat: number; lon: number }): string {
  return `https://www.google.com/maps/dir/?api=1&destination=${p.lat.toFixed(6)},${p.lon.toFixed(6)}&travelmode=walking`;
}

/** Plain words for a failed position request. Codes are the GeolocationPositionError constants. */
export function geoErrorText(code: number | undefined): string {
  if (code === 1) return 'Location is blocked for this app. Allow it in the browser or phone settings, then press again.';
  if (code === 3) return 'Could not get your location within 10 seconds. Try again, ideally outside or near a window.';
  if (code === 2) return 'Your position is not available right now (no GPS or network fix).';
  return 'Could not get your location.';
}

export type FetchLike = (url: string, init: { method: string; body?: string; headers?: Record<string, string>; signal?: AbortSignal }) => Promise<{ ok: boolean; status: number; json: () => Promise<unknown> }>;

/**
 * Overpass servers in the order they are tried. Measured 2026-12-23: overpass-api.de answers in about a second or gives a
 * 502 at once, and asking again often works; the French one did not answer even the old, smaller query in 25 seconds.
 */
export const OVERPASS_URLS = ['https://overpass-api.de/api/interpreter', 'https://overpass.openstreetmap.fr/api/interpreter'];
/** A different service on the same map data. It lists only toilets that have a name, so an answer from here says so instead of "none". */
export const PHOTON_URL = 'https://photon.komoot.io/reverse';
export const GEOCODE_URL = 'https://photon.komoot.io/api/';
/** How long one server is given before the next is asked as well. The slow one may still win. */
export const HEDGE_MS = 4000;
/** All of them together. */
export const TOTAL_MS = 25000;

/** `walkPartial`: the walk list came from the backup, which does not say what is notable. */
export interface Nearest { found: Partial<Record<Kind, Place>>; unknown: Kind[]; walk: Sight[]; walkPartial: boolean }

async function fromOverpass(url: string, p: Pos, fetchFn: FetchLike, signal: AbortSignal): Promise<Nearest> {
  const ask = () => fetchFn(url, {
    method: 'POST',
    body: `data=${encodeURIComponent(buildQuery(p))}`,
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    signal,
  });
  let res = await ask();
  if (res.status >= 500 && !signal.aborted) res = await ask(); // one of its machines is down, the next request may land on another
  if (!res.ok) throw new Error(`status ${res.status}`);
  // A broken server answers 200 with an HTML error page (json() throws), or with an empty list and a `remark`.
  const data = (await res.json()) as { elements?: OsmElement[]; remark?: string };
  if (!Array.isArray(data.elements) || (data.remark && data.elements.length === 0)) throw new Error(data.remark ?? 'no elements');
  return { found: pickNearest(data.elements, p), unknown: [], walk: pickWalk(data.elements, p), walkPartial: false };
}

const PHOTON_TAGS = ['shop:convenience', 'railway:station', 'amenity:pharmacy'];
const PHOTON_WALK = ['leisure:park', 'leisure:garden', 'tourism:attraction', 'tourism:museum', 'tourism:viewpoint', 'amenity:place_of_worship'];
type PhotonFeature = { geometry?: { coordinates?: number[] }; properties?: { name?: string; osm_key?: string; osm_value?: string; city?: string; state?: string; country?: string; countrycode?: string; extent?: number[] } };

async function fromPhoton(p: Pos, fetchFn: FetchLike, signal: AbortSignal): Promise<Nearest> {
  const asks = [...PHOTON_TAGS.map((tag) => `radius=${RADIUS_M / 1000}&limit=5&osm_tag=${tag}`), `radius=${WALK_RADIUS_M / 1000}&limit=50&${PHOTON_WALK.map((t) => `osm_tag=${t}`).join('&')}`];
  const lists = await Promise.all(asks.map(async (ask) => {
    const q = `lat=${p.lat.toFixed(6)}&lon=${p.lon.toFixed(6)}&${ask}`;
    const res = await fetchFn(`${PHOTON_URL}?${q}`, { method: 'GET', signal });
    if (!res.ok) throw new Error(`status ${res.status}`);
    const data = (await res.json()) as { features?: PhotonFeature[] };
    if (!Array.isArray(data.features)) throw new Error('no features');
    return data.features;
  }));
  const els = lists.flat().map((f): OsmElement => {
    const [lon, lat] = f.geometry?.coordinates ?? [];
    const { osm_key: k, osm_value: v, name, extent: x } = f.properties ?? {};
    return { ...(x?.length === 4 ? { bounds: { minlon: x[0]!, maxlat: x[1]!, maxlon: x[2]!, minlat: x[3]! } } : {}), ...(lat != null && lon != null ? { lat, lon } : {}), tags: { ...(k && v ? { [k]: v } : {}), ...(name ? { name } : {}) } };
  });
  return { found: pickNearest(els, p), unknown: ['toilet'], walk: pickWalk(els, p), walkPartial: true };
}

/** How long the place search is given before he is told it did not answer. */
export const SPOT_MS = 10000;

export interface Spot extends Pos { label: string }

/**
 * The place he typed, Japanese or English, so a walk can be looked up before he goes: "It could even run for said places
 * without me having to be there" (nmxyqfymfy1s). The service matches loosely ("Obaku" gives a Nigerian village first,
 * "Kobe" a German one), so when its first answer is abroad and not the exact name, one in Japan is taken instead.
 * The label carries city and country so he can see which place was meant.
 */
export async function findSpot(query: string, fetchFn: FetchLike, signal?: AbortSignal): Promise<Spot> {
  const failed = 'The place search did not answer. Try again in a minute.';
  let features: PhotonFeature[] | undefined;
  const ctl = new AbortController();
  const stop = () => ctl.abort();
  const timer = setTimeout(stop, SPOT_MS);
  signal?.addEventListener('abort', stop);
  try {
    const res = await fetchFn(`${GEOCODE_URL}?limit=5&q=${encodeURIComponent(query.trim())}`, { method: 'GET', signal: ctl.signal });
    if (res.ok) features = ((await res.json()) as { features?: PhotonFeature[] }).features;
  } catch { /* said below */ } finally { clearTimeout(timer); signal?.removeEventListener('abort', stop); }
  if (!Array.isArray(features)) throw new Error(failed);
  const usable = features.filter((f) => f.properties?.name && f.geometry?.coordinates?.length === 2);
  const inJapan = usable.find((f) => f.properties?.countrycode === 'JP');
  const first = usable[0];
  if (!first) throw new Error(`No place found for "${query.trim()}". Try its Japanese name, or add the city.`);
  const exact = first.properties?.name?.toLowerCase() === query.trim().toLowerCase();
  const hit = exact || !inJapan ? first : inJapan;
  const { name, city, state, country } = hit.properties!;
  const [lon, lat] = hit.geometry!.coordinates!;
  return { lat: lat!, lon: lon!, label: [...new Set([name, city, state, country].filter(Boolean))].join(', ') };
}

/**
 * Asks the map servers and returns the first good answer.
 *
 * "This find nearby thing has never worked" (nmxyqfymfy1s, 2026-12-22): it asked overpass-api.de and nothing else, and
 * that server was full, answering 502 or holding the request past the 25 second limit. So one server is asked first, the
 * next joins when it fails or is quiet for HEDGE_MS, and only when all have failed does he see an error. `fetchFn` is
 * injected so tests run with no network.
 */
export function findNearby(p: Pos, fetchFn: FetchLike, signal?: AbortSignal, hedgeMs = HEDGE_MS): Promise<Nearest> {
  const ctl = new AbortController();
  const tries = [...OVERPASS_URLS.map((u) => () => fromOverpass(u, p, fetchFn, ctl.signal)), () => fromPhoton(p, fetchFn, ctl.signal)];
  return new Promise<Nearest>((resolve, reject) => {
    let next = 0;
    let running = 0;
    let settled = false;
    let hedge: ReturnType<typeof setTimeout> | undefined;
    const finish = (act: () => void) => {
      if (settled) return;
      settled = true;
      clearTimeout(hedge);
      clearTimeout(total);
      act();
      ctl.abort(); // the slower servers are let go
    };
    const start = () => {
      clearTimeout(hedge);
      const go = tries[next++];
      if (settled || !go) return;
      running++;
      if (next < tries.length) hedge = setTimeout(start, hedgeMs);
      go().then((r) => finish(() => resolve(r)), () => {
        running--;
        if (settled) return;
        if (next < tries.length) start();
        else if (running === 0) finish(() => reject(new Error('None of the map servers answered. Check the connection and try again.')));
      });
    };
    const total = setTimeout(() => finish(() => reject(new Error('The map servers did not answer in time. Try again in a minute.'))), TOTAL_MS);
    signal?.addEventListener('abort', () => finish(() => reject(new Error('cancelled'))));
    start();
  });
}

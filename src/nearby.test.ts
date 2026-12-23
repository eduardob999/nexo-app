import { describe, expect, it, vi } from 'vitest';
import { buildQuery, directionsUrl, distanceText, findNearby, findSpot, geoErrorText, haversine, kindOf, nameOf, pickNearest, pickWalk, sightOf, walkMinutes, type FetchLike, OVERPASS_URLS, PHOTON_URL } from './nearby';

const UJI = { lat: 34.8844, lon: 135.8 };

describe('haversine', () => {
  it('is zero at the same point and about 111 km per degree of latitude', () => {
    expect(haversine(UJI, UJI)).toBe(0);
    expect(haversine({ lat: 0, lon: 0 }, { lat: 1, lon: 0 })).toBeCloseTo(111195, -2);
  });
  it('gives a plausible short distance', () => {
    const m = haversine(UJI, { lat: 34.8854, lon: 135.8 });
    expect(m).toBeGreaterThan(105);
    expect(m).toBeLessThan(118);
  });
});

describe('buildQuery', () => {
  it('asks for all four kinds within 1500 m, and the walk list within 2000 m, in one query', () => {
    const q = buildQuery(UJI);
    expect(q).toContain('around:1500,34.884400,135.800000');
    for (const t of ['"shop"="convenience"', '"railway"="station"', '"public_transport"="station"', '"amenity"="toilets"', '"amenity"="pharmacy"']) expect(q).toContain(t);
    expect(q).toContain('around:2000,34.884400,135.800000)["leisure"="park"]');
    expect(q).toContain('out center tags bb;');
  });
});

describe('kindOf and nameOf', () => {
  it('drops a bus-only station but keeps a train one', () => {
    expect(kindOf({ public_transport: 'station', bus: 'yes' })).toBeNull();
    expect(kindOf({ public_transport: 'station', train: 'yes' })).toBe('station');
    expect(kindOf({ railway: 'station' })).toBe('station');
    expect(kindOf({ shop: 'bakery' })).toBeNull();
  });
  it('falls back from name to brand to operator to the kind', () => {
    expect(nameOf({ name: '宇治駅', 'name:en': 'Uji' }, 'station')).toBe('宇治駅 (Uji)');
    expect(nameOf({ brand: 'Lawson' }, 'combini')).toBe('Lawson');
    expect(nameOf({ operator: '宇治市' }, 'toilet')).toBe('宇治市');
    expect(nameOf({}, 'toilet')).toBe('Toilet');
  });
});

describe('pickNearest', () => {
  it('keeps the closest of each kind and uses the centre of ways', () => {
    const got = pickNearest([
      { lat: 34.8900, lon: 135.8, tags: { shop: 'convenience', name: 'Far' } },
      { lat: 34.8850, lon: 135.8, tags: { shop: 'convenience', name: 'Near' } },
      { type: 'way', center: { lat: 34.8860, lon: 135.801 }, tags: { railway: 'station', name: '宇治' } },
      { lat: 34.8845, lon: 135.8, tags: { shop: 'bakery' } },
      { tags: { amenity: 'toilets' } },
    ], UJI);
    expect(got.combini?.name).toBe('Near');
    expect(got.station?.lat).toBe(34.886);
    expect(got.toilet).toBeUndefined();
    expect(got.pharmacy).toBeUndefined();
  });
  it('prefers a named station over a nearer unnamed platform area', () => {
    const got = pickNearest([
      { type: 'way', center: { lat: 34.8846, lon: 135.8 }, tags: { public_transport: 'station' } },
      { lat: 34.8900, lon: 135.8, tags: { railway: 'station', name: '宇治' } },
    ], UJI);
    expect(got.station?.name).toBe('宇治');
    const only = pickNearest([{ type: 'way', center: { lat: 34.8846, lon: 135.8 }, tags: { public_transport: 'station' } }], UJI);
    expect(only.station?.name).toBe('Station');
  });
});

describe('formatting', () => {
  it('rounds metres and switches to km', () => {
    expect(distanceText(3)).toBe('10 m');
    expect(distanceText(347)).toBe('350 m');
    expect(distanceText(1234)).toBe('1.2 km');
  });
  it('walks at about 80 m a minute, never 0', () => {
    expect(walkMinutes(10)).toBe(1);
    expect(walkMinutes(400)).toBe(5);
  });
  it('links walking directions in Google Maps', () => {
    expect(directionsUrl({ lat: 34.8844, lon: 135.8 })).toBe('https://www.google.com/maps/dir/?api=1&destination=34.884400,135.800000&travelmode=walking');
  });
  it('says what to do for each geolocation error', () => {
    expect(geoErrorText(1)).toMatch(/blocked/);
    expect(geoErrorText(3)).toMatch(/10 seconds/);
    expect(geoErrorText(undefined)).toMatch(/Could not/);
  });
});

describe('findNearby', () => {
  type Res = Awaited<ReturnType<FetchLike>>;
  const good: Res = { ok: true, status: 200, json: async () => ({ elements: [{ lat: 34.885, lon: 135.8, tags: { amenity: 'pharmacy', name: 'Kusuri' } }] }) };
  const full: Res = { ok: false, status: 502, json: async () => ({}) };
  const broken: Res = { ok: true, status: 200, json: async () => { throw new SyntaxError('<html>'); } };
  const photon: Res = { ok: true, status: 200, json: async () => ({ features: [{ geometry: { coordinates: [135.8, 34.886] }, properties: { name: '黄檗', osm_key: 'railway', osm_value: 'station' } }] }) };
  const never = () => new Promise<Res>(() => {});
  const isPhoton = (u: string) => u.startsWith(PHOTON_URL);

  it('POSTs one form-encoded query and picks from the answer', async () => {
    const fetchFn = vi.fn<FetchLike>(async () => good);
    const got = await findNearby(UJI, fetchFn);
    expect(fetchFn).toHaveBeenCalledTimes(1);
    const [url, init] = fetchFn.mock.calls[0]!;
    expect(url).toBe(OVERPASS_URLS[0]);
    expect(init.method).toBe('POST');
    expect(decodeURIComponent((init.body ?? '').slice(5))).toContain('around:1500');
    expect(got.found.pharmacy?.name).toBe('Kusuri');
    expect(got.unknown).toEqual([]);
  });
  it('goes to the next server at once when one is full or broken', async () => {
    for (const bad of [full, broken]) {
      const fetchFn = vi.fn<FetchLike>(async (u) => (u === OVERPASS_URLS[0] ? bad : good));
      expect((await findNearby(UJI, fetchFn)).found.pharmacy?.name).toBe('Kusuri');
      expect(fetchFn).toHaveBeenLastCalledWith(OVERPASS_URLS[1], expect.anything());
    }
  });
  it('asks a server that answered 502 once more before moving on', async () => {
    let n = 0;
    const fetchFn = vi.fn<FetchLike>(async () => (n++ ? good : full));
    expect((await findNearby(UJI, fetchFn)).found.pharmacy?.name).toBe('Kusuri');
    expect(fetchFn.mock.calls.map((c) => c[0])).toEqual([OVERPASS_URLS[0], OVERPASS_URLS[0]]);
  });
  it('asks the next server when one is only silent', async () => {
    const fetchFn: FetchLike = (u) => (u === OVERPASS_URLS[0] ? never() : Promise.resolve(good));
    expect((await findNearby(UJI, fetchFn, undefined, 5)).found.pharmacy?.name).toBe('Kusuri');
  });
  it('falls back to the other service and says it does not know the toilets', async () => {
    const got = await findNearby(UJI, async (u) => (isPhoton(u) ? photon : full));
    expect(got.found.station?.name).toBe('黄檗');
    expect(got.unknown).toEqual(['toilet']);
    expect(got.walkPartial).toBe(true);
  });
  it('gives one plain message when every server fails', async () => {
    await expect(findNearby(UJI, async () => full)).rejects.toThrow(/None of the map servers/);
  });
});

describe('pickWalk', () => {
  const box = (lat: number, lon: number, m: number) => ({ bounds: { minlat: lat - m / 222000, maxlat: lat + m / 222000, minlon: lon, maxlon: lon } });
  it('puts a known temple and a real park before nearer pocket parks, nearest first', () => {
    const got = pickWalk([
      { ...box(34.8846, 135.8, 30), tags: { leisure: 'park', name: '里尻公園' } },
      { ...box(34.8847, 135.8, 90), tags: { leisure: 'park', name: '城南荘児童公園' } },
      { ...box(34.8900, 135.8, 280), tags: { leisure: 'park', name: '歴史公園' } },
      { ...box(34.8890, 135.806, 257), tags: { amenity: 'place_of_worship', religion: 'buddhist', name: '平等院', wikidata: 'Q1' } },
      { lat: 34.8892, lon: 135.806, tags: { tourism: 'museum', name: '鳳翔館', wikidata: 'Q2' } },
      { lat: 34.8850, lon: 135.8, tags: { historic: 'memorial', name: '句碑', wikidata: 'Q3' } },
    ], UJI);
    expect(got.map((s) => `${s.what} ${s.name}`)).toEqual(['Park 歴史公園', 'Temple 平等院']);
  });
  it('keeps at most five and still shows a park among many temples', () => {
    const temples = Array.from({ length: 9 }, (_, i) => ({ lat: 34.8844 + i * 0.002, lon: 135.8, tags: { amenity: 'place_of_worship', name: `${i}寺`, wikidata: 'Q', heritage: '1' } }));
    const got = pickWalk([...temples, { ...box(34.8844, 135.81, 80), tags: { leisure: 'park', name: '宇治公園' } }], UJI);
    expect(got).toHaveLength(5);
    expect(got.some((s) => s.what === 'Park')).toBe(true);
  });
  it('leaves out what has no name or is private', () => {
    expect(sightOf({ leisure: 'park' })).toBeNull();
    expect(sightOf({ leisure: 'garden', name: 'x', access: 'private' })).toBeNull();
  });
});

describe('findSpot', () => {
  const f = (name: string | undefined, countrycode: string, lon: number) => ({ geometry: { coordinates: [lon, 35] }, properties: { ...(name ? { name } : {}), city: '京都市', country: countrycode, countrycode } });
  const answer = (...features: unknown[]): FetchLike => async () => ({ ok: true, status: 200, json: async () => ({ features }) });
  it('encodes the name, skips a nameless match and says which place it took', async () => {
    const fetchFn = vi.fn(answer(f(undefined, 'JP', 1), f('嵐山', 'JP', 2)));
    expect(await findSpot(' 嵐山 ', fetchFn)).toEqual({ lat: 35, lon: 2, label: '嵐山, 京都市, JP' });
    expect(fetchFn.mock.calls[0]![0]).toContain(`q=${encodeURIComponent('嵐山')}`);
  });
  it('prefers Japan over a loose match abroad, but not over an exact one', async () => {
    expect((await findSpot('Obaku', answer(f('Ogbaku', 'NG', 1), f('黄檗', 'JP', 2)))).lon).toBe(2);
    expect((await findSpot('paris', answer(f('Paris', 'FR', 1), f('パリ', 'JP', 2)))).lon).toBe(1);
  });
  it('tells no match from no answer', async () => {
    await expect(findSpot('zzz', answer())).rejects.toThrow(/No place found for "zzz"/);
    await expect(findSpot('x', async () => { throw new Error('offline'); })).rejects.toThrow(/did not answer/);
  });
});

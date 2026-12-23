import { describe, expect, it, vi } from 'vitest';
import type { FetchLike } from './nearby';
import { destinationNames, sureSpot, tripWalk, walkFromUrl, wantsWalk } from './tripwalk';
import type { Card } from './types';

const NOW = new Date('2026-12-23T12:00:00');
const trip = (place: string | undefined, to?: string, more: Partial<Card> = {}): Card => ({ id: 't', status: 'open', for: 'you', type: 'TRIP', trip: true, due: '2026-12-30T17:00:00+09:00', ...(place ? { place } : {}), ...(to ? { plan: { to } } : {}), ...more }) as Card;
const f = (name: string, lat: number, lon: number, p: Record<string, string> = {}) => ({ geometry: { coordinates: [lon, lat] }, properties: { name, countrycode: 'JP', osm_key: 'amenity', type: 'house', city: '京都市', ...p } });

describe('wantsWalk', () => {
  it('is for trips from today on that are still open', () => {
    expect(wantsWalk(trip('X'), NOW)).toBe(true);
    expect(wantsWalk(trip('X', undefined, { due: '2026-12-23T08:00:00+09:00' }), NOW)).toBe(true);
    expect(wantsWalk(trip('X', undefined, { due: '2026-12-22T08:00:00+09:00' }), NOW)).toBe(false);
    expect(wantsWalk(trip('X', undefined, { status: 'done' }), NOW)).toBe(false);
    expect(wantsWalk({ ...trip('X'), type: 'TASK', trip: false }, NOW)).toBe(false);
  });
});

describe('destinationNames, on the wordings trips really use', () => {
  it('takes the destination and not the start', () => {
    expect(destinationNames(trip('Home, to 園山大弓場, Gion'))).toEqual(['園山大弓場']);
    expect(destinationNames(trip('Yoshida campus to 歴彩館, 北山'))).toEqual(['歴彩館', '北山']);
    expect(destinationNames(trip('貴船神社, from Home', '貴船神社'))).toEqual(['貴船神社']);
  });
  it('drops floor and room', () => {
    expect(destinationNames(trip('Yoshida campus, 医薬系総合研究棟 2F 講義室C', 'Yoshida campus'))).toEqual(['Yoshida campus', '医薬系総合研究棟']);
    expect(destinationNames(trip('医薬系総合研究棟 2階 講義室C'))).toEqual(['医薬系総合研究棟']);
  });
  it('never offers a home, or a place not chosen yet', () => {
    expect(destinationNames(trip("Maria's house (寿荘, 山科区)", "Maria's"))).toEqual([]);
    expect(destinationNames(trip('Yoshida campus to Home, from 出町柳', 'Home'))).toEqual([]);
    expect(destinationNames(trip('四条', 'Party venue (not set)'))).toEqual([]);
    expect(destinationNames(trip(undefined))).toEqual([]);
  });
  it('leaves street addresses out', () => {
    expect(destinationNames(trip('平安堂, 京都市北区紫野門前町14'))).toEqual(['平安堂']);
    expect(destinationNames(trip('Gion Corner, 京都市東山区祇園南側570-2, 京都市東山区'))).toEqual(['Gion Corner']);
    expect(destinationNames(trip('はんこ屋さん21'))).toEqual(['はんこ屋さん21']);
  });
  it('does not take the station where he changes for the destination', () => {
    const c = trip('高台寺', '高台寺', { plan: { to: '高台寺', out: { to: '中書島', options: [{ leave: '1', arrive: '2', steps: [{ kind: 'train', to: '中書島' }] }] } } });
    expect(destinationNames(c)).toEqual(['高台寺']);
  });
});

describe('sureSpot', () => {
  it('needs exactly the name asked for', () => {
    expect(sureSpot('Uji campus', [f('県立広島大学', 34.3, 132.4)], '')).toBeNull();
    expect(sureSpot('河原町三条', [f('河原町三条', 35.0099, 135.7689), f('河原町三条', 35.0081, 135.7691)], '')).toEqual({ lat: 35.0099, lon: 135.7689 });
  });
  it('takes the one within a day trip, and nothing when two are', () => {
    const kyoto = f('高台寺', 35.0003, 135.7806);
    expect(sureSpot('高台寺', [f('高台寺', 43.8, 143.9, { city: '北見市' }), kyoto], '')).toEqual({ lat: 35.0003, lon: 135.7806 });
    expect(sureSpot('高台寺', [kyoto, f('高台寺', 34.69, 135.5, { city: '大阪市' })], '')).toBeNull();
    expect(sureSpot('高台寺', [kyoto, f('高台寺', 34.69, 135.5, { city: '大阪市' })], '高台寺, 大阪市')).toEqual({ lat: 34.69, lon: 135.5 });
  });
  it('refuses a namesake far away, a district and a street', () => {
    expect(sureSpot('Kawaramachi', [f('Kawaramachi', 34.3389, 134.0525, { city: '高松市' })], '')).toBeNull();
    expect(sureSpot('五ケ庄', [f('五ケ庄', 34.91, 135.8, { osm_key: 'place', type: 'locality' })], '')).toBeNull();
    expect(sureSpot('河原町通', [f('河原町通', 35, 135.77, { osm_key: 'highway', type: 'street' })], '')).toBeNull();
  });
});

describe('tripWalk', () => {
  const temple = (name: string, lat: number) => ({ lat, lon: 135.7689, tags: { name, amenity: 'place_of_worship', religion: 'buddhist', wikidata: 'Q1' } });
  const server = (features: unknown[]) => vi.fn<FetchLike>(async (url) => ({ ok: true, status: 200, json: async () => (url.includes('/api/?') ? { features } : { elements: [temple('河原町三条寺', 35.0112), temple('A寺', 35.0101), temple('B寺', 35.0131), temple('C寺', 35.016), temple('D寺', 35.019), temple('E寺', 35.022)] }) }));
  const memory = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); } }; };

  it('suggests three, leaves out the destination itself, and asks once however often it is drawn', async () => {
    const store = memory();
    const fetchFn = server([f('河原町三条', 35.0099, 135.7689)]);
    const [a, b] = await Promise.all([tripWalk(trip('河原町三条'), fetchFn, store), tripWalk(trip('河原町三条'), fetchFn, store)]);
    expect(a?.walk.map((w) => w.name)).toEqual(['B寺', 'C寺', 'D寺']);
    expect(b).toEqual(a);
    expect(await tripWalk(trip('河原町三条'), fetchFn, store)).toEqual(a);
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });
  it('remembers that a name is unknown and never asks the map about it', async () => {
    const store = memory();
    const fetchFn = server([f('Somewhere', 1, 1)]);
    expect(await tripWalk(trip('謎の場所'), fetchFn, store)).toBeNull();
    expect(await tripWalk(trip('謎の場所'), fetchFn, store)).toBeNull();
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });
  it('is silent when the server fails, waits ten minutes, then tries again', async () => {
    const down = vi.fn<FetchLike>(async () => { throw new Error('offline'); });
    let t = 0;
    const store = memory();
    expect(await tripWalk(trip('故障寺'), down, store, () => t)).toBeNull();
    t = 60_000; await tripWalk(trip('故障寺'), down, store, () => t);
    expect(down).toHaveBeenCalledTimes(1);
    t = 11 * 60_000; await tripWalk(trip('故障寺'), down, store, () => t);
    expect(down).toHaveBeenCalledTimes(2);
  });
  it('sends nothing for a trip to a home', async () => {
    const fetchFn = server([]);
    expect(await tripWalk(trip("Maria's house, 山科区"), fetchFn)).toBeNull();
    expect(fetchFn).not.toHaveBeenCalled();
  });
});

it('starts the walk at the destination, not where he is', () => {
  expect(walkFromUrl({ lat: 35, lon: 135 }, { lat: 35.01, lon: 135.01 })).toContain('origin=35.000000,135.000000');
});

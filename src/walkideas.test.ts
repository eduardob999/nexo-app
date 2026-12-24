import { describe, expect, it, vi } from 'vitest';
import type { FetchLike } from './nearby';
import type { TodayInfo } from './strip';
import type { Card } from './types';
import { blur, CENTRES, forDay, heavyRain, ideasAround, ideasNear, keptIdeas, walkDay } from './walkideas';

const at = (hm: string, day = '2026-11-05') => new Date(`${day}T${hm}:00+09:00`); // a Thursday
const card = (over: Partial<Card>): Card => ({ id: 'x', status: 'open', for: 'you', title: 'x', ...over });
const trip = (day: string) => card({ type: 'TRIP', due: `${day}T10:00:00+09:00` });
const wx = (date: string, pop: number[] | null, text = 'rain'): TodayInfo => ({ weather: { days: [{ date, text, ...(pop ? { h: { pop } } : {}) }] } });
const wet = Array.from({ length: 24 }, () => 90);
const store = () => { const m = new Map<string, string>(); return { m, getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); } }; };
const park = (name: string, lat: number, lon: number) => ({ type: 'way', bounds: { minlat: lat - 0.001, maxlat: lat + 0.001, minlon: lon - 0.001, maxlon: lon + 0.001 }, tags: { leisure: 'park', name, wikidata: 'Q1' } });
const server = (els: unknown[]) => vi.fn<FetchLike>(async () => ({ ok: true, status: 200, json: async () => ({ elements: els }) }));

describe('walkDay', () => {
  it('is today when nothing takes him anywhere', () => {
    expect(walkDay([], null, at('10:00'))).toEqual({ day: '2026-11-05', label: 'today' });
  });
  it('is the next weekend day when there is a trip today, it is late, or something is about to start', () => {
    const sat = { day: '2026-11-07', label: 'Sat 7 Nov' };
    expect(walkDay([trip('2026-11-05')], null, at('10:00'))).toEqual(sat);
    expect(walkDay([], null, at('16:30'))).toEqual(sat);
    expect(walkDay([card({ due: '2026-11-05T11:00:00+09:00' })], null, at('10:00'))).toEqual(sat);
  });
  it('skips days with a trip and takes a holiday or a break', () => {
    expect(walkDay([trip('2026-11-05'), trip('2026-11-07')], null, at('10:00'))?.day).toBe('2026-11-08');
    expect(walkDay([trip('2026-11-05')], { nextFree: { start: '2026-11-06', name: 'x' } }, at('10:00'))?.day).toBe('2026-11-06');
    expect(walkDay([trip('2026-11-05')], { holidays: [{ date: '2026-11-06', name: 'x' }] }, at('10:00'))?.day).toBe('2026-11-06');
  });
  it('leaves out a day of heavy rain, and says nothing when no day is left', () => {
    expect(walkDay([], wx('2026-11-05', wet), at('10:00'))?.day).toBe('2026-11-07');
    const all = Array.from({ length: 15 }, (_, i) => trip(new Date(Date.UTC(2026, 10, 5 + i)).toISOString().slice(0, 10)));
    expect(walkDay(all, null, at('10:00'))).toBeNull();
  });
});

describe('heavyRain', () => {
  it('counts only the hours still ahead', () => {
    const morning = [...Array.from({ length: 10 }, () => 90), ...Array.from({ length: 14 }, () => 10)];
    expect(heavyRain(wx('2026-11-05', morning), '2026-11-05', 6)).toBe(true);
    expect(heavyRain(wx('2026-11-05', morning), '2026-11-05', 10)).toBe(false);
  });
  it('a warning is about today only, and no forecast is no reason to hide', () => {
    const info: TodayInfo = { alerts: [{ text: 'Heavy rain warning' }] };
    expect(heavyRain(info, '2026-11-05', 0, '2026-11-05')).toBe(true);
    expect(heavyRain(info, '2026-11-07', 0, '2026-11-05')).toBe(false);
    expect(heavyRain(null, '2026-11-05')).toBe(false);
    expect(heavyRain(wx('2026-11-05', null, 'thunderstorm'), '2026-11-05')).toBe(true);
  });
});

describe('ideasAround', () => {
  it('asks once, keeps the answer, and sends nothing but the fixed point', async () => {
    const s = store();
    const f = server([park('A', 34.89, 135.8), park('B', 34.88, 135.805)]);
    const [a, b] = await Promise.all([ideasAround('uji', f, s), ideasAround('uji', f, s)]);
    expect(a.map((w) => w.name).sort()).toEqual(['A', 'B']);
    expect(b).toEqual(a);
    await ideasAround('uji', f, s);
    expect(f).toHaveBeenCalledTimes(1);
    expect(decodeURIComponent(f.mock.calls[0]?.[1].body ?? '')).toContain(`${CENTRES.uji.at.lat.toFixed(6)},${CENTRES.uji.at.lon.toFixed(6)}`);
    expect(keptIdeas('uji', s, Date.now() + 31 * 86_400_000)).toBeNull();
    expect(keptIdeas('kyoto', s)).toBeNull();
  });
  it('a failure is not kept', async () => {
    const s = store();
    const down = vi.fn<FetchLike>(async () => ({ ok: false, status: 502, json: async () => ({}) }));
    await expect(ideasAround('kyoto', down, s)).rejects.toThrow();
    expect(s.m.size).toBe(0);
    expect((await ideasAround('kyoto', server([park('A', 34.99, 135.76)]), s)).length).toBe(1);
  });
  it('broken storage reads as empty', () => {
    const s = store(); s.setItem('nexo-walk-ideas', '{{');
    expect(keptIdeas('uji', s)).toBeNull();
  });
});

describe('ideasNear', () => {
  it('never sends where he is, only the block', async () => {
    const me = { lat: 35.012345, lon: 135.767891 };
    const f = server([park('A', 35.015, 135.77)]);
    const got = await ideasNear(me, f);
    const sent = decodeURIComponent(f.mock.calls[0]?.[1].body ?? '');
    expect(sent).toContain('35.012500,135.767500');
    expect(sent).not.toContain('35.0123');
    expect(sent).not.toContain('135.7678');
    expect(got[0]?.metres).toBeGreaterThan(300);
    expect(got[0]?.metres).toBeLessThan(400);
  });
  it('two people in one block send the same point', () => expect(blur({ lat: 35.0101, lon: 135.7651 })).toEqual(blur({ lat: 35.0149, lon: 135.7699 })));
});

it('forDay turns through the list and never shows more than three', () => {
  const walk = ['a', 'b', 'c', 'd', 'e'].map((name, i) => ({ name, what: 'Park', lat: 0, lon: 0, metres: i }));
  expect(forDay(walk, '2026-11-05')).toHaveLength(3);
  expect(forDay(walk, '2026-11-05')).not.toEqual(forDay(walk, '2026-11-06'));
  expect(forDay(walk.slice(0, 2), '2026-11-05')).toHaveLength(2);
});

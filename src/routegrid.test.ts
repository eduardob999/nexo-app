import { describe, expect, it } from 'vitest';
import { chipLabel, durationMin, lineColor, operatorOf, optionRows, routeColumns, routeKey, stepLines, transfers } from './tripOptions';
import { bringList, currentTrip } from './trips';
import type { Card, TrainOption } from './types';

const opt = (id: string, start: string, arrive: string, lines: string[], pick = false): TrainOption => ({ id, start, leave: start, arrive, pick,
  steps: lines.flatMap((line, i) => [...(i ? [{ kind: 'change' as const, at: 'X' }] : []), { kind: 'train' as const, line, board: start }]) });

describe('route grid (nmxnv0db5ok0)', () => {
  it('names operators from Japanese line names', () => {
    expect(operatorOf('京阪本線特急')).toBe('Keihan');
    expect(operatorOf('ＪＲ奈良線')).toBe('JR');
    expect(operatorOf('近鉄京都線急行')).toBe('Kintetsu');
  });
  it('tells a city bus from the subway and from the pass company (n-trip-buses)', () => {
    expect(['京都市営バス 37号系統', '京阪バス 6号系統', '京都市営烏丸線', 'Campus shuttle bus'].map(operatorOf)).toEqual(['Bus', 'Bus', 'Subway', 'Bus']);
    expect(['京都市営バス 37号系統', '京都市営烏丸線'].map(chipLabel)).toEqual(['Bus 37', '烏丸線']);
    const o: TrainOption = { start: '15:58', leave: '15:58', arrive: '17:24', steps: [
      { kind: 'train', line: '京都市営バス 37号系統', board: '16:47', alight: '17:20', from: '三条京阪前', to: '東高縄町', toward: '西賀茂車庫', note: 'via 北大路バスターミナル' },
      { kind: 'walk', from: '東高縄町', to: 'Hall', start: '17:22', end: '17:24', min: 2, txt: 'Walk to Hall' }] };
    const l = stepLines({ option: o, startLabel: 'Start', start: '15:58', arrive: '17:24', steps: o.steps ?? [] });
    expect([l[0]?.time, l[0]?.text, l[0]?.sub]).toEqual(['16:47', 'Bus 37 (京都市営バス) for 西賀茂車庫', 'at 三条京阪前 · arrives 17:20 at 東高縄町 · via 北大路バスターミナル']);
    expect(l.map((x) => x.label)).toEqual(['Board', 'Get off', 'Walk', 'Arrive']);
  });
  it('files itineraries into one column per operator family, each by start time', () => {
    const rows = optionRows([opt('k2', '16:00', '16:28', ['京阪宇治線', '京阪本線特急'], true), opt('j1', '15:55', '16:36', ['ＪＲ奈良線', '近鉄京都線']), opt('k1', '15:48', '16:16', ['京阪宇治線', '京阪本線特急'])]);
    const cols = routeColumns(rows);
    expect(cols.map((c) => c.key)).toEqual(['Keihan', 'JR + Kintetsu']);
    expect(cols[0]!.rows.map((r) => r.oid)).toEqual(['k1', 'k2']);
    expect(cols[0]!.fastest).toBe(28);
  });
  it('counts duration across midnight and transfers', () => {
    expect(durationMin({ start: '23:50', leave: '23:50', arrive: '00:20' })).toBe(30);
    expect(transfers(opt('a', '10:00', '11:00', ['ＪＲ奈良線', '京阪本線']))).toBe(1);
    expect(routeKey({ leave: '1', arrive: '2', txt: 'ＪＲ奈良線, change at 東福寺, 京阪本線準急' })).toBe('JR + Keihan');
  });
});

describe('the trip at the top of Today', () => {
  const now = new Date('2026-12-18T15:00:00+09:00');
  const trip = (id: string, due: string, extra: Partial<Card> = {}): Card => ({ id, status: 'open', for: 'you', type: 'TRIP', trip: true, due, ...extra });
  it('stays up until the trip is marked done (trip-class-1222)', () => {
    const c = trip('a', '2026-12-18T16:12:00+09:00', { plan: { back: { arrive: '19:42' } } });
    expect(currentTrip([c, trip('b', '2026-12-20T10:00:00+09:00')], now)?.id).toBe('a');
    expect(currentTrip([c], new Date('2026-12-18T20:30:00+09:00'))?.id).toBe('a');
    expect(currentTrip([c], new Date('2026-12-19T09:00:00+09:00'))?.id).toBe('a');
    expect(currentTrip([{ ...c, status: 'done' }], now)).toBeUndefined();
  });
  it('reads a plain-string bring list (nmxnv2vs3om8)', () => {
    expect(bringList({ id: 'x', status: 'open', for: 'you', bring: ['Seal' as never, { t: 'ID', got: true }] })).toEqual([{ t: 'Seal', got: false }, { t: 'ID', got: true }]);
  });
});

it('white text reads on the colour of every line', () => {
  const lum = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)).reduce((n, c, i) => n + c * [0.2126, 0.7152, 0.0722][i]!, 0);
  for (const line of ['JR奈良線', '京阪宇治線', '京阪本線', 'JR京都線', '近鉄京都線', '阪急京都線', '京都市営烏丸線', '叡山本線', '嵐電', '京都市営バス 37号系統', 'other']) expect(1.05 / (lum(lineColor(line)) + 0.05), line).toBeGreaterThanOrEqual(4.5);
});

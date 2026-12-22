import { describe, expect, it } from 'vitest';
import { durationMin, operatorOf, optionRows, routeColumns, routeKey, transfers } from './tripOptions';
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

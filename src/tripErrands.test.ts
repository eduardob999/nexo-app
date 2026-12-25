import { describe, expect, it } from 'vitest';
import { errandFit, errandNote, errandOf, roomFor } from './tripErrands';
import type { Card, PlanSide, TrainOption, TripStep } from './types';

const ride = (from: string, to: string, board: string, alight: string): TripStep => ({ kind: 'train', from, to, board, alight });
const o = (id: string, start: string, arrive: string, ...steps: TripStep[]): TrainOption => ({ id, start, leave: start, arrive, steps });
const side: PlanSide = { options: [
  o('a', '18:00', '19:00', ride('北町', '南町', '18:18', '18:50')),
  o('b', '18:15', '19:10', ride('北町', '南町', '18:33', '19:05')),
  o('c', '18:10', '19:00', ride('中町(京都府)', '南町', '18:20', '18:50')),
  o('d', '18:20', '19:20', ride('中町', '北町駅', '18:22', '18:30'), ride('北町', '南町', '18:34', '19:15')),
] };
const card = (x: Partial<Card>): Card => ({ id: 'e', title: 'Buy a ticket', status: 'open', due: '2026-11-10T18:15:00+09:00', place: '北町駅, Kyoto', ...x } as Card);
const due = '2026-11-10T11:00:00+09:00';
const at = (n: number) => side.options![n]!;

describe('an errand at a station of the trip', () => {
  const e = errandOf(side, due, 't', [card({})])!;
  it('is found by its place, day and hour', () => {
    expect([e.station, e.at, e.need]).toEqual(['北町', 1095, 10]);
    for (const x of [{ due: '2026-11-11T18:15:00+09:00' }, { due: '2026-11-10T12:00:00+09:00' }, { due: '2026-11-10' }, { place: '北町通 12, Kyoto' }, { place: '' }, { status: 'done' as const }, { type: 'INFO' }]) expect(errandOf(side, due, 't', [card(x)])).toBeUndefined();
    expect(errandOf(null, due, 't', [card({})])).toBeUndefined();
    expect(errandOf(side, due, 'e', [card({})])).toBeUndefined();
  });
  it('tells which journeys leave time for it', () => {
    expect([0, 1, 2, 3].map((n) => errandNote(at(n), e))).toEqual(['Only 3 min at 北町', '', 'Skips 北町', 'Only 4 min at 北町']);
    expect(errandNote(at(0), { ...e, at: 1100 })).toBe('Too early for 18:20');
    expect(roomFor(at(0), { ...e, station: '南町' })).toBe(Infinity);
  });
  it('uses the end time of the card when it has one', () => {
    expect(errandOf(side, due, 't', [card({ dueEnd: '18:45' })])!.need).toBe(30);
  });
  it('offers the first that fits and when to set off for it', () => {
    const f = errandFit(side, e)!;
    expect([f.option.id, f.board, f.leave]).toEqual(['b', '18:33', '17:57']);
    expect(errandFit(side, { ...e, need: 60 })).toBeUndefined();
  });
});

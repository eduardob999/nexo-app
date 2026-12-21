import { describe, expect, it } from 'vitest';
import { carryPosition, positions, SEASON1_START, seasonOf, weekStart, WEEK } from './cycles';
import { DAY, dayKey } from './time';

const jst = (iso: string) => Date.parse(`${iso}+09:00`);

describe('weeks', () => {
  it('start on Monday 00:00 JST', () => {
    expect(dayKey(weekStart(jst('2027-02-03T15:00:00')))).toBe('2027-02-01');
    expect(weekStart(jst('2027-02-01T00:00:00'))).toBe(SEASON1_START);
    expect(weekStart(jst('2027-02-07T23:59:59'))).toBe(SEASON1_START);
    expect(weekStart(jst('2027-02-08T00:00:00'))).toBe(SEASON1_START + WEEK);
  });
  it('use JST, not UTC, for the boundary', () => {
    // Sunday 23:30 UTC is already Monday 08:30 JST
    expect(weekStart(Date.parse('2027-02-07T23:30:00Z'))).toBe(SEASON1_START + WEEK);
  });
});

describe('seasons', () => {
  it('season 1 starts 2027-02-01 and has 13 weeks', () => {
    const a = seasonOf(jst('2027-02-01T00:00:00'));
    expect(a).toMatchObject({ number: 1, weekOfSeason: 1, start: SEASON1_START });
    expect(a.end - a.start).toBe(13 * WEEK);
    expect(seasonOf(jst('2027-05-02T23:59:59')).weekOfSeason).toBe(13);
    const next = seasonOf(jst('2027-05-03T00:00:00'));
    expect(next).toMatchObject({ number: 2, weekOfSeason: 1 });
    expect(next.start).toBe(a.end);
  });
  it('is anchored back in 13-week blocks before season 1', () => {
    const s = seasonOf(jst('2027-01-31T12:00:00'));
    expect(s).toMatchObject({ number: 0, weekOfSeason: 13, end: SEASON1_START });
    expect(s.start).toBe(SEASON1_START - 13 * WEEK);
    expect(seasonOf(SEASON1_START - 13 * WEEK - DAY).number).toBe(-1);
  });
  it('week bounds are consistent', () => {
    const s = seasonOf(jst('2026-12-21T10:00:00'));
    expect(s.weekEnd - s.weekStart).toBe(WEEK);
    expect(s.weekStart).toBe(weekStart(jst('2026-12-21T10:00:00')));
    expect(s.weekOfSeason).toBeGreaterThanOrEqual(1);
    expect(s.weekOfSeason).toBeLessThanOrEqual(13);
  });
});

describe('carry-over', () => {
  it('carries half of the previous position', () => {
    expect(carryPosition(10, 4)).toBe(9);
    expect(carryPosition(0, 4)).toBe(4);
  });
  it('a steady gap g settles at 2g', () => {
    const p = positions(Array(30).fill(3));
    expect(p[0]).toBe(3);
    expect(p[29]).toBeCloseTo(6, 6);
  });
  it('a one-off gap halves each week', () => {
    expect(positions([8, 0, 0, 0])).toEqual([8, 4, 2, 1]);
  });
});

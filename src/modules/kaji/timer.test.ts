import { describe, expect, it } from 'vitest';
import { clockText, elapsedMin, endAt, forgottenAfter, pauseTimer, recentAnswers, resumeTimer, spanText } from './timer';
import type { LogEvent } from './model';

const ev = (m: number, at: number): LogEvent => ({ id: String(at), taskId: 't', uid: 'a', kind: 'done', at, minutes: m, planned: true });

describe('timer', () => {
  it('rounds to whole minutes, at least one', () => {
    expect(elapsedMin(0, 20_000)).toBe(1);
    expect(elapsedMin(0, 14 * 60_000 + 40_000)).toBe(15);
  });
  it('shows m:ss and h:mm:ss', () => {
    expect(clockText(65_000)).toBe('1:05');
    expect(clockText(3_725_000)).toBe('1:02:05');
    expect(clockText(-5)).toBe('0:00');
  });
  it('offers the planned length and the last distinct durations, nearest first', () => {
    expect(recentAnswers([ev(20, 1), ev(25, 2), ev(20, 3), ev(10, 4)], 't', 20)).toEqual([20, 25, 10]);
    expect(recentAnswers([], 't', 15)).toEqual([15]);
  });
  it('says a length in words', () => {
    expect([1, 60, 125, 1440, 1570, 3000].map(spanText)).toEqual(['1 min', '1 h', '2 h 5 min', '1 day', '1 day 2 h', '2 days 2 h']);
  });
  it('takes a timer as forgotten past three times the usual length, never under an hour', () => {
    expect(forgottenAfter([], 't', 5)).toBe(60);
    expect(forgottenAfter([], 't', 45)).toBe(135);
    expect(forgottenAfter([ev(60, 1), ev(70, 2), ev(65, 3)], 't', 45)).toBe(195);      // it really takes longer than planned
    expect(forgottenAfter([ev(20, 1), ev(1440, 2), ev(25, 3)], 't', 20)).toBe(75);     // a day logged by mistake does not raise it
    expect(forgottenAfter([], 'custom', null)).toBe(240);                              // a one-off has no usual length
  });
  it('a pause freezes the clock and the break is not counted after resuming', () => {
    const r = { taskId: 't', start: 1_000 };
    const p = pauseTimer(r, 61_000);
    expect(endAt(p, 999_999)).toBe(61_000);
    expect(pauseTimer(p, 90_000)).toBe(p);
    const back = resumeTimer(p, 361_000);
    expect(back.pausedAt).toBeUndefined();
    expect(endAt(back, 361_000) - back.start).toBe(60_000);
    expect(resumeTimer(r, 5)).toBe(r);
  });
});

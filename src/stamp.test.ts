import { describe, expect, it } from 'vitest';
import { stamp } from './stamp';

describe('stamp', () => {
  const now = new Date(2026, 4, 20, 9, 0);
  const at = (...a: [number, number, number, number, number]) => stamp(new Date(...a).toISOString(), now);
  it('names today, uses the weekday for the last six days, and the date before that', () => {
    expect(at(2026, 4, 20, 8, 5)).toBe('Today 08:05');
    expect(at(2026, 4, 19, 23, 50)).toBe('Tue 23:50');
    expect(at(2026, 4, 14, 14, 40)).toBe('Thu 14:40');
    expect(at(2026, 4, 13, 14, 40)).toBe('Wed 13 May 14:40');
    expect(at(2025, 11, 31, 0, 0)).toBe('Wed 31 Dec 2025 00:00');
    expect(stamp('not a date', now)).toBe('');
  });
});

import { describe, expect, it } from 'vitest';
import { joinedDue } from './joindue';

describe('the date of joined cards', () => {
  it('keeps the hour when one of the cards of that day has one', () => {
    expect(joinedDue(['2026-12-31', '2026-12-31T10:00:00+09:00'])).toBe('2026-12-31T10:00:00+09:00');
  });
  it('is the earliest day, and the earliest hour on it', () => {
    expect(joinedDue(['2027-01-02T08:00', '2027-01-01', undefined, null])).toBe('2027-01-01');
    expect(joinedDue(['2027-01-01T15:00', '2027-01-01T09:00', '2027-01-01'])).toBe('2027-01-01T09:00');
    expect(joinedDue([null, undefined])).toBeUndefined();
  });
});

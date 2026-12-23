import { describe, expect, it } from 'vitest';
import { atTime, laterChoices, localDue, onDay } from './later';

const now = new Date(2026, 11, 23, 14, 30);   // a Wednesday, local time
const OK = /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2})?([+-]\d{2}:\d{2}|Z)?)?$/;   // what the sync accepts (ISO_DUE)
const by = (due: string | null, at = now) => Object.fromEntries(laterChoices(due, at).map((c) => [c.id, c.due]));

describe('moving a card', () => {
  it('writes only dates the sync accepts', () => {
    for (const due of [null, '2026-12-23', atTime(now, 9), '2026-12-30T10:00:00Z']) for (const c of laterChoices(due, now)) expect(c.due).toMatch(OK);
  });
  it('offers tonight, tomorrow and Monday, keeping the clock time', () => {
    const c = by(atTime(now, 9, 15));
    expect(c['tonight']).toBe(atTime(now, 20));
    expect(c['tomorrow']).toBe(atTime(new Date(2026, 11, 24), 9, 15));
    expect(c['nextweek']).toBe(atTime(new Date(2026, 11, 28), 9, 15));
    expect(c['dayon']).toBeUndefined();
  });
  it('keeps a date without a time as a date', () => {
    expect(by('2026-12-23')).toMatchObject({ tomorrow: '2026-12-24', nextweek: '2026-12-28' });
    expect(by(null)['tomorrow']).toBe('2026-12-24');
  });
  it('counts one day from the card for one that is ahead', () => { expect(by('2026-12-30')['dayon']).toBe('2026-12-31'); });
  it('drops tonight when the night is over, and moves it to 22:00 in the evening', () => {
    expect(by(null, new Date(2026, 11, 23, 22, 10))['tonight']).toBeUndefined();
    expect(by(null, new Date(2026, 11, 23, 19, 30))['tonight']).toBe(atTime(now, 22));
  });
  it('from a Monday, next week is the following one', () => { expect(by(null, new Date(2026, 11, 28, 9))['nextweek']).toBe('2027-01-04'); });
  it('never offers the date it already has', () => {
    expect(Object.values(by('2026-12-24'))).not.toContain('2026-12-24');
  });
  it('reads a stored offset in local time', () => {
    const d = new Date('2026-12-30T10:00:00Z');
    expect(localDue('2026-12-30T10:00:00Z')).toBe(atTime(d, d.getHours(), 0));
    expect(localDue('rubbish and more')).toBeNull();
    expect(onDay('2026-12-23', '2026-12-25')).toBe('2026-12-25');
  });
});

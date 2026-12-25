import { describe, expect, it } from 'vitest';
import { spokenCard } from './spoken';

const now = '2026-12-25T05:45:00+09:00';
const read = (text: string) => { const c = spokenCard({ text, now }); return [c.title, c.due?.slice(0, 10) ?? null, c.time, c.dueEnd]; };

describe('what is said and never typed', () => {
  it('reads the ways of saying an hour', () => {
    expect(read('Call the bank at half past two.')).toEqual(['Call the bank', '2026-12-25', '14:30', null]);
    expect(read('Quarter to nine tomorrow, take the shuttle.')).toEqual(['Take the shuttle', '2026-12-26', '08:45', null]);
    expect(read('Recuérdame mañana a las cinco y media comprar leche.')).toEqual(['Comprar leche', '2026-12-26', '17:30', null]);
    expect(read('Next Friday from three to five, meeting with the office.')).toEqual(['Meeting with the office', '2027-01-01', '15:00', '17:00']);
    expect(read('Dinner tomorrow evening at eight with Marta.')).toEqual(['Dinner with Marta', '2026-12-26', '20:00', null]);
  });
  it('reads a time from now', () => {
    expect(read('Remind me in two hours to take the bread out.')).toEqual(['Take the bread out', '2026-12-25', '07:45', null]);
    expect(read('30分後に洗濯物を干す。')).toEqual(['洗濯物を干す', '2026-12-25', '06:15', null]);
    expect(spokenCard({ text: 'In two hours take the bread out.', now: '2026-12-25T23:30:00+09:00' }).due).toBe('2026-12-26T01:30:00+09:00');
  });
  it('reads a day of the month in words', () => {
    expect(read('Pay the gas bill before the fifth of January.')[1]).toBe('2027-01-05');
    expect(read('January twenty-first, visa papers.')).toEqual(['Visa papers', '2027-01-21', null, null]);
    expect(read('Pagar el gas antes del cinco de enero.')[1]).toBe('2027-01-05');
  });
  it('leaves counts alone and keeps his words', () => {
    expect(read('We need from three to five people for the trial.')).toEqual(['We need from three to five people for the trial', null, null, null]);
    expect(read('Two of my five reports are in January.')[1]).toBeNull();
    const c = spokenCard({ text: 'I have to go to the city office this Saturday morning, it is urgent.', now });
    expect([c.title, c.prio, c.text]).toEqual(['Go to the city office', 'high', 'I have to go to the city office this Saturday morning, it is urgent.']);
  });
});

describe('a day of the month said as a word', () => {
  it.each([
    ['pay the bill on the first at nine', 'Pay the bill', '2027-01-01', '09:00'],
    ['return the books by the twenty-eighth', 'Return the books', '2026-12-28', null],
    ['call the shop on the third', 'Call the shop', '2027-01-03', null],
    ['llamar el primero de enero', 'Llamar', '2027-01-01', null],
  ])('%s', (t, title, date, time) => { expect(read(t).slice(0, 3)).toEqual([title, date, time]); });
  it.each(['it worked on the first try', 'answer on the second page', 'take the third one'])('%s is no day', (t) => { expect(read(t)[1]).toBeNull(); });
});

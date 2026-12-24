import { describe, expect, it } from 'vitest';
import { clashes, compose, endAfter, knownPlaces, lengthOf, turnOff } from './addmodel';
import { dayChoices, dayLabel } from './AddChips';
import type { Card } from './types';

// Mon 2 Nov 2026, noon in Japan. The clash check counts days in Japan whatever zone the phone is in.
const now = new Date('2026-11-02T12:00:00+09:00');
const c = (text: string, more = {}) => compose({ text, now, ...more }).card;
const jst = (day: string, t: string) => `${day}T${t}:00+09:00`;
const card = (title: string, due: string, more: Partial<Card> = {}): Card => ({ id: title, status: 'open', for: 'you', title, due, ...more });

describe('compose', () => {
  it('keeps his words whole and takes the pieces out of the title', () => {
    expect(c('Talk at Room 2 friday 3 to 4pm')).toMatchObject({ title: 'Talk', text: 'Talk at Room 2 friday 3 to 4pm', dueEnd: '16:00', place: 'Room 2', prio: 'normal', who: 'nexo' });
  });
  it('lets a chip win over the words', () => {
    const r = c('Talk friday 3 to 4pm !1', { hand: { date: '2026-11-10', time: '10:00', prio: 'low', place: 'Hall' } });
    expect(r).toMatchObject({ date: '2026-11-10', time: '10:00', dueEnd: null, prio: 'low', place: 'Hall', title: 'Talk' });
  });
  it('keeps the read end when the start is the one that was read', () => {
    expect(c('Talk 3 to 4pm', { hand: { date: '2026-11-10', time: '15:00' } }).dueEnd).toBe('16:00');
    expect(c('Talk 3 to 4pm', { hand: { time: '15:00', end: null } }).dueEnd).toBeNull();
    expect(c('Talk', { hand: { end: '15:00' } }).dueEnd).toBeNull();
  });
  it('uses the day it was opened on unless a day is said or taken off', () => {
    expect(c('Talk 3pm', { day: '2026-11-20' })).toMatchObject({ date: '2026-11-20', who: 'you' });
    expect(c('Talk 9:00', { day: '2026-11-20' }).due?.slice(0, 16)).toBe('2026-11-20T09:00');
    expect(c('Talk friday', { day: '2026-11-20' }).date).toBe('2026-11-06');
    expect(c('Talk', { day: '2026-11-20', hand: { date: null } }).due).toBeNull();
  });
  it('gives a card to Nexo when the words do, unless he chose', () => {
    expect(c('Find a hotel for nexo', { day: '2026-11-20' })).toMatchObject({ who: 'nexo', title: 'Find a hotel' });
    expect(c('Find a hotel for nexo', { hand: { who: 'you' } }).who).toBe('you');
  });
});

describe('turning chips off', () => {
  it('gives back the words of every kind the chip stands for', () => {
    const text = 'Nap 3pm for 45 min';
    const { parsed } = compose({ text, now });
    const off = turnOff(['time', 'dur'], text, parsed, []);
    expect(compose({ text, now, off }).card).toMatchObject({ title: text, due: null, dueEnd: null });
  });
});

describe('lengths', () => {
  it('go round midnight', () => { expect(endAfter('23:30', 60)).toBe('00:30'); expect(lengthOf('23:30', '00:30')).toBe(60); });
});

describe('clashes', () => {
  const day = '2026-11-06';
  const talk = card('Seminar', jst(day, '15:00'), { type: 'MEETING', dueEnd: '16:00', place: 'North hall' });
  const at = (from: string, to: string | null, place: string | null = null) => ({ due: jst(day, from), dueEnd: to, place });
  it('says what it overlaps, whichever starts first', () => {
    expect(clashes(at('15:30', '16:30'), [talk], now)).toEqual(['Overlaps Seminar, until 16:00']);
    expect(clashes(at('14:30', '15:30'), [talk], now)).toEqual(['Seminar starts at 15:00, before this ends']);
    expect(clashes(at('15:10', null), [talk], now)).toEqual(['Overlaps Seminar, until 16:00']);
  });
  it('warns when the next place leaves no time', () => {
    expect(clashes(at('16:10', '17:00', 'South hall'), [talk], now)[0]).toContain('10 min after Seminar ends, in another place');
    expect(clashes(at('14:00', '14:50', 'South hall'), [talk], now)).toEqual(['Seminar is at 15:00, in another place']);
  });
  it('is silent on a free hour, a day with no hour, another day, and for clashes that were already there', () => {
    expect(clashes(at('17:00', '18:00'), [talk], now)).toEqual([]);
    expect(clashes({ due: day, dueEnd: null, place: null }, [talk], now)).toEqual([]);
    const other = card('Lecture', jst(day, '15:30'), { type: 'CLASS', dueEnd: '17:00' });
    expect(clashes(at('18:00', '19:00'), [talk, other], now)).toEqual([]);
  });
});

describe('places', () => {
  it('come from his cards, most used first, without links and "Online"', () => {
    const p = (place: string, i: number) => card(`x${i}`, '2026-11-06', { place });
    expect(knownPlaces([p('B', 1), p('A', 2), p('A', 3), p('Online (Zoom)', 4), p('https://x.org', 5), p('Anywhere', 6)])).toEqual(['A', 'B']);
  });
});

describe('days offered', () => {
  it('are each once and in order', () => {
    const l = new Date(2026, 10, 2, 12);
    expect(dayChoices(l).map((d) => d.label)).toEqual(['Today', 'Tomorrow', 'Sat 7 Nov', 'Mon 9 Nov']);
    expect(dayLabel('2027-01-12', l)).toBe('Tue 12 Jan 2027');
    for (let i = 0; i < 7; i += 1) { const d = dayChoices(new Date(2026, 10, 2 + i, 12)).map((x) => x.day); expect([...d].sort()).toEqual(d); expect(new Set(d).size).toBe(d.length); }
  });
});

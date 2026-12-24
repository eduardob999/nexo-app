import { describe, expect, it } from 'vitest';
import { dayAhead } from './dayahead';
import type { TodayInfo } from './strip';
import type { Card } from './types';

const on = (hm: string, day = '2026-11-05') => `${day}T${hm}:00+09:00`;
const at = (hm: string) => new Date(on(hm));
const card = (id: string, over: Partial<Card>): Card => ({ id, title: id, status: 'open', for: 'you', type: 'TASK', ...over });
const info = (pop: (h: number) => number, feels = (_h: number) => 12): TodayInfo => ({ weather: { days: [
  { date: '2026-11-05', sunset: '16:58', sunrise: '06:30', h: { pop: Array.from({ length: 24 }, (_, h) => pop(h)), feels: Array.from({ length: 24 }, (_, h) => feels(h)) } },
] } });
const trip = card('class', { type: 'TRIP', due: on('13:00'), plan: { out: { leave: '13:00', arrive: '13:50' }, back: { leave: '17:30', arrive: '18:20' } } });

describe('dayAhead', () => {
  it('names the rain on the way home and the dark', () => {
    const a = dayAhead([trip], info((h) => (h >= 17 && h < 19 ? 80 : 0), (h) => (h < 16 ? 12 : 6)), at('12:00'));
    expect(a.events.map((e) => [e.time, e.kind])).toEqual([['13:00', 'leave'], ['17:30', 'back']]);
    expect(a.lines.map((l) => l.tone)).toEqual(['rain', 'dark', 'cold']);
    expect(a.lines[0]!.text).toBe('Rain on your way home at 17:30. Take the umbrella.');
    expect(a.lines[1]!.text).toBe('Home at 18:20, after dark (sunset 16:58).');
    expect(a.lines[2]!.text).toBe('Feels 6° on the way back, 6° colder than at 13:00.');
  });
  it('says the day stays dry and drops what is over', () => {
    const a = dayAhead([card('a', { due: on('09:00') }), card('b', { due: on('15:00') }), card('done', { due: on('16:00'), status: 'done' })], info(() => 0), at('12:00'));
    expect(a.events.map((e) => e.id)).toEqual(['b']);
    expect(a.lines).toEqual([{ tone: 'ok', text: 'No rain for the rest of the day.' }]);
  });
  it('turns to tomorrow late in the evening with nothing left', () => {
    const a = dayAhead([card('t', { due: on('10:00', '2026-11-06') })], null, at('22:00'));
    expect([a.tomorrow, a.day, a.now, a.events.length]).toEqual([true, '2026-11-06', null, 1]);
    expect(a.from).toBeLessThanOrEqual(6 * 60);
  });
});

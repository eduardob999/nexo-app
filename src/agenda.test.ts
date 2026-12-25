import { describe, expect, it } from 'vitest';
import { addDays, bookedOf, buildAgenda, daysBetween, freeText, gapDates, itemOf, probe, weekOf, when, type DaySection, type GapSection } from './agenda';
import { agendaCards } from './preview/agendaFixture';
import type { Card } from './types';

const NOW = new Date('2026-12-24T09:40:00+09:00');
let n = 0;
const c = (title: string, due?: string, more: Partial<Card> = {}): Card => ({ id: `c${n++}`, status: 'open', for: 'you', type: 'TASK', title, ...(due ? { due } : {}), ...more });
const jst = (day: string, t: string) => `${day}T${t}:00+09:00`;
const days = (a: ReturnType<typeof buildAgenda>) => a.sections.filter((s): s is DaySection => s.type === 'day');
const gaps = (a: ReturnType<typeof buildAgenda>) => a.sections.filter((s): s is GapSection => s.type === 'gap');
const clash = (...cards: Card[]) => days(buildAgenda(cards, NOW)).flatMap((d) => d.timed).map((i) => i.clash);

describe('days', () => {
  it('counts over month and year ends and a leap day', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(daysBetween('2026-12-24', '2027-01-04')).toBe(11);
    expect(weekOf('2027-01-01')).toBe('2026-12-28');
    expect(weekOf('2026-12-27')).toBe('2026-12-21');
    expect(weekOf('2026-12-28')).toBe('2026-12-28');
  });
  it('reads a due in Japan, whatever offset it was stored with', () => {
    expect(when('2026-12-31T15:30:00Z')).toEqual({ day: '2027-01-01', min: 30 });
    expect(when('2026-12-31T23:59:00+09:00')).toEqual({ day: '2026-12-31', min: 1439 });
    expect(when('2026-12-25T11:44')).toEqual({ day: '2026-12-25', min: 704 });
    expect(when('2027-01-01T00:00:00+09:00')).toEqual({ day: '2027-01-01', min: null });
    expect(when('2026-12-25')).toEqual({ day: '2026-12-25', min: null });
    for (const bad of ['', null, undefined, 'soon', '2026-13-45', 'not a date at all']) expect(when(bad)).toBeNull();
  });
  it('takes today from Japan, also just after midnight there', () => {
    expect(buildAgenda([], new Date('2026-12-31T15:00:00Z')).today).toBe('2027-01-01');
    expect(buildAgenda([], new Date('2026-12-31T14:59:59Z')).today).toBe('2026-12-31');
  });
});

describe('sections', () => {
  it('always has today, and folds empty stretches', () => {
    const a = buildAgenda([c('x', '2026-12-31'), c('y', '2027-01-02')], NOW);
    expect(days(a).map((d) => d.day)).toEqual(['2026-12-24', '2026-12-31', '2027-01-02']);
    expect(gaps(a).map((g) => [gapDates(g), freeText(g, a.today)])).toEqual([
      ['25 to 30 Dec', 'Free until Thu 31 Dec'], ['Fri 1 Jan', 'Free until Sat 2 Jan'], ['', 'Nothing after Sat 2 Jan'],
    ]);
  });
  it('names the weekday alone only when it can mean one day', () => {
    const a = buildAgenda([c('x', '2026-12-30')], NOW);
    expect(freeText(gaps(a)[0] as GapSection, a.today)).toBe('Free until Wed');
    const b = buildAgenda([c('x', '2027-01-10')], NOW);
    expect(gapDates(gaps(b)[0] as GapSection)).toBe('25 Dec to 9 Jan');
  });
  it('puts untimed things apart and timed ones in order', () => {
    const a = buildAgenda([c('late', jst('2026-12-24', '20:00')), c('b any', '2026-12-24'), c('early', jst('2026-12-24', '08:00')), c('sheet', '2026-12-24', { type: 'ASSIGNMENT' }), c('Holiday', jst('2026-12-24', '00:00'), { type: 'HOLIDAY' })], NOW);
    const d = days(a)[0] as DaySection;
    expect(d.untimed.map((i) => [i.card.title, i.kind])).toEqual([['Holiday', 'notice'], ['sheet', 'due'], ['b any', 'any']]);
    expect(d.timed.map((i) => i.card.title)).toEqual(['early', 'late']);
  });
  it('keeps what is late, past news and undated cards apart from the days', () => {
    const a = buildAgenda([c('late', '2026-12-20'), c('later', '2026-12-22'), c('news', '2026-12-21', { type: 'INFO' }), c('none'), c('broken', 'soon')], NOW);
    expect(a.overdue.map((i) => i.card.title)).toEqual(['late', 'later']);
    expect(a.passed.map((i) => i.card.title)).toEqual(['news']);
    expect(a.undated.map((x) => x.title)).toEqual(['none', 'broken']);
    expect(days(a)).toHaveLength(1);
  });
  it('a break under way is on today, and later days say it is on', () => {
    const br = c('Break', '2026-12-22', { type: 'HOLIDAY', dueEnd: '2027-01-03' });
    const a = buildAgenda([br, c('x', '2026-12-30'), c('y', '2027-01-04')], NOW);
    expect((days(a)[0] as DaySection).untimed[0]?.until).toBe('2027-01-03');
    expect(days(a).map((d) => d.during.length)).toEqual([0, 1, 0]);
    expect(a.passed).toEqual([]);
  });
  it('a tapped empty day gets its own section and splits the stretch', () => {
    const a = buildAgenda([c('x', '2026-12-31')], NOW, '2026-12-28');
    expect(days(a).map((d) => d.day)).toContain('2026-12-28');
    expect(gaps(a).slice(0, 2).map(gapDates)).toEqual(['25 to 27 Dec', '29 to 30 Dec']);
    expect(gaps(a).slice(0, 2).map((g) => freeText(g, a.today))).toEqual(['Free until Thu 31 Dec', 'Free until Thu 31 Dec']);
    const far = buildAgenda([], NOW, '2026-12-28');
    expect(freeText(gaps(far)[0] as GapSection, far.today)).toBe('Free');
    expect(days(buildAgenda([], NOW, '2026-12-20'))).toHaveLength(1);
  });
  it('shows his cards and every trip, not Nexo’s lane, done or deleted ones', () => {
    const a = buildAgenda([c('nexo', '2026-12-25', { for: 'nexo' }), c('trip', '2026-12-25', { for: 'nexo', type: 'TRIP' }), c('done', '2026-12-25', { status: 'done' }), c('gone', '2026-12-25', { deleted: true })], NOW);
    expect(days(a)[1]?.untimed.map((i) => i.card.title)).toEqual(['trip']);
  });
  it('marks days, deadlines apart', () => {
    const a = buildAgenda([c('x', '2026-12-25'), c('y', jst('2026-12-25', '12:00'), { type: 'ASSIGNMENT' })], NOW);
    expect(a.marks.get('2026-12-25')).toEqual({ n: 2, due: true });
  });
  it('loses no open card of his', () => {
    const cards = agendaCards('full');
    const a = buildAgenda(cards, NOW);
    const seen = [...a.overdue, ...a.passed, ...days(a).flatMap((d) => [...d.untimed, ...d.timed])].map((i) => i.card.id).concat(a.undated.map((x) => x.id));
    expect(new Set(seen).size).toBe(cards.length);
    expect(seen).toHaveLength(cards.length);
  });
});

describe('trips', () => {
  const plan = { out: { leave: '16:20', arrive: '17:10' }, back: { leave: '23:30', arrive: '00:20' } };
  it('starts when he leaves, and a return after midnight stays after the way out', () => {
    const i = itemOf(c('t', jst('2026-12-24', '16:30'), { type: 'TRIP', plan }));
    expect(i).toMatchObject({ kind: 'trip', start: 980, trip: { arrive: 1030, backLeave: 1410, backArrive: 1460 } });
  });
  it('uses the route he chose', () => {
    const i = itemOf(c('t', jst('2026-12-24', '16:20'), { type: 'TRIP', plan: { out: { selected: 'b', options: [{ id: 'a', leave: '16:20', arrive: '17:10', pick: true }, { id: 'b', start: '15:50', leave: '16:00', arrive: '16:50' }] } } }));
    expect(i).toMatchObject({ start: 950, trip: { arrive: 1010 } });
  });
  it('moved to another hour, stands at that hour and names the time the plan was for', () => {
    const i = itemOf(c('t', jst('2026-12-24', '20:00'), { type: 'TRIP', plan }));
    expect(i).toMatchObject({ kind: 'trip', start: 1200, planned: 980 });
    expect(i?.trip).toBeUndefined();
  });
  it('moved to another day at the same hour, keeps its plan', () => {
    expect(itemOf(c('t', jst('2026-12-26', '16:20'), { type: 'TRIP', plan }))).toMatchObject({ start: 980, trip: { arrive: 1030 } });
  });
  it('with only a date is any time that day', () => {
    expect(itemOf(c('t', '2026-12-24', { type: 'TRIP' }))).toMatchObject({ kind: 'any', start: null });
  });
});

describe('clashes', () => {
  const D = '2026-12-25';
  const seminar = c('Seminar', jst(D, '13:00'), { dueEnd: '14:30', place: 'North campus, Building 3' });
  it('says an overlap, once, on the later one', () => {
    expect(clash(seminar, c('Class', jst(D, '14:00'), { dueEnd: '15:00' }))).toEqual([undefined, 'Overlaps Seminar, until 14:30']);
    expect(clash(c('Class', jst(D, '14:00'), { type: 'CLASS' }), c('Call', jst(D, '14:00'), { type: 'CALL' })).filter(Boolean)).toHaveLength(1);
  });
  it('an errand counts only when it is in another place', () => {
    expect(clash(seminar, c('Bank', jst(D, '14:00'), { place: 'Bank, Mill Street' }))[1]).toBe('Overlaps Seminar, until 14:30');
    for (const place of [undefined, 'Anywhere', 'Online (Zoom)', 'North campus, room 2']) expect(clash(seminar, c('Note', jst(D, '14:00'), place ? { place } : {}))[1]).toBeUndefined();
  });
  it('a short gap is said only between two different places', () => {
    expect(clash(seminar, c('Bank', jst(D, '14:45'), { place: 'Bank' }))[1]).toBe('15 min after Seminar ends, in another place');
    expect(clash(seminar, c('Bank', jst(D, '14:30'), { place: 'Bank' }))[1]).toBe('Starts as Seminar ends, in another place');
    expect(clash(seminar, c('Bank', jst(D, '15:01'), { place: 'Bank' }))[1]).toBeUndefined();
    expect(clash(seminar, c('Next', jst(D, '14:35'), { place: 'North campus, Building 5' }))[1]).toBeUndefined();
  });
  it('nothing is guessed when no end is known, for a deadline or for news over days', () => {
    expect(clash(c('Bank', jst(D, '14:00'), { place: 'Bank' }), c('Post', jst(D, '14:10'), { place: 'Post office' }))).toEqual([undefined, undefined]);
    expect(clash(seminar, c('Sheet', jst(D, '14:00'), { type: 'ASSIGNMENT' }))[1]).toBeUndefined();
    expect(clash(c('Closed', jst(D, '09:00'), { type: 'INFO', dueEnd: '2027-01-03' }), seminar)).toEqual([undefined]);
  });
  it('during a trip only the way there and back count', () => {
    const trip = c('Visit', jst(D, '11:44'), { type: 'TRIP', plan: { out: { leave: '11:44', arrive: '12:45' }, back: { leave: '18:10', arrive: '18:56' } } });
    expect(clash(trip, c('Lecture', jst(D, '13:00'), { dueEnd: '18:00' }))[1]).toBeUndefined();
    expect(clash(trip, c('Lecture', jst(D, '12:30'), { dueEnd: '14:00' }))[1]).toBe('During the way there, arriving 12:45: Visit');
    expect(clash(trip, c('Lecture', jst(D, '17:00'), { dueEnd: '18:30' }))[1]).toBe('During the way back, 18:10 to 18:56: Visit');
    expect(clash(c('Class', jst(D, '10:00'), { dueEnd: '12:00' }), trip)[1]).toBe('Overlaps Class, until 12:00');
  });
  it('no two days clash', () => {
    expect(clash(seminar, c('Class', jst('2026-12-26', '13:30'), { type: 'CLASS' }))).toEqual([undefined, undefined]);
  });
});

it('the reading line slides down over the last third of a screen and never otherwise', () => {
  expect(probe(0, 5000, 600)).toBe(0);
  expect(probe(4800, 5000, 600)).toBe(0);
  expect(probe(4900, 5000, 600)).toBe(300);
  expect(probe(5000, 5000, 600)).toBe(600);
  expect(probe(0, 200, 600)).toBe(0);
  expect(probe(200, 200, 600)).toBe(600);
  expect(probe(0, 0, 600)).toBe(0);
});

describe('time booked for a card due another day', () => {
  const essay = c('Essay', jst('2026-12-28', '12:00'), { type: 'ASSIGNMENT', calEvent: [{ eventId: 'a', start: jst('2026-12-26', '10:00') }, { eventId: 'b', start: jst('2026-12-28', '12:00') }, { eventId: 'x', start: jst('2026-12-20', '10:00') }] as never });
  it('shows on its own day, and the deadline stays on its day', () => {
    const got = days(buildAgenda([essay], NOW)).map((d) => [d.day, d.timed.map((i) => [i.start, !!i.booked, i.kind])]);
    expect(got).toEqual([['2026-12-24', []], ['2026-12-26', [[600, true, 'event']]], ['2026-12-28', [[720, false, 'due']]]]);
    expect(buildAgenda([essay], NOW).overdue).toEqual([]);
  });
  it('leaves out news, trips and an event without an hour', () => {
    const ev = [{ eventId: 'a', start: jst('2026-12-26', '10:00') }] as never;
    expect(bookedOf(c('News', '2026-12-28', { type: 'INFO', calEvent: ev }))).toEqual([]);
    expect(bookedOf(c('Go', jst('2026-12-28', '09:00'), { type: 'TRIP', calEvent: ev }))).toEqual([]);
    expect(bookedOf(c('Pay', '2026-12-28', { calEvent: [{ eventId: 'a', start: jst('2026-12-26', '00:00') }, { eventId: 'b', start: '2026-12-27' }] as never }))).toEqual([]);
  });
});

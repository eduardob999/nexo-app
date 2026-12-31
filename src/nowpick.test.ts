import { describe, expect, it } from 'vitest';
import { dayCount, nowAt, span, tripDay, tripPhase, tripTitle } from './nowpick';
import type { Card } from './types';

const c = (id: string, over: Partial<Card> = {}): Card => ({ id, status: 'open', for: 'you', type: 'TASK', title: id, ...over });
const at = (hm: string, day = '2026-11-05') => new Date(`${day}T${hm}:00+09:00`);
const on = (hm: string, day = '2026-11-05') => `${day}T${hm}:00+09:00`;
const trip = (over: Partial<Card> = {}) => c('trip', { type: 'TRIP', due: on('13:10'), plan: { out: { leave: '13:10', arrive: '13:52' }, back: { leave: '18:00', arrive: '18:45' } }, ...over });
const lecture = c('lecture', { type: 'CLASS', due: on('14:00'), dueEnd: '15:30' });
const report = c('report', { type: 'ASSIGNMENT', due: on('17:00') });
const mail = c('mail', { alarm: true, due: on('21:00') });
const rent = c('rent', { prio: 'high', due: on('10:00', '2026-11-04') });
const shop = c('shop', { due: on('20:00') });
const pick = (hm: string, ...cards: Card[]) => { const p = nowAt(cards, at(hm)); return [p.kind, p.card?.id, p.label, p.when, p.after?.card.id]; };

describe('nowAt', () => {
  it('puts a trip he leaves for within 90 minutes first', () => {
    expect(pick('12:45', lecture, report, mail, trip())).toEqual(['trip', 'trip', 'Trip today', 'Leave in 25 min', 'lecture']);
    expect(pick('11:41', report, trip())[0]).toBe('trip');
    expect(pick('11:39', report, trip())[0]).toBe('assignment');
  });
  it('keeps the trip while he is on the way, and gives way to the class once he is there', () => {
    expect(pick('13:30', lecture, trip())[3]).toBe('On the way, arrive 13:52');
    expect(pick('14:10', lecture, trip())).toEqual(['event', 'lecture', 'Now', 'until 15:30', undefined]);
    expect(pick('17:20', report, trip())[3]).toBe('Way back 18:00');
    expect(pick('18:20', mail, trip())[3]).toBe('On the way back, arrive 18:45');
  });
  it('shows what starts before he has to leave, and the trip when there is half an hour left to pack', () => {
    const call = c('call', { type: 'CALL', due: on('12:00'), dueEnd: '13:00' });
    expect(pick('11:55', call, trip())[1]).toBe('call');
    expect(pick('12:20', call, trip())[1]).toBe('call');
    expect(pick('12:45', call, trip())[1]).toBe('trip');
  });
  it('shows an event from an hour before', () => {
    expect(pick('13:00', lecture, report)).toEqual(['event', 'lecture', 'Starts soon', 'in 1 h', 'report']);
    expect(pick('12:59', lecture, report)[0]).toBe('assignment');
  });
  it('moves to the next event a quarter of an hour before it, even while one is on', () => {
    const talk = c('talk', { type: 'MEETING', due: on('15:40') });
    expect(pick('15:20', lecture, talk)[1]).toBe('lecture');
    expect(pick('15:26', lecture, talk)[1]).toBe('talk');
  });
  it('something with no end is on for a quarter of an hour', () => {
    const parcel = c('parcel', { due: on('15:00'), incoming: true });
    expect(pick('15:05', parcel)[3]).toBe('started 5 min ago');
    expect(pick('15:00', parcel)[3]).toBe('starting now');
    expect(pick('15:15', parcel, shop)[1]).toBe('shop');
  });
  it('a visit he made a trip for is on until the way back', () => {
    const visit = c('visit', { due: on('14:00'), place: 'Aoi House, Minato', incoming: true });
    expect(pick('16:00', visit, trip(), shop).slice(0, 2)).toEqual(['event', 'visit']);
    expect(pick('17:40', visit, trip(), shop)[3]).toBe('Way back 18:00');
    expect(pick('16:00', { ...visit, place: 'Home' }, trip(), shop)[1]).not.toBe('visit');
    expect(pick('16:00', visit, shop)[1]).toBe('shop');
    // Moved from 09:00 to 14:00 with the old end still on it.
    expect(pick('16:00', { ...visit, dueEnd: '10:00' }, trip(), shop)[3]).toBe('started 2 h ago');
    expect(pick('23:30', c('late', { type: 'MEETING', due: on('23:00'), dueEnd: '01:00' }))[3]).toBe('until 01:00');
  });
  it('a class or a meeting with no end is on for an hour, and one whose facts give the end is on until then', () => {
    const lesson = c('lesson', { title: 'Piano lesson, Thu 15:00', due: on('15:00'), incoming: true });
    expect(pick('15:40', lesson, report)[3]).toBe('started 40 min ago');
    expect(pick('16:00', lesson, report)[1]).toBe('report');
    const known = { ...lesson, keyFacts: [{ label: 'Time', value: '15:00 to 16:30' }] };
    expect(pick('16:10', known, report)[3]).toBe('until 16:30');
    expect(pick('15:40', { ...lesson, title: 'Prepare the piano lesson' }, report)[1]).toBe('report');
  });
  it('does not treat opening hours as something he is in', () => {
    const office = c('office', { cal: 'yes', due: on('09:00'), dueEnd: '17:00' });
    expect(pick('12:00', office, report)[1]).toBe('report');
  });
  it('an assignment that can still be handed in comes before a late one, and before an alarm', () => {
    const late = c('late', { type: 'ASSIGNMENT', due: on('09:00', '2026-11-03') });
    expect(pick('12:00', late, report, mail)).toEqual(['assignment', 'report', 'Assignment due today', '5 h left', 'mail']);
    expect(pick('12:00', late, mail)[2]).toBe('Assignment overdue');
    expect(pick('23:00', c('early', { type: 'ASSIGNMENT', due: on('01:00', '2026-11-06') }))[2]).toBe('Assignment due soon');
  });
  it('an assignment due another day is not the thing of the moment', () => {
    expect(pick('12:00', c('far', { type: 'ASSIGNMENT', due: on('12:00', '2026-11-19') }))[0]).toBe('clear');
  });
  it('then an alarm, then an urgent card whose time has passed', () => {
    expect(pick('12:00', mail, rent, shop).slice(0, 3)).toEqual(['alarm', 'mail', 'Alarm']);
    expect(pick('12:00', rent, shop)).toEqual(['overdue', 'rent', 'Urgent and overdue', '', 'shop']);
    expect(pick('12:00', c('u', { prio: 'high', due: '2026-11-05' }), shop)[1]).toBe('shop');
  });
  it('otherwise the next thing and the free time before it', () => {
    expect(pick('12:30', lecture, shop)).toEqual(['next', 'lecture', 'Next', '1 h 30 min free', 'shop']);
    expect(pick('19:50', shop)).toEqual(['next', 'shop', 'Next', 'in 10 min', undefined]);
    expect(pick('09:00', trip())).toEqual(['next', 'trip', 'Trip today', 'Leave in 4 h 10 min', undefined]);
  });
  it('says when the next timed thing comes before the one on the panel', () => {
    const mail = c('mail', { alarm: true, due: on('21:00') });
    expect(nowAt([mail, lecture], at('09:00')).after).toMatchObject({ card: { id: 'lecture' }, before: true });
    expect(nowAt([{ ...mail, due: on('08:00') }, lecture], at('09:00')).after?.before).toBeUndefined();
    expect(nowAt([lecture, shop], at('12:30')).after?.before).toBeUndefined();
  });
  it('news is never the next thing', () => {
    expect(pick('12:00', c('news', { type: 'INFO', due: on('18:00') }), c('hol', { type: 'HOLIDAY', due: '2026-11-05' }))[0]).toBe('clear');
  });
  it('with no set times left, the first card of the day', () => {
    expect(pick('21:00', c('any', { due: '2026-11-05' }), c('old', { due: '2026-11-01' })).slice(0, 4)).toEqual(['todo', 'old', 'First on the list', 'no set times left']);
  });
  it('an empty day names the next thing on a later day', () => {
    const p = nowAt([c('tue', { type: 'MEETING', due: on('14:00', '2026-11-10') })], at('10:00'));
    expect([p.kind, p.card, p.after?.text]).toEqual(['clear', undefined, 'Tue 14:00']);
    expect(nowAt([c('far', { type: 'MEETING', due: on('14:00', '2026-11-20') })], at('10:00')).after?.text).toBe('20 Nov 14:00');
    expect(nowAt([], at('10:00')).after).toBeNull();
  });
  it('a trip left open from yesterday does not hide the one he leaves for today', () => {
    const old = trip({ id: 'old', due: on('13:10', '2026-11-04') });
    expect(nowAt([old, trip()], at('12:00'), old).card?.id).toBe('trip');
    expect(nowAt([old, shop], at('09:00'), old).card?.id).toBe('shop');
  });
});

describe('tripPhase', () => {
  it('counts from the day of the trip', () => {
    expect(tripPhase(trip({ due: on('13:10', '2026-11-04') }), at('09:00')).text).toBe('Not marked finished');
    expect(tripPhase(trip(), at('13:10')).text).toBe('Leave now');
    expect(tripPhase(trip(), at('16:00')).phase).toBe('there');
    expect(tripPhase(trip(), at('19:00')).phase).toBe('open');
    expect(tripPhase(c('t', { type: 'TRIP', due: '2026-11-05' }), at('09:00')).text).toBe('Today');
  });
  it('a way there that ends after midnight is still the same trip', () => {
    const night = trip({ due: on('23:30', '2026-11-04'), plan: { out: { leave: '23:30', arrive: '00:20' } } });
    expect(tripPhase(night, at('00:10')).phase).toBe('going');
  });
  it('a card moved to another hour goes by its own time, not the old plan', () => {
    expect(tripPhase(trip({ due: on('16:00') }), at('15:00')).text).toBe('Leave in 1 h');
  });
});

describe('dayCount', () => {
  it('counts his work today and leaves out news, what is ahead and what was finished before', () => {
    const board = [mail, rent, shop, report, trip(), c('n', { type: 'INFO', due: '2026-11-05' }), c('ahead', { due: '2026-11-08' }), c('far', { type: 'ASSIGNMENT', due: '2026-11-19' })];
    const done = [
      c('a', { status: 'done', doneAt: '2026-11-04T15:30:00.000Z' }), c('b', { status: 'done', doneAt: on('08:00') }),
      c('y', { status: 'done', doneAt: on('23:00', '2026-11-04') }), c('i', { type: 'INFO', status: 'done', doneAt: on('08:00') }),
      c('x', { status: 'done', doneAt: on('08:00'), discarded: { at: on('08:00'), reason: 'no' } }), c('z', { status: 'done', for: 'nexo', doneAt: on('08:00') }),
    ];
    expect(dayCount(board, done, at('12:00'))).toEqual({ done: 2, left: 4 });
  });
  it('counts an assignment by the sessions booked today, not by its deadline or the reminder before it', () => {
    const ev = (...starts: string[]) => starts.map((start, i) => ({ eventId: `e${i}`, start }));
    const essay = c('essay', { type: 'ASSIGNMENT', due: on('17:00'), calEvent: ev(on('10:00'), on('16:00'), on('10:00', '2026-11-04')) });
    expect(dayCount([essay], [], at('09:00'))).toEqual({ done: 0, left: 1 });
    expect(dayCount([essay], [], at('11:59'))).toEqual({ done: 0, left: 1 });
    expect(dayCount([essay], [], at('12:00'))).toEqual({ done: 1, left: 0 });
    expect(dayCount([{ ...essay, due: '2026-11-09', calEvent: ev(on('14:00'))[0] }], [], at('09:00'))).toEqual({ done: 0, left: 1 });
    const sent = { status: 'done' as const, doneAt: on('11:00') };
    expect(dayCount([], [{ ...essay, ...sent }, { ...report, ...sent }], at('12:00'))).toEqual({ done: 1, left: 0 });
  });
  it('leaves out questions, answers and what he marked Ready, but not a trip', () => {
    const ready = { ready: { at: on('08:00') } };
    const qa = [c('q', { type: 'QUESTION', due: on('10:00') }), c('a', { type: 'ANSWER', due: on('10:00') }), c('k', { type: '', ask: 'Which?', due: on('10:00') })];
    expect(dayCount([...qa, { ...shop, ...ready }, { ...mail, ...ready }, trip(ready)], qa.map((x) => ({ ...x, status: 'done', doneAt: on('09:00') })), at('12:00'))).toEqual({ done: 0, left: 1 });
  });
});

it('span', () => expect([span(45), span(60), span(170)]).toEqual(['45 min', '1 h', '2 h 50 min']));

describe('a trip that begins with a bus', () => {
  it('counts down to the departure, not to leaving', () => {
    const t = trip({ plan: { out: { leave: '13:10', arrive: '13:52', options: [{ id: 's', leave: '13:10', start: '13:10', arrive: '13:52', txt: '', steps: [{ kind: 'train', board: '13:10', line: 'Campus shuttle bus' }] }] } } });
    expect(tripPhase(t, at('12:50')).text).toBe('Bus departs in 20 min');
    expect(nowAt([t], at('09:00')).when).toBe('Bus departs in 4 h 10 min');
  });
});

describe('the title of a trip under way', () => {
  it('drops the leaving time once he is there, and only that', () => {
    const t = 'Trip to the museum: leave 10:10, train 10:20';
    expect([tripTitle(t, 'before'), tripTitle(t, 'going')]).toEqual([t, t]);
    expect([tripTitle(t, 'there'), tripTitle(t, 'back'), tripTitle(t, 'open')]).toEqual(Array(3).fill('Trip to the museum'));
    expect(tripTitle('Trip to the museum, Mon: 10:00 shuttle', 'back')).toBe('Trip to the museum, Mon');
    for (const whole of ['Trip Mon: leave home 10:10 for the 11:00 tour', 'Trip Mon: leave home 10:10, tram to the museum',
      'Way back: shuttle 12:00 from the museum', 'Trip to the museum: leave home 10:10, meet a friend at 10:40', 'Trip to the museum: dropped', 'Trip Mon: leave home 10:10']) {
      expect(tripTitle(whole, 'back')).toBe(whole);
    }
  });
});

describe('whose day a trip is on', () => {
  it('says yesterday, or the day, once it is over and still open', () => {
    const say = (time: string, day: string) => tripDay(trip(), at(time, day));
    expect([say('10:00', '2026-11-05'), say('21:00', '2026-11-05'), say('07:30', '2026-11-06'), say('09:00', '2026-11-08')])
      .toEqual(['Trip today', 'Trip today', 'Trip yesterday', 'Trip on Thu 5 Nov']);
  });
});

describe('two things at the same hour', () => {
  const pay = c('pay', { cal: 'yes', due: on('18:00'), dueEnd: '18:30' });
  const cut = c('cut', { cal: 'yes', due: on('18:00'), dueEnd: '19:00', place: '北町' });
  it('shows the one he has to be at a place for, in either order', () => {
    for (const cards of [[pay, cut], [cut, pay]]) {
      expect(pick('17:30', ...cards)[1]).toBe('cut');
      expect(pick('18:10', ...cards)[1]).toBe('cut');
    }
  });
});

describe('time booked for a card due another day', () => {
  const ev = [{ eventId: 'a', start: on('10:00') }] as never;
  it('is what comes next, and a task is shown when its hour comes', () => {
    const dinner = c('dinner', { due: on('20:00', '2026-11-04'), calEvent: ev });
    expect(pick('09:30', dinner)[1]).toBe('dinner');
    expect(pick('09:30', dinner)[2]).toBe('Starts soon');
  });
  it('does not take the panel from the deadline it is for', () => {
    const essay = c('essay', { type: 'ASSIGNMENT', due: on('12:00', '2026-11-07'), calEvent: ev });
    expect(pick('09:30', essay).slice(0, 3)).toEqual(['next', 'essay', 'Work on it at 10:00']);
    expect(pick('10:00', essay).slice(0, 4)).toEqual(['assignment', 'essay', 'Time to work on it', 'since 10:00']);
    expect(pick('11:59', essay)[1]).toBe('essay');
    expect(pick('12:00', essay)[2]).not.toBe('Time to work on it');
    const missed = c('missed', { type: 'ASSIGNMENT', due: on('12:00', '2026-11-03') });
    expect(pick('10:00', essay, missed)[1]).toBe('essay');
    expect(pick('12:30', essay, missed)[1]).toBe('missed');
    expect(pick('08:00', report, essay)[4]).toBe('essay');
  });
  it('puts an errand after a report due within hours, but not something he has to be at', () => {
    const essay = c('essay', { type: 'ASSIGNMENT', due: on('12:00') });
    const errand = c('errand', { due: on('10:00'), place: 'Home', calEvent: ev });
    expect(pick('09:15', essay, errand).slice(0, 2)).toEqual(['assignment', 'essay']);
    expect(pick('09:15', essay, errand)[4]).toBe('errand');
    expect(pick('09:15', essay, c('dentist', { due: on('10:00'), place: 'Aoi Dental, Minato', calEvent: ev }))[1]).toBe('dentist');
    expect(pick('09:15', c('later', { type: 'ASSIGNMENT', due: on('23:59') }), errand)[1]).toBe('errand');
  });
});

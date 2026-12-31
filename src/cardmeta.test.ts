import { describe, expect, it } from 'vitest';
import { calendarLabel, cardTag, cardTags, holidayLine, isAddress, keyFacts, onMap, placeLabel, placeUrl, priorityLabel, retagged, ringClass, tagChoices, tagKey } from './cardmeta';
import type { Card } from './types';

const c = (extra: Partial<Card>): Card => ({ id: 'x', status: 'open', for: 'you', ...extra });

describe('cardTag', () => {
  it('prefers an explicit type, then a question, then trip, lane and date', () => {
    expect(cardTag(c({ type: 'info', ask: 'q?' }))).toBe('INFO');
    expect(cardTag(c({ ask: 'q?' }))).toBe('QUESTION');
    expect(cardTag(c({ last: { by: 'nexo', text: 'Which day suits you?', ts: 'x' } }))).toBe('QUESTION');
    expect(cardTag(c({ last: { by: 'nexo', text: 'Booked.', ts: 'x' }, due: '2026-11-05' }))).toBe('TASK');
    expect(cardTag(c({ trip: true }))).toBe('TRIP');
    expect(cardTag(c({ for: 'nexo' }))).toBe('NEXO');
    expect(cardTag(c({ due: '2026-11-05' }))).toBe('TASK');
    expect(cardTag(c({}))).toBe('INFO');
  });
  it('wears none when finished or a relay mirror, and two on a trip with a question', () => {
    expect(cardTag(c({ status: 'done', due: '2026-11-05' }))).toBeNull();
    expect(cardTag(c({ relay: 'G-001' }))).toBeNull();
    expect(cardTags(c({ trip: true, ask: 'q?' }))).toEqual(['QUESTION', 'TRIP']);
    expect(cardTags(c({ trip: true, ask: 'q?', type: 'TRIP' }))).toEqual(['TRIP']);
  });
});

describe('holidayLine', () => {
  const day = new Date('2026-11-03T12:00:00+09:00');
  it('says whether to go in, today or ahead', () => {
    expect(holidayLine(c({ type: 'HOLIDAY', due: '2026-11-03' }), day)).toBe('Holiday today. You do not have to come to the lab.');
    expect(holidayLine(c({ type: 'HOLIDAY', due: '2026-11-23' }), day)).toBe('Holiday. No lab that day.');
    expect(holidayLine(c({ type: 'HOLIDAY', due: '2026-11-20', lab: 'confirm' }), day)).toBe('University break: no classes. Lab: confirm.');
    expect(holidayLine(c({ type: 'HOLIDAY', due: '2026-11-01', dueEnd: '2026-11-04', lab: 'confirm' }), day)).toBe('University break today: no classes. Lab: confirm before going in.');
    expect(holidayLine(c({ type: 'TASK', due: '2026-11-03' }), day)).toBeNull();
  });
});

describe('placeLabel', () => {
  it('skips anywhere and online', () => {
    expect(placeLabel(c({ place: 'Online' }))).toBeNull();
    expect(placeLabel(c({ place: 'Anywhere (portal)' }))).toBeNull();
    expect(placeLabel(c({ place: 'Online shop counter' }))).toBe('Online shop counter');
    expect([onMap('Lab'), onMap('home '), onMap('Lab building 3')]).toEqual([false, false, true]);
    expect(placeLabel(c({ place: ' Building 3 ' }))).toBe('Building 3');
  });
});

describe('priorityLabel and calendarLabel', () => {
  it('maps the old board words', () => {
    expect(priorityLabel(c({ prio: 'high' }))).toBe('Now');
    expect(priorityLabel(c({ prio: 'low' }))).toBe('Whenever');
    expect(priorityLabel(c({}))).toBe('Soon');
  });
  it('says whether a dated card has a calendar entry', () => {
    expect(calendarLabel(c({}))).toBeNull();
    expect(calendarLabel(c({ due: '2026-11-05', cal: 'yes' }))).toBe('On calendar');
    expect(calendarLabel(c({ due: '2026-11-05', calEvent: { eventId: 'e' } }))).toBe('On calendar');
    expect(calendarLabel(c({ due: '2026-11-05' }))).toBe('No calendar entry');
  });
});

describe('placeUrl', () => {
  it('searches Google Maps for a named place', () => {
    expect(placeUrl('Example University North campus')).toBe('https://www.google.com/maps/search/?api=1&query=Example%20University%20North%20campus');
  });
  it('keeps a link that is already one', () => {
    expect(placeUrl(' https://maps.app.goo.gl/abc ')).toBe('https://maps.app.goo.gl/abc');
  });
});

describe('tag colours', () => {
  // His words, 2026-11-22: "Info card should have a green 'done' button instead of the yellow ones like the task card"
  it('gives each known tag its own key and a new label the neutral one', () => {
    expect(['TASK', 'INFO', 'QUESTION', 'ANSWER', 'ASSIGNMENT', 'TRIP', 'HOLIDAY', 'NEXO', 'MEETING', 'CLASS'].map(tagKey)).toEqual(['task', 'info', 'question', 'answer', 'assignment', 'trip', 'holiday', 'nexo', 'meeting', 'class']);
    expect(tagKey('ERRAND')).toBe('other');
  });
  it('paints the Done ring by tag, except a TASK, which keeps its band colour', () => {
    expect(ringClass({ id: 'x', status: 'open', for: 'you', type: 'INFO' } as Card)).toBe(' tag-info');
    expect(ringClass({ id: 'x', status: 'open', for: 'you', type: 'TASK' } as Card)).toBe('');
    expect(ringClass({ id: 'x', status: 'done', for: 'you', type: 'INFO' } as Card)).toBe('');
  });
});

describe('keyFacts', () => {
  it('keeps labelled values in order, numbers as text, copy on unless turned off', () => {
    const card = { id: 'k', keyFacts: [{ label: 'Amount', value: '¥120,000' }, { label: ' ', value: 'x' }, { label: 'Code', value: 4468, copy: false }, { label: 'Empty', value: '' }] } as Card;
    expect(keyFacts(card)).toEqual([{ label: 'Amount', value: '¥120,000', copy: true }, { label: 'Code', value: '4468', copy: false }]);
  });
  it('is empty for a card without them or with a malformed field', () => {
    expect(keyFacts({ id: 'a' } as Card)).toEqual([]);
    expect(keyFacts({ id: 'b', keyFacts: 'nope' } as unknown as Card)).toEqual([]);
  });
});

describe('isAddress', () => {
  it('knows an address by its label, and nothing else', () => {
    const f = (label: string, value = '1-2-3 Example-cho') => isAddress({ label, value, copy: true });
    expect([f('Address'), f('Shop'), f('住所'), f('Dirección'), f('Address', 'someone@example.com'), f('Phone')]).toEqual([true, false, true, true, false, false]);
  });
});

describe('changing the tag', () => {
  const q: Card = { id: 'q', status: 'open', for: 'nexo', type: 'QUESTION', ask: 'Which day?', askOptions: { mode: 'single', options: ['Mon', 'Tue'] } };
  it('offers QUESTION only where there is a question, and nothing on a finished card', () => {
    expect(tagChoices(q)).toContain('QUESTION');
    expect(tagChoices({ id: 'a', status: 'open', for: 'you' })).toEqual(['TASK', 'INFO', 'ANSWER', 'ASSIGNMENT']);
    expect(tagChoices({ ...q, status: 'done' })).toEqual([]);
  });
  it('shows what the PC will write', () => {
    expect(retagged(q, 'TASK')).toEqual({ id: 'q', status: 'open', for: 'nexo', type: 'TASK', typeBy: 'him' });
    expect(retagged(q, 'QUESTION')).toMatchObject({ ask: 'Which day?', askOptions: { options: ['Mon', 'Tue'] } });
    expect(retagged(q, 'ASSIGNMENT').for).toBe('you');
    expect(cardTags(retagged(q, 'INFO'))).toEqual(['INFO']);
  });
});

import { describe, expect, it } from 'vitest';
import type { Card } from '../types';
import { daysTo, inDays, mayBelong, planView, plansWith, sureOnes, wordsOf, type PlanDoc } from './model';

const c = (id: string, title: string, due?: string, text = '', more: Partial<Card> = {}): Card => ({ id, title, status: 'open', for: 'you', ...(due ? { due } : {}), last: { by: 'nexo', text, ts: '' } as Card['last'], ...more } as Card);
const cards = [
  c('a', 'Order the fridge for the move', '2027-01-07'), c('b', 'Gas hookup at the flat', '2027-01-28', 'On the day of the move, be there at one'),
  c('d', 'Moving boxes from the shop', '2027-01-20'), c('e', 'Dinner with Ann', '2027-01-02', 'The table is booked'), c('f', 'Water for the flat', '2027-01-12', 'Apply online'),
  c('h', 'Holiday: moving day', '2027-01-11', '', { type: 'HOLIDAY' }),
];
const plan: PlanDoc = { id: 'p', name: 'Move', day: '2027-01-28', steps: [{ id: 'b', title: 'Gas' }, { id: 'z', title: 'Tell the landlord', due: '2026-12-20' }, { id: 'a', title: 'Fridge' }] };

describe('a plan', () => {
  it('orders the open ones by day, and one no longer open is done', () => {
    const v = planView(plan, cards);
    expect(v.open.map((s) => s.id)).toEqual(['a', 'b']);
    expect(v.next?.title).toBe('Order the fridge for the move');
    expect(v.done.map((s) => s.title)).toEqual(['Tell the landlord']);
    expect(v.total).toBe(3);
  });
  it('puts a card without a day last', () => {
    expect(planView({ ...plan, steps: [{ id: 'n', title: '' }, { id: 'a', title: '' }] }, [...cards, c('n', 'No day')]).open.map((s) => s.id)).toEqual(['a', 'n']);
  });
  it('counts days by the calendar', () => {
    const late = new Date(2026, 11, 25, 23, 50);
    expect(daysTo('2026-12-26', late)).toBe(1);
    expect(daysTo('2026-12-25T08:00:00', late)).toBe(0);
    expect([0, 1, -1, 5, -3].map(inDays)).toEqual(['today', 'tomorrow', 'yesterday', 'in 5 days', '3 days ago']);
  });
  it('knows which plans a card is in', () => { expect(plansWith([plan], 'a')).toHaveLength(1); expect(plansWith([plan], 'e')).toHaveLength(0); });
});

describe('cards that may belong', () => {
  it('finds the name in any form, in the title or the last message, and leaves the rest', () => {
    expect(mayBelong('Move', [], cards).map((x) => x.id)).toEqual(['a', 'd', 'b']);
    expect(sureOnes('Move', mayBelong('Move', [], cards))).toEqual(['a', 'd']);
  });
  it('does not offer what is in, refused or done', () => {
    expect(mayBelong('Move', [cards[0] as Card], cards, ['d']).map((x) => x.id)).toEqual(['b']);
    expect(mayBelong('Move', [], [c('x', 'Move the bed', undefined, '', { status: 'done' })])).toEqual([]);
  });
  it('offers nothing for an empty name', () => { expect(mayBelong('', [], cards)).toEqual([]); });
  it('reads Japanese in pairs', () => { expect(wordsOf('転出届 at the office').has('転出')).toBe(true); });
});

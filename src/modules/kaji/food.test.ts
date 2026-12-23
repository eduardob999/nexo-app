import { describe, expect, it } from 'vitest';
import { coverage, DEFAULT_RESERVE, dishesOf, gapsNow, reserveOf, STARTING_DISHES, totals, type CoverageInput, type FoodDoc } from './food';
import { DEFAULT_SETTINGS, type LogEvent, type PlannedItem } from './model';
import { atHm, dayStart, DAY } from './time';

// Friday 20 November 2026, 09:00 JST: Saturday and Sunday follow
const NOW = Date.parse('2026-11-20T09:00:00+09:00');
const members = [{ uid: 'a' }, { uid: 'b' }];
const stock = (fridge: number, freezer: number, shelf = 0): FoodDoc[] => [
  { id: 'food-pizza', kind: 'kaji-food', dishId: 'pizza', fridge, freezer },
  { id: 'food-ramen', kind: 'kaji-food', dishId: 'ramen', shelf },
];
const run = (docs: FoodDoc[], extra: Partial<CoverageInput> = {}) =>
  coverage({ now: NOW, members, busy: {}, settings: DEFAULT_SETTINGS, plan: [], log: [], dishes: dishesOf(docs), ...extra });

describe('dishes', () => {
  it('starts with their list at zero', () => {
    expect(dishesOf([])).toHaveLength(STARTING_DISHES.length);
    expect(totals(dishesOf([]))).toEqual({ fridge: 0, freezer: 0, shelf: 0 });
  });
  it('lays stored counts over the list, adds and removes dishes, and never counts below zero', () => {
    const list = dishesOf([
      ...stock(-2, 3, 2),
      { id: 'food-arepas', kind: 'kaji-food', dishId: 'arepas', removed: true },
      { id: 'food-x1', kind: 'kaji-food', dishId: 'x1', names: { es: 'Lentejas', en: 'Lentils', ja: 'レンズ豆' }, fridge: 1 },
    ]);
    expect(list.some((x) => x.id === 'arepas')).toBe(false);
    expect(list.at(-1)?.names.en).toBe('Lentils');
    expect(totals(list)).toEqual({ fridge: 1, freezer: 3, shelf: 2 });
  });
  it('keeps a reserve of 4 unless changed', () => {
    expect(reserveOf([])).toBe(DEFAULT_RESERVE);
    expect(reserveOf([{ id: 'food-config', kind: 'kaji-food', reserve: 0 }])).toBe(0);
  });
});

describe('coverage', () => {
  it('asks a portion per person for lunch and dinner on three days', () => {
    const slots = run([]);
    expect(slots).toHaveLength(6);
    expect(slots.every((s) => s.need === 2 && s.missing === 2)).toBe(true);
  });
  it('uses the fridge first, then the freezer, in meal order', () => {
    const slots = run(stock(1, 2));
    expect(slots[0]).toMatchObject({ fridge: 1, freezer: 1, missing: 0 });
    expect(slots[1]).toMatchObject({ fridge: 0, freezer: 1, missing: 1 });
  });
  it('does not count the emergency shelf as ready food', () => {
    expect(run(stock(0, 0, 9))[0]?.missing).toBe(2);
  });
  it('turns a weekday lunch out into a bento box, and a weekend one into nothing', () => {
    const busy = { a: [0, 1].map((n) => ({ start: atHm(dayStart(NOW) + n * DAY, '10:00'), end: atHm(dayStart(NOW) + n * DAY, '15:00'), place: 'lab' })) };
    const slots = run([], { busy });
    expect(slots[0]).toMatchObject({ home: ['b'], bento: ['a'], need: 2 });
    expect(slots[2]).toMatchObject({ home: ['b'], bento: [], need: 1 });
  });
  it('counts a planned dinner, but a bento box only once it is packed', () => {
    const plan = [{ id: 'p', taskId: 'cena', uid: 'a', start: atHm(dayStart(NOW), '18:00'), end: atHm(dayStart(NOW), '19:00') }] as PlannedItem[];
    const busy = { a: [{ start: atHm(dayStart(NOW), '10:00'), end: atHm(dayStart(NOW), '15:00'), place: 'lab' }] };
    expect(run([], { plan, busy })[1]).toMatchObject({ meal: 'dinner', cooking: 2, missing: 0 });
    expect(run([], { busy })[0]?.missing).toBe(2);
    const log = [{ id: 'l', taskId: 'bento', uid: 'a', kind: 'done', at: atHm(dayStart(NOW) - DAY, '21:30'), minutes: 30, planned: true }] as LogEvent[];
    expect(run([], { busy, log })[0]).toMatchObject({ cooking: 1, missing: 1 });
  });
  it('drops meals already past', () => {
    expect(run([], { now: atHm(dayStart(NOW), '14:00') })[0]?.meal).toBe('dinner');
  });
  it('says tomorrow’s gaps only from the evening before', () => {
    expect(gapsNow(run([]), NOW).every((s) => s.day === 0)).toBe(true);
    const evening = atHm(dayStart(NOW), '17:30');
    expect(gapsNow(run([], { now: evening }), evening).map((s) => s.day)).toEqual([0, 1, 1]);
  });
});

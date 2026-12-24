import { describe, expect, it } from 'vitest';
import { cooks, counted, coverage, DEFAULT_RESERVE, dishesOf, foodQuestion, gapsNow, offerDishes, reserveOf, STARTING_DISHES, totals, type CoverageInput, type FoodDoc } from './food';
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
  it('knows nothing until a portion is counted, and zero left is a count', () => {
    expect(counted([])).toBe(false);
    expect(counted([{ id: 'food-config', kind: 'kaji-food', reserve: 6 }, { id: 'food-x1', kind: 'kaji-food', dishId: 'x1', removed: true }])).toBe(false);
    expect(counted(stock(0, 0))).toBe(true);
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

describe('the question about food', () => {
  const at = (h: string) => atHm(dayStart(NOW), h);
  const done = (taskId: string, h: string, uid = 'a'): LogEvent => ({ id: `${taskId}${h}`, taskId, uid, kind: 'done', at: at(h), minutes: 30, planned: true });
  const ask = (h: string, log: LogEvent[], docs: FoodDoc[] = [], extra: Record<string, unknown> = {}) =>
    foodQuestion({ now: at(h), me: 'a', tasks: [{ id: 'cena' }, { id: 'congelar' }, { id: 'make-lunch-x' }], answered: [], members, busy: {}, settings: DEFAULT_SETTINGS, plan: [], log, dishes: dishesOf(docs), ...extra });
  it('knows cooking from packing and washing up', () => {
    expect(['cena', 'congelar', 'make-lunch-jqm'].every(cooks)).toBe(true);
    expect(['bento', 'desayuno', 'platos-cena'].some(cooks)).toBe(false);
  });
  it('asks the cook what is left, once and only for a while', () => {
    const q = ask('20:00', [done('cena', '19:45')]);
    expect(q).toMatchObject({ kind: 'left', taskId: 'cena', place: 'fridge' });
    expect(ask('20:00', [done('cena', '19:45')], [], { answered: [q!.key] })).toBeNull();
    expect(ask('20:00', [done('cena', '19:45', 'b')])).toBeNull();
    expect(ask('23:50', [done('cena', '19:45')])).toBeNull();
    expect(ask('17:00', [done('congelar', '16:50')])).toMatchObject({ place: 'freezer' });
  });
  it('at a meal at home offers what is ready, the fridge first, unless it was cooked fresh', () => {
    expect(ask('12:30', [], stock(0, 2))).toMatchObject({ kind: 'ate', meal: 'lunch' });
    expect(ask('12:30', [], stock(0, 0, 3))).toBeNull();
    expect(ask('16:00', [], stock(2, 0))).toBeNull();
    expect(ask('19:50', [done('cena', '19:40', 'b')], stock(2, 0))).toBeNull();
    expect(ask('12:30', [], stock(2, 0), { busy: { a: [{ start: at('10:00'), end: at('15:00'), place: 'Lab' }] } })).toBeNull();
  });
  it('offers the dishes named lately first and no pantry meals', () => {
    const list = offerDishes(dishesOf(stock(1, 0)), ['burgers']);
    expect(list.slice(0, 2).map((x) => x.id)).toEqual(['burgers', 'pizza']);
    expect(list.some((x) => x.pantry)).toBe(false);
  });
});

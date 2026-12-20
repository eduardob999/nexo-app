import { describe, expect, it } from 'vitest';
import { cadence, countsFor, dailyBudget, habit, isFlex } from './adaptive';
import { BATH_SPLIT, currentTasks, DINNER_DISHES, DISH_SPLIT, SEED } from './catalog';
import { DEFAULT_SETTINGS as S, type LogEvent, type Member, type PlannedItem, type TaskType } from './model';
import { plan, type PlanInput } from './planner';
import { choreStats, summary, weekly } from './stats';
import { atHm, dayKey, dayStart, DAY, MIN } from './time';

const A: Member = { uid: 'a', name: 'Eduardo', lang: 'es', role: 'owner' };
const B: Member = { uid: 'b', name: 'Mia', lang: 'en', role: 'member' };
const NOW = Date.parse('2026-12-20T12:00:00+09:00');   // a Sunday
const day = (n: number) => dayStart(NOW) + n * DAY;
let seq = 0;
const done = (taskId: string, at: number, uid = 'a', minutes = 10): LogEvent => ({ id: `l${seq++}`, taskId, uid, kind: 'done', at, minutes, planned: false });
const task = (id: string) => SEED.find((x) => x.id === id) as TaskType;
const open = SEED.map(({ who: _w, ...t }) => t as TaskType);
function input(over: Partial<PlanInput> = {}): PlanInput {
  return { now: NOW, horizonDays: 7, tasks: open, members: [A, B], estimates: {}, log: [], busy: { a: [], b: [] }, existing: [], settings: S, ...over };
}
/** A month of log in which only the daily routines are kept, the way the household really kept it before 2026-12-20. */
const month: LogEvent[] = Array.from({ length: 30 }, (_, k) => done('cena', atHm(day(-30 + k), '19:30')));

describe('cadence from the log', () => {
  it('uses the median gap once a chore has three doings', () => {
    const log = [done('aspirar', day(-30)), done('aspirar', day(-20)), done('aspirar', day(-10))];
    expect(cadence(task('aspirar'), log, NOW).days).toBeCloseTo(10, 5);
  });
  it('stretches a chore done once in a month to what that really costs, within four times the list', () => {
    const c = cadence(task('poceta'), [...month, done('poceta', day(-12))], NOW);
    expect(c.source).toBe('sparse');
    expect(c.days).toBeCloseTo(3.5 * 4, 5);
  });
  it('keeps the list number while the log is too short to say anything', () => {
    expect(cadence(task('aspirar'), [done('cena', day(-3))], NOW)).toMatchObject({ source: 'catalog', days: 3.5 });
  });
  it('a daily routine or a follow-up is not part of the adaptive schedule', () => {
    expect(isFlex(task('cena'))).toBe(false);
    expect(isFlex(task('poner-sabanas'))).toBe(false);
    expect(isFlex(task('aspirar'))).toBe(true);
  });
});

describe('habits and the daily budget', () => {
  it('learns the hour and the weekdays a chore is really done', () => {
    const sats = [-1, -8, -15, -22].map((n) => done('aspirar', atHm(day(n), '10:00')));
    const h = habit(task('aspirar'), open, sats, NOW);
    expect(h.weekdays).toEqual([6]);
    expect(h.minute).toBe(9 * 60 + 45);      // the doing started ten minutes before it was logged done
  });
  it('plans only as many repeating chores a day as they really do', () => {
    expect(dailyBudget(open, month, NOW)).toBe(1);
    const busy = [-1, -2, -3].flatMap((n) => [done('aspirar', day(n) + 18 * 3600_000), done('polvo', day(n) + 19 * 3600_000)]);
    expect(dailyBudget(open, busy, NOW)).toBe(2);
  });
});

describe('the adaptive plan', () => {
  it('puts at most the budget of repeating chores on a day, one occurrence per chore, and nothing as a second copy', () => {
    const out = plan(input({ log: month }));
    const flex = out.items.filter((i) => isFlex(open.find((x) => x.id === i.taskId) as TaskType));
    const perDay = new Map<string, number>();
    for (const i of flex) perDay.set(dayKey(i.start), (perDay.get(dayKey(i.start)) ?? 0) + 1);
    expect(Math.max(...perDay.values())).toBeLessThanOrEqual(1);
    const ids = flex.map((i) => i.taskId);
    expect(new Set(ids).size).toBe(ids.length);
    // what does not fit waits, and says so, instead of being planned as overdue
    expect(out.unplaced.some((u) => u.reason.startsWith('waiting'))).toBe(true);
  });
  it('drops items of earlier days from the plan on file, frozen or not', () => {
    const old: PlannedItem[] = Array.from({ length: 40 }, (_, k) => ({ id: `o${k}`, taskId: 'polvo', uid: 'a', start: day(-20) + k * 3600_000, end: day(-20) + k * 3600_000 + 20 * MIN, frozen: true }));
    const out = plan(input({ log: month, existing: old }));
    expect(out.items.every((i) => i.end > dayStart(NOW))).toBe(true);
  });
});

describe('the sheets (nmxvvsfzn2d8)', () => {
  const tasks = open;
  it('putting the sheets back on counts as the wash having been done', () => {
    const out = plan(input({ log: [...month, done('poner-sabanas', day(-1))] }));
    expect(out.items.some((i) => i.taskId === 'sabanas')).toBe(false);
  });
  it('re-planning through a day never multiplies "put the sheets back on"', () => {
    let existing: PlannedItem[] = [];
    const wash: PlannedItem = { id: 'w', taskId: 'sabanas', uid: 'a', start: atHm(day(0), '13:00'), end: atHm(day(0), '13:10'), frozen: true };
    existing = [wash];
    for (let m = 0; m < 10 * 60; m += 20) {
      const now = atHm(day(0), '12:30') + m * MIN;
      existing = plan(input({ now, tasks, log: month, existing })).items;
    }
    expect(existing.filter((i) => i.taskId === 'poner-sabanas').length).toBeLessThanOrEqual(1);
  });
  it('a wash that was planned, passed and was not logged leaves no follow-up behind', () => {
    const wash: PlannedItem = { id: 'w', taskId: 'sabanas', uid: 'a', start: atHm(day(0), '09:00'), end: atHm(day(0), '09:10'), frozen: true };
    const out = plan(input({ tasks, log: month, existing: [wash] }));
    expect(out.items.filter((i) => i.taskId === 'poner-sabanas')).toEqual([]);
  });
});

describe('the split chores', () => {
  const stored = SEED.filter((x) => x.id !== 'clean-kitchen-sink-7d1');
  const sink: TaskType = { id: 'sink', names: { en: 'Clean kitchen sink', es: 'x', ja: 'x' }, icon: '🚰', category: 'kitchen', freq: { times: 1, perDays: 7 }, mode: 'measured', priorMinutes: 15, active: true, closing: 1, bundle: { taskId: 'platos', meal: 2 } };
  const cur = currentTasks([...stored, sink]);
  it('switches the old chores off, keeps them, and adds the three dishes and the bathtub and sink', () => {
    expect(cur.find((x) => x.id === 'platos')!.active).toBe(false);
    expect(cur.find((x) => x.id === 'bano-profundo')!.active).toBe(false);
    for (const d of DISH_SPLIT) expect(cur.find((x) => x.id === d.id)!.active).toBe(true);
    for (const id of BATH_SPLIT) expect(cur.find((x) => x.id === id)!.active).toBe(true);
    expect(cur.find((x) => x.id === 'poceta')!.legacyOf).toEqual({ taskId: 'bano-profundo' });
    expect(cur.find((x) => x.id === 'sink')!.bundle).toEqual(DINNER_DISHES);
    expect(currentTasks(cur)).toEqual(cur);      // applied once
  });
  it('counts an old wash as the breakfast, lunch or dinner dishes by its time', () => {
    const at = (h: string) => done('platos', atHm(day(-1), h));
    const [b, l, d] = DISH_SPLIT.map((x) => cur.find((y) => y.id === x.id) as TaskType);
    expect(countsFor(at('09:00'), b!)).toBe(true);
    expect(countsFor(at('09:00'), l!)).toBe(false);
    expect(countsFor(at('14:00'), l!)).toBe(true);
    expect(countsFor(at('21:00'), d!)).toBe(true);
    expect(countsFor(at('21:00'), b!)).toBe(false);
  });
  it('plans one wash per meal and the sink on the dinner dishes', () => {
    const out = plan(input({ tasks: cur }));
    const d1 = dayKey(day(1));
    for (const d of DISH_SPLIT) expect(out.items.filter((i) => i.taskId === d.id && dayKey(i.start) === d1)).toHaveLength(1);
    expect(out.items.some((i) => i.taskId === 'platos')).toBe(false);
    expect(out.items.some((i) => i.taskId === 'platos-cena' && i.with?.some((w) => w.taskId === 'sink'))).toBe(true);
  });
});

describe('stats', () => {
  const log = [done('aspirar', atHm(day(-3), '10:00'), 'a', 20), done('aspirar', atHm(day(-10), '10:00'), 'b', 30), done('aspirar', atHm(day(-17), '18:00'), 'b', 25),
    { ...done('aspirar', day(-2)), kind: 'dismissed' as const }];
  it('counts per chore: doings, gap, who, weekday, time of day, trend', () => {
    const r = choreStats(open, log, NOW).find((x) => x.task.id === 'aspirar')!;
    expect(r.gapDays).toBeCloseTo(6.8, 0);
    expect(r).toMatchObject({ n28: 3, nAll: 3, byUid: { a: 1, b: 2 }, skipped28: 1, trend: { recent: 2, before: 1 } });
    expect(r.byDow.reduce((a, b) => a + b, 0)).toBe(3);
    expect(r.byPart[2]).toBe(2);          // 10:00 is midday
    expect(r.meanMin).toBe(25);
  });
  it('sums the household and the weeks', () => {
    expect(summary(log, [A, B], NOW)).toMatchObject({ done28: 3, byUid28: { a: 1, b: 2 }, plannedShare: 0, activeDays28: 3 });
    const w = weekly(log, [A, B], NOW, 4);
    expect(w).toHaveLength(4);
    expect(w.reduce((a, r) => a + r.total, 0)).toBe(3);
  });
});

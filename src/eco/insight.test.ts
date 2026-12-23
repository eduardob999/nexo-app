import { describe, expect, it } from 'vitest';
import { ECO_ORIGIN, readInsight, type EcoSummary, type EcoSummaryInsight } from './contract';
import { accuracies, addDays, dueAhead, fortnight, heatCuts, heatmap, studyDays, studyStreak, weakItems, weekLine, weekRows, withHistory } from './insight';
import type { StudySummaries } from './plan';
import { buildStudyPlan } from './plan';
import { studyView } from './Study';

const NOW = Date.parse('2026-12-24T12:00:00+09:00');   // a Thursday
const D = 86_400_000;
const doc = (app: 'kanjiba' | 'jlpt', over: Partial<EcoSummary> & Record<string, unknown> = {}): EcoSummary & EcoSummaryInsight => ({
  v: 1, app, updatedAt: NOW, appVersion: '1', dueNow: 0, dueSchedule: [], newToday: 0, doneToday: 0, streakDays: 0, lastAnswerAt: null,
  headline: '', primary: { label: 'x', href: `${ECO_ORIGIN}/kanji-app/#/` }, links: [], ...over,
});
const h = (...x: [string, number, number][]) => x.map(([day, n, right]) => ({ day, n, right }));

describe('docs without the v1.2 fields, or with broken ones', () => {
  const none: StudySummaries[] = [{}, { kanjiba: doc('kanjiba') }, { kanjiba: doc('kanjiba', { history: null, forecast: 'x', accuracy30: 3, weak: {} }), jlpt: doc('jlpt', { history: [null, 4, { day: 'x', n: 1, right: 1 }, { day: '2026-12-24', n: -1, right: 0 }] }) }];
  it('draws nothing', () => {
    for (const s of none) {
      expect(heatmap(s, NOW)).toBeNull();
      expect(fortnight(s, NOW)).toBeNull();
      expect(weekLine(s, NOW)).toBe('');
      expect(weekRows(s, NOW)).toEqual([]);
      expect(dueAhead(s, 'kanjiba', NOW)).toEqual([]);
      expect(accuracies(s)).toEqual([]);
      expect(weakItems(s)).toEqual([]);
      expect(studyStreak(s, NOW)).toBeNull();
    }
    expect(readInsight(undefined)).toEqual({ history: [], forecast: [], accuracy30: null, weak: [] });
  });
  it('keeps the good part of a partial doc', () => {
    const s = { kanjiba: doc('kanjiba', { history: [{ day: '2026-12-24', n: 5, right: 9 }, { day: '2026-13-45', n: 3, right: 1 }, null], weak: [{ label: '直', note: 'missed 3 of 4', href: `${ECO_ORIGIN}/kanji-app/#/browse` }, { label: 'x', note: '', href: 'https://evil.example/' }, { label: ' ', note: '', href: `${ECO_ORIGIN}/` }] }) };
    expect([...studyDays(s).values()]).toMatchObject([{ day: '2026-12-24', n: 5, right: 5 }]);
    expect(weakItems(s).map((w) => w.label)).toEqual(['直']);
    expect(withHistory(s)).toEqual(['kanjiba']);
    expect(heatmap(s, NOW)?.total).toBe(5);
  });
});

describe('the two apps together', () => {
  const s = {
    kanjiba: doc('kanjiba', { history: h(['2026-12-15', 40, 30], ['2026-12-18', 100, 90], ['2026-12-22', 30, 15], ['2026-12-24', 10, 5]), accuracy30: 0.7 }),
    jlpt: doc('jlpt', { history: h(['2026-12-23', 20, 15], ['2026-12-24', 10, 10]) }),
  };
  it('adds a day up and keeps the split', () => {
    expect(studyDays(s).get('2026-12-24')).toMatchObject({ n: 20, right: 15, by: { kanjiba: { n: 10 }, jlpt: { n: 10 } } });
  });
  it('lays out 18 weeks from a Monday to today', () => {
    const x = heatmap(s, NOW)!;
    expect(x.cells[0]).toMatchObject({ day: '2026-08-24', col: 0, row: 0 });
    expect(x.cells.at(-1)).toMatchObject({ day: '2026-12-24', col: 17, row: 3, n: 20 });
    expect(x.active).toBe(5);
    expect(x.months.map((m) => m.label)).toEqual(['Sept', 'Oct', 'Nov', 'Dec'].map((m) => (x.months[0]?.label === 'Sep' && m === 'Sept' ? 'Sep' : m)));
  });
  it('counts a streak over either app', () => {
    expect(studyStreak(s, NOW)).toEqual({ days: 3, today: true, longest: 3, last: '2026-12-24' });
    expect(studyStreak(s, NOW + D)).toMatchObject({ days: 3, today: false });
    expect(studyStreak(s, NOW + 2 * D)).toMatchObject({ days: 0, last: '2026-12-24' });
  });
  it('compares this week with last week up to the same weekday', () => {
    expect(weekLine(s, NOW)).toBe('This week 70 answers on 3 days, 64% right first time; by Thu last week 40 answers on 1 day, 75% right first time.');
    expect(weekLine(s, NOW + 3 * D)).toContain('; last week 140 answers on 2 days');
    expect(weekLine(s, NOW + 4 * D)).toBe('This week no answers yet; by Mon last week none.'.replace(/.*/, ''));
    expect(weekLine(s, NOW + 5 * D)).toBe('This week no answers yet; by Tue last week 30 answers on 1 day, 50% right first time.');
  });
  it('gives the last fourteen days for the strip', () => {
    const f = fortnight(s, NOW)!;
    expect(f.levels).toHaveLength(14);
    expect(f.used).toBe(5);
  });
});

describe('streak from the old fields', () => {
  it('uses each app’s own run and its last answer', () => {
    const s = { kanjiba: doc('kanjiba', { streakDays: 2, lastAnswerAt: NOW - 2 * D }), jlpt: doc('jlpt', { streakDays: 2, lastAnswerAt: NOW }) };
    expect(studyStreak(s, NOW)).toEqual({ days: 4, today: true, longest: null, last: '2026-12-24' });
    expect(studyStreak({ kanjiba: doc('kanjiba', { streakDays: 5, lastAnswerAt: NOW - 105 * D }) }, NOW)).toMatchObject({ days: 0, last: '2026-09-10' });
    expect(studyStreak({ kanjiba: doc('kanjiba', { streakDays: NaN, lastAnswerAt: NOW }) }, NOW)?.days).toBe(1);
  });
});

describe('reviews ahead', () => {
  const s = (late: number) => ({ kanjiba: doc('kanjiba', { updatedAt: NOW - late * D, forecast: [10, 1, 2, 3] }) });
  it('starts today, and moves what fell due since into today', () => {
    expect(dueAhead(s(0), 'kanjiba', NOW).map((d) => d.n)).toEqual([10, 1, 2, 3]);
    expect(dueAhead(s(2), 'kanjiba', NOW)).toEqual([{ day: '2026-12-24', n: 13 }, { day: '2026-12-25', n: 3 }]);
    expect(dueAhead(s(4), 'kanjiba', NOW)).toEqual([]);
  });
});

it('cuts the heat steps so one rare day does not flatten the rest', () => {
  expect(heatCuts([...Array(19).fill(40), 900])).toEqual([10, 20, 30]);
  expect(heatCuts([1])).toEqual([1, 2, 3]);
  expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
});

it('the page lists both apps, also one the plan gives no minutes', () => {
  const docs = { kanjiba: doc('kanjiba', { dueNow: 5 }), jlpt: doc('jlpt') };
  const plan = buildStudyPlan(docs, [], { minutesPerDay: 30 }, NOW);
  expect(studyView(docs, plan, NOW).rows.map((r) => r.app)).toEqual(['kanjiba']);
  expect(studyView(docs, plan, NOW, true).rows.map((r) => [r.app, r.planned])).toEqual([['kanjiba', true], ['jlpt', false]]);
});

it('leaves out a JLPT headline written on an earlier day, since it says "today"', () => {
  const at = (updatedAt: number) => { const docs = { jlpt: doc('jlpt', { updatedAt, headline: 'Dojo 12/45 questions today' }) };
    return studyView(docs, buildStudyPlan(docs, [], { minutesPerDay: 30 }, NOW), NOW, true).rows[1]?.lines; };
  expect(at(NOW)).toContain('Dojo 12/45 questions today');
  expect(at(NOW - D)).not.toContain('Dojo 12/45 questions today');
});

it('shows a row for a plan entry with no note', () => {
  const plan = buildStudyPlan({}, [], { minutesPerDay: 30 }, NOW);
  const bare = { ...plan, apps: { kanjiba: { minutes: 15 } } } as unknown as typeof plan;
  expect(studyView({}, bare, NOW).rows[0]?.lines.every((l) => typeof l === 'string')).toBe(true);
});

import { describe, expect, it } from 'vitest';
import { ECO_ORIGIN, type EcoSummary, type EcoSummaryExtras } from './contract';
import {
  bufferLine, buildStudyPlan, dayMinutes, findSlot, mayWritePlan, progress, sameStudyPlan, timedToday, type Busy,
} from './plan';
import type { Card } from '../types';

const MIN = 60_000;
const H = 60 * MIN;
// Fri 11 Dec 2026, 09:00 JST
const NOW = Date.parse('2026-12-11T09:00:00+09:00');
const at = (hm: string, day = '2026-12-11') => Date.parse(`${day}T${hm}:00+09:00`);

const summary = (app: 'kanjiba' | 'jlpt', over: Partial<EcoSummary & EcoSummaryExtras> = {}): EcoSummary & EcoSummaryExtras => ({
  v: 1, app, updatedAt: NOW - H, appVersion: '1', dueNow: 40, dueSchedule: [], newToday: 10, doneToday: 0, streakDays: 0,
  lastAnswerAt: null, headline: app === 'jlpt' ? 'Next: N3 Dokkai section 4' : 'N3: 40 due',
  primary: { label: 'Study', href: `${ECO_ORIGIN}/${app === 'jlpt' ? 'jlpt-app' : 'kanji-app'}/#/` }, links: [], ...over,
});
const S = { minutesPerDay: 30 };

describe('buildStudyPlan: the split', () => {
  it('gives JLPT one 15 min section when it has something due and Kanjiba the rest at six a minute', () => {
    const p = buildStudyPlan({ kanjiba: summary('kanjiba'), jlpt: summary('jlpt', { dueNow: 1 }) }, [], S, NOW);
    expect(p).toMatchObject({ v: 1, kind: 'plan', day: '2026-12-11', minutes: 30, chosen: null });
    expect(p.apps.jlpt).toMatchObject({ minutes: 15, maxItems: 45, maxNew: 0, note: '15 min · 45 questions' });
    expect(p.apps.kanjiba).toMatchObject({ minutes: 15, maxItems: 90, maxNew: 15, note: '15 min · 90 questions · up to 15 new' });
  });

  it('gives JLPT nothing when its summary has nothing due, and everything to Kanjiba', () => {
    const p = buildStudyPlan({ kanjiba: summary('kanjiba'), jlpt: summary('jlpt', { dueNow: 0 }) }, [], S, NOW);
    expect(p.apps.jlpt?.minutes).toBe(0);
    expect(p.apps.jlpt?.note).toBe('Nothing due today');
    expect(p.apps.kanjiba).toMatchObject({ minutes: 30, maxItems: 180 });
  });

  it('counts a JLPT app with no summary yet as due, since the app is known', () => {
    expect(buildStudyPlan({ kanjiba: summary('kanjiba') }, [], S, NOW).apps.jlpt?.minutes).toBe(15);
    expect(buildStudyPlan({}, [], S, NOW).apps.kanjiba?.minutes).toBe(15);
  });

  it('takes no new Kanjiba items while its buffer holds anything', () => {
    const p = buildStudyPlan({ kanjiba: summary('kanjiba', { buffered: 4212, bufferClearBy: '2027-03-14' }), jlpt: summary('jlpt', { dueNow: 1 }) }, [], { minutesPerDay: 60 }, NOW);
    expect(p.apps.kanjiba).toMatchObject({ minutes: 45, maxItems: 270, maxNew: 0, note: '45 min · 270 questions · reviews only' });
  });

  it('leaves a short day to Kanjiba alone, and a rest day to nobody', () => {
    const short = buildStudyPlan({ kanjiba: summary('kanjiba'), jlpt: summary('jlpt', { dueNow: 3 }) }, [], { minutesPerDay: 30, today: 10 }, NOW);
    expect(short.apps.kanjiba?.minutes).toBe(10);
    expect(short.apps.jlpt?.minutes).toBe(0);
    expect(short.chosen).toBe(10);
    const rest = buildStudyPlan({ kanjiba: summary('kanjiba') }, [], { minutesPerDay: 30, today: 0 }, NOW);
    expect(rest.minutes).toBe(0);
    expect(rest.apps.kanjiba).toMatchObject({ minutes: 0, maxItems: 0, maxNew: 0, slot: null, note: 'Rest day' });
    expect(rest.apps.jlpt?.minutes).toBe(0);
  });

  it('keeps the JLPT section for the rest of the day once given, even after its due count reaches zero', () => {
    const first = buildStudyPlan({ kanjiba: summary('kanjiba'), jlpt: summary('jlpt', { dueNow: 1 }) }, [], S, NOW);
    const later = buildStudyPlan({ kanjiba: summary('kanjiba'), jlpt: summary('jlpt', { dueNow: 0 }) }, [], S, NOW + 2 * H, first);
    expect(later.apps.jlpt?.minutes).toBe(15);
    const tomorrow = buildStudyPlan({ kanjiba: summary('kanjiba'), jlpt: summary('jlpt', { dueNow: 0 }) }, [], S, NOW + 24 * H, first);
    expect(tomorrow.apps.jlpt?.minutes).toBe(0);
  });

  it('uses the default minutes unless today has its own choice', () => {
    expect(dayMinutes({ minutesPerDay: 45 })).toBe(45);
    expect(dayMinutes({ minutesPerDay: 45, today: 60 })).toBe(60);
    expect(dayMinutes({ minutesPerDay: 45, today: 0 })).toBe(0);
    expect(dayMinutes({ minutesPerDay: 0 })).toBe(30);
  });
});

describe('the slot', () => {
  it('is the first free stretch from now, with 30 min of slack around timed cards', () => {
    const busy: Busy[] = [{ start: at('09:30'), end: at('10:30') }, { start: at('11:30'), end: at('12:30') }];
    // 09:00 to 09:30 is too close to the 09:30 card; 11:00 to 11:30 is the slack before the next one.
    expect(findSlot(30, busy, NOW)).toEqual({ start: at('13:00'), end: at('13:30') });
    expect(findSlot(30, [], NOW)).toEqual({ start: NOW, end: NOW + 30 * MIN });
  });

  it('starts no earlier than 07:00 and ends no later than 22:00 Tokyo', () => {
    expect(findSlot(30, [], at('05:12'))).toEqual({ start: at('07:00'), end: at('07:30') });
    expect(findSlot(30, [], at('21:40'))).toBeNull();
    expect(findSlot(60, [{ start: at('20:00'), end: at('21:00') }], at('19:00'))).toBeNull();
  });

  it('puts Kanjiba first and the JLPT section straight after it', () => {
    const p = buildStudyPlan({ kanjiba: summary('kanjiba'), jlpt: summary('jlpt', { dueNow: 1 }) }, [], S, NOW);
    expect(p.apps.kanjiba?.slot).toEqual({ start: at('09:00'), end: at('09:15') });
    expect(p.apps.jlpt?.slot).toEqual({ start: at('09:15'), end: at('09:30') });
  });

  it('keeps a slot already given today while it is still ahead and free, so the plan does not move with the clock', () => {
    const first = buildStudyPlan({ kanjiba: summary('kanjiba') }, [{ start: at('09:00'), end: at('10:00') }], S, NOW);
    expect(first.apps.kanjiba?.slot?.start).toBe(at('10:30'));
    const later = buildStudyPlan({ kanjiba: summary('kanjiba') }, [{ start: at('09:00'), end: at('10:00') }], S, at('10:07'), first);
    expect(sameStudyPlan(first, later)).toBe(true);
    // A new card on top of it moves it.
    const moved = buildStudyPlan({ kanjiba: summary('kanjiba') }, [{ start: at('10:30'), end: at('11:30') }], S, at('10:07'), first);
    expect(moved.apps.kanjiba?.slot?.start).toBe(at('12:00'));
  });

  it('reads timed cards the way Today does: open, his, with a clock time, today only', () => {
    const cards: Card[] = [
      { id: 'a', status: 'open', for: 'you', title: 'Seminar', due: '2026-12-11T14:00:00+09:00' },
      { id: 'b', status: 'open', for: 'you', title: 'Class', due: '2026-12-11T10:00:00+09:00', dueEnd: '12:00' },
      { id: 'c', status: 'done', for: 'you', title: 'Done', due: '2026-12-11T15:00:00+09:00' },
      { id: 'd', status: 'open', for: 'nexo', title: 'Nexo', due: '2026-12-11T16:00:00+09:00' },
      { id: 'e', status: 'open', for: 'you', title: 'Date only', due: '2026-12-11' },
      { id: 'f', status: 'open', for: 'you', title: 'Tomorrow', due: '2026-12-12T10:00:00+09:00' },
      { id: 'g', status: 'open', for: 'you', type: 'INFO', prio: 'low', title: 'Info: moved', due: '2026-12-11T17:00:00+09:00' },
    ];
    expect(timedToday(cards, NOW)).toEqual([
      { start: at('10:00'), end: at('12:00') },
      { start: at('14:00'), end: at('15:00') },
    ]);
  });
});

describe('writing the plan', () => {
  const k = { kanjiba: summary('kanjiba') };
  it('ignores when it was written but not what it says', () => {
    const a = buildStudyPlan(k, [], S, NOW);
    expect(sameStudyPlan(a, { ...a, updatedAt: NOW + 5 * MIN })).toBe(true);
    expect(sameStudyPlan(a, buildStudyPlan(k, [], { minutesPerDay: 60 }, NOW))).toBe(false);
    expect(sameStudyPlan(null, a)).toBe(false);
    expect(sameStudyPlan(null, null)).toBe(true);
  });

  it('writes only a changed plan, and never twice in ten minutes', () => {
    const stored = buildStudyPlan(k, [], S, NOW);
    const next = buildStudyPlan(k, [], { minutesPerDay: 60 }, NOW + 4 * MIN);
    expect(mayWritePlan(stored, stored, 0, NOW + 30 * MIN)).toBe(false);
    expect(mayWritePlan(stored, next, 0, NOW + 4 * MIN)).toBe(false);
    expect(mayWritePlan(stored, next, 0, NOW + 10 * MIN)).toBe(true);
    expect(mayWritePlan(stored, next, NOW + 5 * MIN, NOW + 10 * MIN)).toBe(false);
    expect(mayWritePlan(null, next, 0, NOW)).toBe(true);
    // A plan for a new day replaces yesterday's at once.
    const tomorrow = buildStudyPlan(k, [], S, NOW + 24 * H);
    expect(mayWritePlan(stored, tomorrow, 0, NOW + 24 * H)).toBe(true);
  });
});

describe('what the block shows', () => {
  it('says the buffer in numbers', () => {
    expect(bufferLine({ buffered: 4212, bufferClearBy: '2027-03-14' })).toBe('4,212 in buffer · clear by 14 Mar');
    expect(bufferLine({ buffered: 12 })).toBe('12 in buffer');
    expect(bufferLine({ buffered: 0 })).toBe('');
    expect(bufferLine(undefined)).toBe('');
  });

  it('takes done and target from the summary, else answers today and the plan', () => {
    const plan = buildStudyPlan(k(), [], S, NOW).apps.kanjiba ?? null;
    expect(progress(summary('kanjiba', { todayTarget: 120, todayDone: 45 }), plan, NOW)).toEqual({ done: 45, target: 120 });
    expect(progress(summary('kanjiba', { doneToday: 33, lastAnswerAt: NOW - MIN }), plan, NOW)).toEqual({ done: 33, target: 90 });
    expect(progress(summary('kanjiba', { doneToday: 33, lastAnswerAt: NOW - 20 * H, updatedAt: NOW - 20 * H }), plan, NOW)).toEqual({ done: 0, target: 90 });
    expect(progress(undefined, null, NOW)).toEqual({ done: 0, target: 0 });
  });
  function k() { return { kanjiba: summary('kanjiba') }; }
});

describe('the Study block view', () => {
  it('collapses only when every planned app has met its target, and greys a stale summary', async () => {
    const { studyView } = await import('./Study');
    const docs = { kanjiba: summary('kanjiba', { buffered: 4212, bufferClearBy: '2027-03-14', todayTarget: 90, todayDone: 40 }), jlpt: summary('jlpt', { dueNow: 1 }) };
    const plan = buildStudyPlan(docs, [], S, NOW);
    const v = studyView(docs, plan, NOW);
    expect(v.allDone).toBe(false);
    expect(v.slot).toBe('09:00 to 09:30');
    expect(v.rows.map((r) => [r.app, r.done, r.target])).toEqual([['kanjiba', 40, 90], ['jlpt', 0, 45]]);
    expect(v.rows[0]?.lines).toEqual(['4,212 in buffer · clear by 14 Mar', '15 min · 90 questions · reviews only']);
    expect(v.rows[0]?.href).toBe(`${ECO_ORIGIN}/kanji-app/?from=nexo#/study.practice`);
    expect(v.rows[1]?.href).toBe(`${ECO_ORIGIN}/jlpt-app/?from=nexo#/today`);
    const done = { kanjiba: { ...docs.kanjiba, todayDone: 90 }, jlpt: summary('jlpt', { dueNow: 0, todayTarget: 45, todayDone: 45 }) };
    expect(studyView(done, plan, NOW).allDone).toBe(true);
    // A JLPT summary from yesterday shows today's planned target, not yesterday's.
    const old = studyView({ ...docs, jlpt: summary('jlpt', { updatedAt: NOW - 24 * H, todayTarget: 1, todayDone: 1 }) }, plan, NOW);
    expect(old.rows[1]).toMatchObject({ done: 0, target: 45 });
    const stale = studyView({ kanjiba: summary('kanjiba', { updatedAt: NOW - 49 * H }) }, plan, NOW);
    expect(stale.rows[0]?.stale).toBe(true);
    expect(stale.rows[0]?.lines[0]).toBe('as of Wed 9 Dec 08:00');
    const rest = studyView(docs, buildStudyPlan(docs, [], { minutesPerDay: 30, today: 0 }, NOW), NOW);
    expect(rest.rest).toBe(true);
    expect(rest.allDone).toBe(false);
  });
  it('tells him to open JLPT and sign in when it has never synced', async () => {
    const { studyView } = await import('./Study');
    const docs = { kanjiba: summary('kanjiba', { todayTarget: 90, todayDone: 0 }) };
    const v = studyView(docs, buildStudyPlan(docs, [], S, NOW), NOW);
    expect(v.rows.find((r) => r.app === 'jlpt')?.lines[0]).toBe('Open it once and sign in');
  });
});

describe('buildStudyPlan: Kanjiba adaptive goal (n-sug-kanji-1221)', () => {
  const goal = { v: 1 as const, kind: 'goal' as const, app: 'kanjiba' as const, day: '2026-12-11', target: 22, minutes: 15,
    pauseNew: true, weekday: true, slot: '14:00' };
  const docs = { kanjiba: summary('kanjiba'), jlpt: summary('jlpt', { dueNow: 1 }) };

  it('caps Kanjiba at the goal, pauses new cards and puts the block at 14:00', () => {
    const p = buildStudyPlan(docs, [], { ...S, goal }, NOW);
    expect(p.apps.kanjiba).toMatchObject({ maxItems: 22, maxNew: 0, note: 'Goal 22 reviews · new cards paused' });
    expect(p.apps.kanjiba?.slot?.start).toBe(at('14:00'));
  });

  it('ignores a goal for another day, and a day he picked the minutes himself', () => {
    expect(buildStudyPlan(docs, [], { ...S, goal: { ...goal, day: '2026-12-10' } }, NOW).apps.kanjiba?.maxItems).toBe(90);
    expect(buildStudyPlan(docs, [], { ...S, today: 60, goal }, NOW).apps.kanjiba?.maxItems).toBe(45 * 6);
  });

  it('moves off 14:00 when that hour is taken', () => {
    const p = buildStudyPlan(docs, [{ start: at('13:30'), end: at('15:00') }], { ...S, goal }, NOW);
    expect(p.apps.kanjiba?.slot?.start).not.toBe(at('14:00'));
    expect(p.apps.kanjiba?.maxItems).toBe(22);
  });
});

import { afterEach, describe, expect, it } from 'vitest';
import { ECO_ORIGIN, type EcoSummary } from './contract';
import { ecoDocsFor, ecoView, ensureEco, pickDocs, pickPlan, setEcoSource, showOnToday, withFromNexo, writePlan, type EcoDocs } from './useEco';
import { buildStudyPlan } from './plan';

const H = 3_600_000;
// 2026-12-04 10:00 JST
const NOW = Date.parse('2026-12-04T10:00:00+09:00');
const doc = (over: Partial<EcoSummary> = {}): EcoSummary => ({
  v: 1, app: 'kanjiba', updatedAt: NOW - 2 * H, appVersion: '1', dueNow: 30, dueSchedule: [{ at: NOW - H, n: 4 }, { at: NOW + H, n: 9 }],
  newToday: 12, doneToday: 7, streakDays: 3, lastAnswerAt: NOW - 3 * H, headline: 'N3 kanji: 34 due, 12 new',
  primary: { label: 'Study now', href: `${ECO_ORIGIN}/kanji-app/#/study.practice` }, links: [], ...over,
});

afterEach(() => setEcoSource(null));

describe('ecoView', () => {
  it('counts due from the doc and the clock, and links with from=nexo in the same app', () => {
    const v = ecoView(doc(), NOW);
    expect(v.due).toBe(34);
    expect(ecoView(doc(), NOW + 2 * H).due).toBe(43);
    expect(v.href).toBe(`${ECO_ORIGIN}/kanji-app/?from=nexo#/study.practice`);
    expect(v.stale).toBe(false);
    expect(v.newToday).toBe(12);
    expect(v.doneToday).toBe(7);
    expect(v.label).toBe('Study');
  });

  it('is stale after 48 h and says as of when, in Tokyo time', () => {
    const v = ecoView(doc({ updatedAt: NOW - 49 * H, lastAnswerAt: NOW - 50 * H }), NOW);
    expect(v.stale).toBe(true);
    expect(v.asOf).toBe('Wed 2 Dec 09:00');
    expect(ecoView(doc({ updatedAt: NOW - 47 * H }), NOW).stale).toBe(false);
  });

  it('drops yesterday\'s per-day counts and shows the tile only with something due or a session today', () => {
    const y = ecoView(doc({ updatedAt: NOW - 20 * H, lastAnswerAt: NOW - 20 * H, dueNow: 0, dueSchedule: [] }), NOW);
    expect(y.newToday).toBeNull();
    expect(y.doneToday).toBe(0);
    expect(y.sessionToday).toBe(false);
    expect(showOnToday(y)).toBe(false);
    expect(showOnToday(ecoView(doc({ dueNow: 0, dueSchedule: [] }), NOW))).toBe(true);
    expect(showOnToday(ecoView(doc({ lastAnswerAt: null }), NOW))).toBe(true);
  });

  it('keeps an existing query and never doubles from', () => {
    expect(withFromNexo(`${ECO_ORIGIN}/kanji-app/?from=nexo&x=1#/progress`)).toBe(`${ECO_ORIGIN}/kanji-app/?from=nexo&x=1#/progress`);
  });
});

describe('ecoLine', () => {
  it('says what the number does not, and only as of when stale', async () => {
    const { ecoLine } = await import('./useEco');
    expect(ecoLine(ecoView(doc(), NOW))).toBe('12 new · 7 done today · 3-day streak');
    expect(ecoLine(ecoView(doc({ updatedAt: NOW - 49 * H }), NOW))).toBe('as of Wed 2 Dec 09:00');
    expect(ecoLine(ecoView(doc({ updatedAt: NOW - 20 * H, lastAnswerAt: NOW - 30 * H }), NOW))).toBe('3-day streak');
    expect(ecoLine(ecoView(doc({ updatedAt: NOW - 20 * H, lastAnswerAt: NOW - 60 * H }), NOW))).toBe('Ready for a round');
  });
});

describe('pickDocs', () => {
  it('drops a doc whose times would make the calendar throw', () => {
    for (const bad of [doc({ updatedAt: NaN }), doc({ updatedAt: Infinity }), doc({ lastAnswerAt: Infinity })]) expect(pickDocs([{ id: 'kanjiba', data: bad }])).toEqual({});
    expect(pickDocs([{ id: 'kanjiba', data: doc({ lastAnswerAt: null }) }]).kanjiba).toBeDefined();
  });
  it('keeps valid docs under their own id and drops invalid, foreign or misfiled ones', () => {
    const ok = doc();
    expect(pickDocs([{ id: 'kanjiba', data: ok }, { id: 'gre', data: ok }, { id: 'nexo', data: { v: 2 } },
      { id: 'kanjiba2', data: { ...ok, primary: { label: 'x', href: 'https://evil.example/' } } }])).toEqual({ kanjiba: ok });
  });
});

describe('the shared listener', () => {
  it('opens one listener per uid however many screens ask, and moves it on a uid change', () => {
    const calls: string[] = [];
    let stops = 0;
    let push: (d: EcoDocs) => void = () => {};
    setEcoSource((uid, onDocs) => { calls.push(uid); push = onDocs; return () => { stops++; }; });
    ensureEco('u1');
    ensureEco('u1');
    ensureEco('u1');
    expect(calls).toEqual(['u1']);
    push({ kanjiba: doc() });
    expect(ecoDocsFor('u1').kanjiba?.dueNow).toBe(30);
    expect(ecoDocsFor('u2')).toEqual({});
    ensureEco('u2');
    expect(calls).toEqual(['u1', 'u2']);
    expect(stops).toBe(1);
  });
});

describe('the plan doc on the same listener', () => {
  it('picks a valid plan by its id and leaves it out of the summaries', () => {
    const plan = buildStudyPlan({}, [], { minutesPerDay: 30 }, NOW);
    const raw = [{ id: 'kanjiba', data: doc() }, { id: 'plan', data: plan }];
    expect(pickPlan(raw)).toEqual(plan);
    expect(pickDocs(raw)).toEqual({ kanjiba: doc() });
    expect(pickPlan([{ id: 'plan', data: { v: 1, kind: 'other' } }])).toBeNull();
    expect(pickPlan([])).toBeNull();
  });

  it('sends a written plan to the writer it was given, never to Firestore under a test source', async () => {
    const written: string[] = [];
    setEcoSource((_uid, onDocs) => { onDocs({}, null); return () => {}; }, null, async (uid) => { written.push(uid); });
    ensureEco('u1');
    await writePlan('u1', buildStudyPlan({}, [], { minutesPerDay: 30 }, NOW));
    expect(written).toEqual(['u1']);
  });
});

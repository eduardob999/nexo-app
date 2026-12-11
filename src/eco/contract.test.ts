import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { dueAt, ECO_APPS, ECO_FIREBASE_VERSION, ECO_JLPT, ECO_ORIGIN, ECO_STUDY_APPS, isEcoStudyPlan, isEcoSummary, planFor, tokyoDay, type EcoStudyPlan, type EcoSummary } from './contract';

const root = resolve(import.meta.dirname, '../..');
const json = (p: string) => JSON.parse(readFileSync(resolve(root, p), 'utf8'));

/** Nexo and Kanjiba share one origin and one Firestore cache, so both must run the same Firebase SDK (CONTRACT 2.1). */
describe('eco contract', () => {
  it('pins firebase exactly to ECO_FIREBASE_VERSION, in package.json and in node_modules', () => {
    expect(json('package.json').dependencies.firebase).toBe(ECO_FIREBASE_VERSION);
    expect(json('node_modules/firebase/package.json').version).toBe(ECO_FIREBASE_VERSION);
  });

  const doc: EcoSummary = {
    v: 1, app: 'kanjiba', updatedAt: 1000, appVersion: '1.0.0', dueNow: 3,
    dueSchedule: [{ at: 2000, n: 2 }, { at: 5000, n: 4 }], newToday: 5, doneToday: 0, streakDays: 2, lastAnswerAt: null,
    headline: 'N3 kanji: 3 due', primary: { label: 'Study now', href: `${ECO_ORIGIN}/kanji-app/#/` }, links: [],
  };

  it('accepts a valid summary and rejects a foreign link or a future version', () => {
    expect(isEcoSummary(doc)).toBe(true);
    expect(isEcoSummary({ ...doc, v: 2 })).toBe(false);
    expect(isEcoSummary({ ...doc, primary: { label: 'x', href: 'https://evil.example/' } })).toBe(false);
    expect(isEcoSummary(null)).toBe(false);
  });

  it('counts due items from the doc and the clock alone', () => {
    expect(dueAt(doc, 1500)).toBe(3);
    expect(dueAt(doc, 2000)).toBe(5);
    expect(dueAt(doc, 9000)).toBe(9);
  });

  const plan: EcoStudyPlan = {
    v: 1, kind: 'plan', day: '2026-12-11', updatedAt: 1, minutes: 30,
    apps: { kanjiba: { minutes: 30, maxItems: 180, maxNew: 0, slot: null, focus: null, note: '30 min · 180 questions · reviews only' } },
  };

  it('v1.1: knows JLPT as a study app, with the same entry in ECO_APPS', () => {
    expect(ECO_STUDY_APPS).toEqual(['kanjiba', 'jlpt']);
    expect(ECO_APPS.jlpt).toEqual(ECO_JLPT);
    expect(ECO_JLPT.base).toBe(`${ECO_ORIGIN}/jlpt-app/`);
    expect(isEcoSummary({ ...doc, app: 'jlpt' })).toBe(true);
  });

  it('v1.1: tells the plan doc from a summary, both ways', () => {
    expect(isEcoStudyPlan(plan)).toBe(true);
    expect(isEcoSummary(plan)).toBe(false);
    expect(isEcoStudyPlan(doc)).toBe(false);
    expect(isEcoStudyPlan({ ...plan, apps: null })).toBe(false);
  });

  it('v1.1: a plan counts only on its own Tokyo day', () => {
    const noonJst = Date.parse('2026-12-11T12:00:00+09:00');
    expect(tokyoDay(Date.parse('2026-12-10T15:30:00Z'))).toBe('2026-12-11');
    expect(planFor(plan, 'kanjiba', noonJst)?.maxItems).toBe(180);
    expect(planFor(plan, 'jlpt', noonJst)).toBeNull();
    expect(planFor(plan, 'kanjiba', noonJst + 86_400_000)).toBeNull();
    expect(planFor(null, 'kanjiba', noonJst)).toBeNull();
  });
});

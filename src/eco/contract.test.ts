import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { dueAt, ECO_FIREBASE_VERSION, ECO_ORIGIN, isEcoSummary, type EcoSummary } from './contract';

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
});

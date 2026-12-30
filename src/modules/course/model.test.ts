import { describe, expect, it } from 'vitest';
import { isEcoSummary, dueAt } from '../../eco/contract';
import { COURSE_FIXTURE as L } from './fixture';
import { diagnose, diagnoseAgain, diagnosis, offersDiagnosis, skipDiagnosis, answer, blocks, courseSummary, dueNow, EMPTY, finish, GAPS, inline, changes, moveTo, nextDue, nextLesson, stepAt, streak, toLessons, toProgress } from './model';

const T = Date.parse('2026-12-24T23:30:00+09:00');
const DAY = 86_400_000;

describe('the course', () => {
  it('gives the questions of a finished lesson back the next day, in Tokyo days', () => {
    const p = finish(EMPTY, L[0]!, T);
    expect(dueNow(L, p, T)).toHaveLength(0);
    expect(dueNow(L, p, T + 31 * 60_000).map((r) => r.id)).toEqual(['l01r1', 'l01r2']);   // one minute past midnight
    expect(nextLesson(L, p)?.id).toBe('l02');
  });
  it('spaces what is known and starts over what is not', () => {
    let p = finish(EMPTY, L[0]!, T);
    let t = T;
    const seen: string[] = [];
    for (let i = 0; i < 7; i++) { p = answer(p, 'l01r1', true, t); seen.push(p.recall.l01r1!.d); t = Date.parse(`${p.recall.l01r1!.d}T12:00:00+09:00`); }
    expect(seen[0]).toBe('2026-12-27');
    expect(p.recall.l01r1).toMatchObject({ b: GAPS.length - 1, n: 7, m: 0 });
    p = answer(p, 'l01r1', false, T);
    expect(p.recall.l01r1).toEqual({ b: 0, d: '2026-12-25', n: 8, m: 1 });
  });
  it('leaves the schedule alone when a lesson is read again', () => {
    const p = answer(finish(EMPTY, L[0]!, T), 'l01r1', true, T);
    expect(finish(p, L[0]!, T + DAY).recall.l01r1).toEqual(p.recall.l01r1);
    expect(finish(p, L[0]!, T + DAY).done.l01).toBe(T);
  });
  it('opens a lesson where he left it, and at the start when it got shorter or was finished', () => {
    expect(stepAt(L[0]!, moveTo(EMPTY, 'l01', 2))).toBe(2);
    expect(stepAt(L[0]!, moveTo(EMPTY, 'l01', 9))).toBe(0);
    expect(stepAt(L[0]!, finish(moveTo(EMPTY, 'l01', 2), L[0]!, T))).toBe(0);
  });
  it('does not ask a question whose lesson went away', () => {
    const p = finish(EMPTY, L[0]!, T);
    expect(dueNow(L.slice(1), p, T + DAY)).toHaveLength(0);
    expect(nextDue(L.slice(1), p)).toBeNull();
    expect(nextDue(L, p)).toBe('2026-12-25');
  });
  it('saves only what changed, so a page left open undoes nothing', () => {
    const base = finish(EMPTY, L[0]!, T);
    const a = answer(base, 'l01r1', true, T + DAY);
    const b = finish(base, L[1]!, T + DAY);
    expect(changes(base, a)).toEqual({ done: {}, at: {}, recall: { l01r1: a.recall.l01r1 }, days: { '2026-12-25': { n: 1, l: 0 } }, last: T + DAY, diag: {} });
    const second = changes(base, b);
    expect(Object.keys(second.done)).toEqual(['l02']);
    expect(second.recall.l01r1).toBeUndefined();
    expect(second.days).toEqual({ '2026-12-25': { n: 0, l: 1 } });
    expect(changes(a, answer(a, 'l01r1', true, T + DAY)).days).toEqual({ '2026-12-25': { n: 1, l: 0 } });
    expect(changes(base, base)).toMatchObject({ done: {}, at: {}, recall: {}, days: {} });
  });
  it('counts days in a row, today or not yet', () => {
    const p = finish(finish(EMPTY, L[0]!, T - DAY), L[1]!, T);
    expect(streak(p, T)).toBe(2);
    expect(streak(p, T + DAY)).toBe(2);
    expect(streak(p, T + 2 * DAY)).toBe(0);
  });
  it('writes a summary the rest of Nexo accepts', () => {
    const s = courseSummary(L, skipDiagnosis(EMPTY), T);
    expect(isEcoSummary(s)).toBe(true);
    expect(s).toMatchObject({ app: 'course', headline: 'Lesson 1 of 5 · 5 min', todayTarget: 1, todayDone: 0, dueNow: 0, newToday: 1 });
    const after = courseSummary(L, finish(EMPTY, L[0]!, T), T);
    expect(after).toMatchObject({ todayDone: 1, dueNow: 0, newToday: 0 });
    expect(dueAt(after, T + DAY)).toBe(2);
    expect(JSON.stringify(after)).not.toContain('yeast');
  });
  it('has nothing for today when all lessons are done and nothing is due', () => {
    const p = L.reduce((q, l) => finish(q, l, T), EMPTY);
    expect(courseSummary(L, { ...p, days: {} }, T)).toMatchObject({ headline: 'All lessons done', todayTarget: 0 });
  });
  it('drops what it cannot show and keeps the rest', () => {
    const raw = [{ ...L[1]!, steps: [{ kind: 'video' }, ...L[1]!.steps] }, { ...L[0]!, recall: undefined, sources: 'x' }, { id: 'bad' }, null, { ...L[2]!, steps: [{ kind: 'choice', q: 'q', why: 'w', options: ['a', 'b'], answer: 5 }] }];
    const ls = toLessons(raw);
    expect(ls.map((l) => l.id)).toEqual(['l01', 'l02']);
    expect(ls[1]!.steps).toHaveLength(3);
    expect(ls[0]).toMatchObject({ recall: [], sources: [] });
    expect(toProgress({ done: { a: 1, b: 'x' }, recall: { q: { b: 0, d: 'soon', n: 1, m: 0 } }, days: 3 })).toEqual({ ...EMPTY, done: { a: 1 } });
    expect(toProgress(undefined)).toEqual(EMPTY);
  });
  it('reads the small text format', () => {
    expect(inline('a **b** *c* `d*e` 2 * 3 * 4')).toEqual([{ t: 'text', s: 'a ' }, { t: 'b', s: 'b' }, { t: 'text', s: ' ' }, { t: 'i', s: 'c' }, { t: 'text', s: ' ' }, { t: 'code', s: 'd*e' }, { t: 'text', s: ' 2 * 3 * 4' }]);
    expect(blocks('One\ntwo\n\nThen\n- a\n  more\n- b')).toEqual([
      { t: 'p', c: [{ t: 'text', s: 'One two' }] }, { t: 'p', c: [{ t: 'text', s: 'Then' }] }, { t: 'ul', items: [[{ t: 'text', s: 'a more' }], [{ t: 'text', s: 'b' }]] },
    ]);
  });
});

describe('the diagnosis', () => {
  it('opens the course, asks each lesson once, and resumes where it stopped', () => {
    expect(offersDiagnosis(L, EMPTY)).toBe(true);
    expect(diagnosis(L, EMPTY)).toMatchObject({ total: 5, answered: 0, known: 0 });
    const p = toProgress(JSON.parse(JSON.stringify(diagnose(EMPTY, L[0]!, true, T))));
    expect(diagnosis(L, p)).toMatchObject({ total: 5, answered: 1, known: 1 });
    expect(diagnosis(L, p).next?.id).toBe('l02');
    expect(courseSummary(L, p, T).headline).toBe('Diagnosis \u00b7 1 of 5');
  });
  it('does not teach what he knows, and teaches it after all when a later question is missed', () => {
    let p = diagnose(diagnose(EMPTY, L[0]!, true, T), L[1]!, false, T);
    expect(nextLesson(L, p)?.id).toBe('l02');
    expect(Object.keys(p.recall)).toEqual(['l01r1', 'l01r2']);
    expect(p.recall.l01r2!.d < p.recall.l01r1!.d).toBe(true);        // the one not asked comes back sooner
    p = answer(p, 'l01r2', false, T + 4 * DAY, 'l01');
    expect(nextLesson(L, p)?.id).toBe('l01');
    expect(changes(diagnose(EMPTY, L[0]!, true, T), p).diag).toMatchObject({ l01: 0 });
  });
  it('puts a wrong tap right, without counting the answer twice', () => {
    const p = diagnose(EMPTY, L[0]!, true, T);
    const q = diagnoseAgain(p, L[0]!, false, T);
    expect(nextLesson(L, q)?.id).toBe('l01');
    expect(q.days).toEqual(p.days);
    expect(q.recall).toEqual({});                                     // nothing asked before he reads it
    expect(changes(p, q).gone).toEqual(['l01r1', 'l01r2']);
    expect(changes(q, p).gone).toBeUndefined();
    const since = answer(p, 'l01r2', true, T + 4 * DAY, 'l01');
    expect(Object.keys(diagnoseAgain(since, L[0]!, false, T).recall)).toEqual(['l01r2']);   // answered since: kept
    expect(diagnosis(L, q)).toMatchObject({ answered: 1, known: 0 });
    expect(diagnoseAgain(q, L[0]!, true, T)).toEqual(p);
  });
  it('can be skipped, and the skip is saved', () => {
    const p = skipDiagnosis(EMPTY);
    expect(offersDiagnosis(L, p)).toBe(false);
    expect(changes(EMPTY, p).skip).toBe(true);
    expect(toProgress({ skip: true }).skip).toBe(true);
    expect('skip' in changes(p, p)).toBe(false);
  });
  it('leaves what he already read out of it, and keeps that progress', () => {
    const p = finish(EMPTY, L[0]!, T);
    expect(diagnosis(L, p)).toMatchObject({ total: 4, answered: 0 });
    expect(diagnose(p, L[1]!, true, T).recall.l01r1).toEqual(p.recall.l01r1);
  });
});

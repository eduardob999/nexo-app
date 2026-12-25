import { describe, expect, it } from 'vitest';
import { alsoDone } from './also';
import type { LogEvent, TaskType } from './model';

const task = (id: string, en: string, active = true): TaskType => ({ id, names: { en, es: '', ja: '' }, icon: '', category: 'rooms', freq: { times: 1, perDays: 7 }, mode: 'measured', priorMinutes: 10, active });
const TASKS = [task('platos-cena', 'Wash the dinner dishes'), task('basura', 'Take out the rubbish'), task('bento', 'Pack the bento boxes'), task('ropa', 'Do the laundry'), task('clean-the-oven-x1', 'Clean the oven'), task('polvo', 'Dust the furniture', false)];
const now = 1_000_000_000_000;
const ids = (note: string | undefined, log: LogEvent[] = []) => alsoDone(note, TASKS, 'platos-cena', log, 'a', now).map((x) => x.id);

describe('a chore named in the comment of another', () => {
  it('is offered when the comment says it was done too', () => {
    expect(ids('I also took down the trash')).toEqual(['basura']);
    expect(ids('Also prepared the lunch for tomorrow')).toEqual(['bento']);
    expect(ids('También boté la basura y lavé la ropa')).toEqual(['basura', 'ropa']);
    expect(ids('cleaned the oven too')).toEqual(['clean-the-oven-x1']);
  });
  it('is not when it is only mentioned, is the chore itself, is off, or was just logged', () => {
    expect(ids('the trash smells')).toEqual([]);
    expect(ids(undefined)).toEqual([]);
    expect(ids('also washed the dishes')).toEqual([]);
    expect(ids('also dusted the shelf')).toEqual([]);
    const done = (uid: string, ago: number): LogEvent => ({ id: 'e', taskId: 'basura', uid, kind: 'done', at: now - ago * 3_600_000, minutes: 5, planned: true });
    expect(ids('I also took down the trash', [done('a', 1)])).toEqual([]);
    expect(ids('I also took down the trash', [done('b', 1), done('a', 20)])).toEqual(['basura']);
  });
});

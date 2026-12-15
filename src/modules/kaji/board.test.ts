import { describe, expect, it } from 'vitest';
import { dayBoard, suggestFor } from './board';
import { balance } from './burden';
import { kajiFixture, NOW } from './fixture';
import { DEFAULT_SETTINGS, type LogEvent } from './model';
import { newTaskFrom } from './quicklog';
import { dayKey, DAY } from './time';

const { data } = kajiFixture();
const done = (uid: string, daysAgo: number, id = `${uid}${daysAgo}`): LogEvent => ({ id, taskId: 'cena', uid, kind: 'done', at: NOW - daysAgo * DAY, minutes: 30, planned: true });

describe('day board', () => {
  it('rotates instead of following whoever does it most (nmxnw94wgzmm)', () => {
    const log = [1, 2, 3, 4, 5, 6, 8, 9].map((d) => done('a', d)).concat([7].map((d) => done('b', d)));
    expect(suggestFor('cena', NOW, log, data.tasks, data.members, [])).toEqual({ uid: 'b', why: 'yourTurn' });
  });
  it('on an even count, suggests whoever did it longest ago', () => {
    const log = [done('a', 1), done('b', 3)];
    expect(suggestFor('cena', NOW, log, data.tasks, data.members, [])?.uid).toBe('b');
  });
  it('a chore only one person can do is always theirs', () => {
    const tasks = data.tasks.map((x) => (x.id === 'cena' ? { ...x, who: ['a'] } : x));
    const log = [1, 2, 3].map((d) => done('a', d));
    expect(suggestFor('cena', NOW, log, tasks, data.members, [])).toEqual({ uid: 'a', why: 'onlyOne' });
  });
  it('lists a one-off on its day, keeps it when late, and drops it once done', () => {
    const task = { ...newTaskFrom('Fix the shelf', '', 'rooms', 15, NOW), once: dayKey(NOW - DAY) };
    const tasks = [...data.tasks, task];
    const first = dayBoard([], tasks, data.log, data.members, NOW)[0]!;
    expect(first.rows.map((r) => r.task.id)).toEqual([task.id]);
    expect(first.rows[0]!.suggestion?.why).toBe('fairShare');
    const log = [...data.log, { ...done('a', 0, 'z'), taskId: task.id }];
    expect(dayBoard([], tasks, log, data.members, NOW)[0]!.rows).toEqual([]);
  });
  it('credits the bonus to the one who did what was suggested', () => {
    const plain = balance([done('a', 1)], data.tasks, data.estimates, data.members, NOW, DEFAULT_SETTINGS);
    const bonus = balance([{ ...done('a', 1), bonus: true }], data.tasks, data.estimates, data.members, NOW, DEFAULT_SETTINGS);
    expect(bonus.perUid.a!.burden).toBeCloseTo(plain.perUid.a!.burden * 1.2);
  });
});

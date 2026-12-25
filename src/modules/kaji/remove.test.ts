import { describe, expect, it, vi } from 'vitest';
import { subscribeFlash, type Toast } from '../../toast';
import { balance } from './burden';
import { currentTasks } from './catalog';
import { kajiFixture } from './fixture';
import type { TaskType } from './model';
import { newTaskFrom } from './quicklog';
import { canPutAway, putAway, putBack, removeChore, removeDone } from './remove';

const { data, actions } = kajiFixture();
const oneOff = newTaskFrom('Made onigiri', '🍙', 'kitchen', 20, 1);

describe('removing what is finished', () => {
  it('offers to put away only chores no plan depends on', () => {
    expect(canPutAway(oneOff)).toBe(true);
    expect(canPutAway(data.tasks.find((x) => x.id === 'cena')!)).toBe(false);
    expect(canPutAway(data.tasks.find((x) => x.id === 'platos')!)).toBe(true);       // switched off by the split
    expect(canPutAway(putAway(oneOff, 5))).toBe(false);
  });
  it('comes back as it was, and an old split chore stays switched off', () => {
    expect(putBack(putAway(oneOff, 5))).toEqual(oneOff);
    const old = data.tasks.find((x) => x.id === 'platos')!;
    expect(putBack(putAway(old, 5))).toEqual(old);
  });
  it('leaves the balance alone, and the catalog migration does not bring it back', () => {
    const tasks: TaskType[] = [...data.tasks, oneOff];
    const log = [...data.log, { id: 'z', taskId: oneOff.id, uid: 'a', kind: 'done' as const, at: data.now - 3_600_000, minutes: 20, planned: false }];
    const after = currentTasks(tasks.map((x) => (canPutAway(x) ? putAway(x, 5) : x)));
    const bal = (ts: TaskType[]) => balance(log, ts, data.estimates, data.members, data.now, data.settings);
    expect(bal(after)).toEqual(bal(tasks));
    expect(after.filter((x) => x.removed).map((x) => x.id)).toEqual(tasks.filter(canPutAway).map((x) => x.id));
    expect(after.some((x) => x.removed && x.active)).toBe(false);
  });
  it('deletes the record, and Undo writes the same record again', () => {
    let toast: Toast | undefined;
    const off = subscribeFlash((x) => { toast = x; });
    const undo = vi.fn(async () => {}), restoreLog = vi.fn(async () => {}), saveTask = vi.fn(async () => {});
    const act = { ...actions, undo, restoreLog, saveTask };
    const e = data.log[0]!;
    removeDone(act, 'en', e, 'Make dinner');
    expect(undo).toHaveBeenCalledWith(e.id);
    toast!.action!.run();
    expect(restoreLog).toHaveBeenCalledWith(e);
    removeChore(act, 'en', oneOff, 'Made onigiri');
    toast!.action!.run();
    expect(saveTask).toHaveBeenLastCalledWith(oneOff, expect.objectContaining({ id: oneOff.id, active: false }));
    off();
  });
});

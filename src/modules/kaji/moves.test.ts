import { describe, expect, it } from 'vitest';
import type { PlannedItem } from './model';
import { addMoves, applyMoves } from './moves';

const item = (id: string, uid: string, start: number, pinned = false): PlannedItem => ({ id, taskId: id, uid, start, end: start + 10, ...(pinned ? { pinned } : {}) });

describe('moves kept on the phone', () => {
  it('changes only the chores it names, on whatever week it is given', () => {
    const moves = [{ id: 'a', to: { uid: 'you', start: 100, end: 110 } }, { id: 'b' }];
    const theirs = [item('a', 'me', 0), item('b', 'me', 20), item('c', 'me', 500, true), item('d', 'you', 60)];
    expect(applyMoves(theirs, moves)).toEqual([{ ...item('a', 'you', 100), pinned: true }, item('c', 'me', 500, true), item('d', 'you', 60)]);
    expect(applyMoves(applyMoves(theirs, moves), moves)).toEqual(applyMoves(theirs, moves));
  });
  it('keeps the last move of a chore', () => {
    expect(addMoves([{ id: 'a', to: { uid: 'me', start: 1, end: 2 } }, { id: 'b' }], [{ id: 'a' }])).toEqual([{ id: 'b' }, { id: 'a' }]);
  });
});

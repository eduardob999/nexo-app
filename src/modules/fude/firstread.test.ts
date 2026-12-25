import { describe, expect, it } from 'vitest';
import { onceRead } from './firstread';

describe('onceRead', () => {
  const snap = (n: number, fromCache: boolean, changes = n) => ({ n, empty: n === 0, metadata: { fromCache }, docChanges: () => Array(changes).fill(0) });
  const run = (...s: ReturnType<typeof snap>[]) => { const got: number[] = []; const f = onceRead<ReturnType<typeof snap>>((x) => got.push(x.n)); s.forEach(f); return got; };
  it('holds an empty list the phone made up, and passes the empty one of the server', () => {
    expect(run(snap(0, true))).toEqual([]);
    expect(run(snap(0, true), snap(0, false))).toEqual([0]);
    expect(run(snap(0, true), snap(3, false))).toEqual([3]);
  });
  it('passes what is saved at once, then only changes', () => {
    expect(run(snap(2, true), snap(2, false, 0), snap(3, false, 1), snap(0, false, 3))).toEqual([2, 3, 0]);
  });
});

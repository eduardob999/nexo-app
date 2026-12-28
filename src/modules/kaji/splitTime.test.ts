import { describe, expect, it } from 'vitest';
import { setShare, splitTime } from './splitTime';

const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);

describe('splitTime', () => {
  it('follows the usual times and keeps the total', () => {
    expect(splitTime(30, [20, 10])).toEqual([20, 10]);
    expect(sum(splitTime(31, [10, 10, 10]))).toBe(31);
  });
  it('gives everyone at least a minute', () => {
    expect(splitTime(3, [100, 1, 1])).toEqual([1, 1, 1]);
  });
  it('moves one share and takes it from the others', () => {
    const next = setShare([20, 10, 10], 1, 20);
    expect(next[1]).toBe(20);
    expect(sum(next)).toBe(40);
    expect(setShare([5, 5], 0, 99)).toEqual([9, 1]);
  });
});

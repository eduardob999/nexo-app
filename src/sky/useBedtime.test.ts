import { describe, expect, it } from 'vitest';
import { isEvening } from './useBedtime';

describe('when the sky follows his bedtime', () => {
  it('is from 18:00 until 05:00, so a morning is never dimmed by the night before', () => {
    const at = (h: number, m = 0) => isEvening(new Date(2027, 0, 1, h, m));
    expect([at(17, 59), at(18), at(23, 30), at(0, 30), at(4, 59), at(5), at(8)]).toEqual([false, true, true, true, true, false, false]);
  });
});

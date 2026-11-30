import { describe, expect, it } from 'vitest';
import { clampMinutes, shiftTime, sliderMax, splitTime } from './timepick';

describe('time picker arithmetic', () => {
  it('reads a clock value, and an empty one as midnight', () => {
    expect(splitTime('07:05')).toEqual([7, 5]);
    expect(splitTime('')).toEqual([0, 0]);
  });
  it('steps across midnight both ways', () => {
    expect(shiftTime('23:50', 15)).toBe('00:05');
    expect(shiftTime('00:05', -15)).toBe('23:50');
  });
  it('keeps a duration between a minute and a day, with room on the slider', () => {
    expect(clampMinutes(-4)).toBe(1);
    expect(clampMinutes(5000)).toBe(1440);
    expect(sliderMax(25)).toBe(120);
    expect(sliderMax(150)).toBe(180);
  });
});

import { describe, expect, it } from 'vitest';
import { ACT, EDGE, axis, mayStart, outcome, travel } from './swipe';

describe('row swipe', () => {
  it('waits, then tells a swipe from a scroll', () => {
    expect(axis(5, 4)).toBeNull();
    expect(axis(20, 6)).toBe('x');
    expect(axis(-20, 6)).toBe('x');
    expect(axis(6, 20)).toBe('y');
    expect(axis(16, 14)).toBe('y');   // a diagonal is a scroll
  });
  it('leaves the edges to the back gesture', () => {
    expect(mayStart(EDGE - 1, 412)).toBe(false);
    expect(mayStart(412 - EDGE + 1, 412)).toBe(false);
    expect(mayStart(200, 412)).toBe(true);
  });
  it('acts only past the point, and only where there is an action', () => {
    expect(outcome(ACT - 1, true, true)).toBeNull();
    expect(outcome(ACT, true, true)).toBe('right');
    expect(outcome(-ACT, true, true)).toBe('left');
    expect(outcome(-ACT, true, false)).toBeNull();
  });
  it('follows the finger, resists past the point, hardly moves on a dead side', () => {
    expect(travel(50, true)).toBe(50);
    expect(travel(-(ACT + 100), true)).toBeCloseTo(-(ACT + 55));
    expect(Math.abs(travel(300, false))).toBeLessThan(15);
  });
});

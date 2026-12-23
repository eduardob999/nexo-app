import { describe, expect, it } from 'vitest';
import { isEcho } from './Sheet';

describe('the second tap of a double tap on a sheet', () => {
  const a = { x: 43, y: 784, t: 1000 };
  it('is the same spot straight after', () => {
    expect(isEcho(a, { x: 50, y: 780, t: 1150 })).toBe(true);
  });
  it('is not a tap elsewhere or later', () => {
    expect(isEcho(a, { x: 200, y: 784, t: 1150 })).toBe(false);
    expect(isEcho(a, { x: 43, y: 784, t: 1400 })).toBe(false);
  });
});

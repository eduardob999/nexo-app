import { describe, expect, it } from 'vitest';
import { isTrip, carried } from './trips';
import type { Card } from './types';

const c = (id: string, extra: Partial<Card>): Card => ({ id, status: 'open', for: 'you', trip: true, ...extra });

describe('isTrip', () => {
  it('recognises a trip by flag or type', () => {
    expect(isTrip(c('a', {}))).toBe(true);
    expect(isTrip({ id: 'b', status: 'open', for: 'you', type: 'TRIP' })).toBe(true);
    expect(isTrip({ id: 'c', status: 'open', for: 'you' })).toBe(false);
  });
});

describe('carried', () => {
  it('leaves out what lives in the bag, and keeps the stored place of the rest', () => {
    const list = [{ t: 'Phone' }, { t: 'Seal', got: true }, { t: 'water ' }, { t: 'Phone, charged' }];
    expect(carried(list)).toEqual([{ t: 'Seal', got: true, at: 1 }, { t: 'Phone, charged', at: 3 }]);
  });
});

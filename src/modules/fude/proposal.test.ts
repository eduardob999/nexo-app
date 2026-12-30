import { describe, expect, it } from 'vitest';
import { keptRows } from './Screen';

describe('corrections to the questions read from a photo', () => {
  const raw = JSON.stringify({ at: 't1', rows: [{ n: '1', prompt: 'corrected' }] });
  it('come back after a reload, for the same reading only', () => {
    expect(keptRows(raw, 't1')).toEqual([{ n: '1', prompt: 'corrected' }]);
    expect(keptRows(raw, 't2')).toBeNull();
    expect(keptRows(raw, undefined)).toBeNull();
    expect(keptRows('', 't1')).toBeNull();
    expect(keptRows('{"at":"t1","rows":[{}]}', 't1')).toBeNull();
  });
});

import { describe, expect, it } from 'vitest';
import { mayClose } from './Scrim';
import { wasRated } from './Sheets';

describe('a tap beside a sheet', () => {
  it('closes it only from the grey area and with nothing entered', () => {
    expect(mayClose(true, false, false)).toBe(true);
    expect(mayClose(true, true, false)).toBe(false);
    expect(mayClose(true, false, true)).toBe(false);
    expect(mayClose(false, false, false)).toBe(false);
  });
  it('counts a comment, a face and a changed answer as entered', () => {
    expect(wasRated(undefined, {})).toBe(false);
    expect(wasRated(undefined, { note: ' ' })).toBe(false);
    expect(wasRated(undefined, { note: 'took ages' })).toBe(true);
    expect(wasRated(undefined, { effort: 2 })).toBe(true);
    expect(wasRated({ effort: 2, note: 'a' }, { effort: 2, note: 'a' })).toBe(false);
    expect(wasRated({ effort: 2 }, {})).toBe(true);
  });
});

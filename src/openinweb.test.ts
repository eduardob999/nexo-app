import { describe, expect, it } from 'vitest';
import { opensInWeb } from './openinweb';

describe('opensInWeb', () => {
  it('takes ordinary pages and leaves app links on the phone', () => {
    expect(opensInWeb('https://example.org/form')).toBe(true);
    expect(opensInWeb('https://us02web.zoom.us/j/1')).toBe(false);
    expect(opensInWeb('https://www.google.com/maps/dir/?api=1')).toBe(false);
    expect(opensInWeb('mailto:a@b.c')).toBe(false);
  });
});

import { describe, expect, it } from 'vitest';
import { isWebTab } from './openinweb';

describe('isWebTab', () => {
  it('knows the app link to the Web tab and nothing else', () => {
    expect(isWebTab('https://eduardob999.github.io/nexo-app/#/web')).toBe(true);
    expect(isWebTab('https://eduardob999.github.io/nexo-app/#/card/x')).toBe(false);
    expect(isWebTab('https://example.com/nexo-app/#/web')).toBe(false);
  });
});

import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { parseHash } from '../useHash';

describe('the kanji round inside Nexo', () => {
  it('has an address of its own', () => { expect(parseHash('#/practice')).toEqual({ name: 'practice' }); });
  it('opens Kanjiba on the same site, told that it is inside, on a round without sound', () => {
    const src = readFileSync('src/eco/Practice.tsx', 'utf8');
    expect(src).toContain('?in=nexo#/study.practice-silent');
    expect(src).toContain('new URL(ECO_APPS.kanjiba.base).pathname');
  });
});

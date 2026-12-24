import { describe, expect, it } from 'vitest';
import { roleOf } from './role';
import { answered } from './modules/kaji/answered';
import type { HouseholdDoc } from './modules/kaji/household';

const house = (m: Record<string, 'owner' | 'member'>): HouseholdDoc => ({ name: 'Casa', members: m, createdAt: 1 });

describe('which app a person gets', () => {
  it('gives a plain member the guest app and the owner the full app', () => {
    const h = house({ a: 'owner', b: 'member' });
    expect(roleOf('b', 'casa', h, false)).toBe('guest');
    expect(roleOf('a', 'casa', h, false)).toBe('owner');
  });
  it('gives the full app to someone with no household, unless they are joining one', () => {
    expect(roleOf('x', null, null, false)).toBe('owner');
    expect(roleOf('x', null, null, true)).toBe('guest');
  });
  it('waits while the household is still loading and never guesses', () => {
    expect(roleOf('b', 'casa', undefined, false)).toBe('unknown');
    expect(roleOf('b', undefined, undefined, false)).toBe('unknown');
  });
  it('falls back to the full app if the household document is gone', () => {
    expect(roleOf('b', 'casa', null, false)).toBe('owner');
  });
  it('treats a person not listed in the household as the full app', () => {
    expect(roleOf('z', 'casa', house({ a: 'owner', b: 'member' }), false)).toBe('owner');
  });
});

describe('a document missing from the phone', () => {
  it('is no answer until the server says it is missing', () => {
    expect(answered(null, false, true)).toBeUndefined();
    expect(answered(null, false, false)).toBeNull();
  });
  it('leaves the role unknown offline, so a guest never gets the full app and nothing is saved', () => {
    expect(roleOf('b', answered<string>(null, false, true), undefined, false)).toBe('unknown');
    expect(roleOf('b', 'casa', answered<HouseholdDoc>(null, false, true), false)).toBe('unknown');
  });
  it('counts a saved copy as an answer', () => { expect(answered('casa', true, true)).toBe('casa'); });
});

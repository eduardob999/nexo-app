import { describe, expect, it } from 'vitest';
import { plainFailure } from './failure';

describe('plainFailure', () => {
  it('never shows Firebase wording for a closed or blocked Google window', () => {
    expect(plainFailure('Firebase: Error (auth/popup-closed-by-user).')).toBe('Google sign-in did not finish.');
    expect(plainFailure('Firebase: Error (auth/popup-blocked).')).toBe('Google sign-in did not finish.');
  });
  it('says the connection dropped for network and quota errors', () => {
    expect(plainFailure('Failed to fetch')).toBe('The connection to Nexo dropped.');
    expect(plainFailure('resource-exhausted: Quota exceeded')).toBe('The connection to Nexo dropped.');
  });
  it('falls back to a plain sentence', () => {
    expect(plainFailure('x is undefined')).toBe('Something on this screen went wrong.');
  });
});

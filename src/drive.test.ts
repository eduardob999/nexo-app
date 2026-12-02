import { describe, expect, it } from 'vitest';
import { friendlyAuthError } from './drive';

describe('friendlyAuthError', () => {
  it('turns Firebase popup codes into words and says the files are saved', () => {
    for (const m of ['Firebase: Error (auth/popup-closed-by-user).', 'Firebase: Error (auth/cancelled-popup-request).']) {
      const t = friendlyAuthError(new Error(m));
      expect(t).toMatch(/window was closed/);
      expect(t).not.toMatch(/Firebase|auth\//);
      expect(t).toMatch(/saved/);
    }
    expect(friendlyAuthError(new Error('Firebase: Error (auth/popup-blocked).'))).toMatch(/blocked/);
    expect(friendlyAuthError(new Error('Failed to fetch'))).toMatch(/No connection/);
    expect(friendlyAuthError(new Error('weird'))).toMatch(/did not finish/);
  });
});

import { describe, expect, it } from 'vitest';
import { planSleep } from './sleepmodel';

describe('bedtime cap', () => {
  it('never suggests a bedtime after 23:00, even with a late morning', () => {
    const p = planSleep({ recs: [], cards: [], now: new Date(2026, 11, 14, 18, 0), prefs: { usual: 11 * 60 } as never });
    expect(p.bedAt.getTime()).toBeLessThanOrEqual(new Date(2026, 11, 14, 23, 0).getTime());
  });
});

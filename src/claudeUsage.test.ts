import { describe, expect, it } from 'vitest';
import { ago, usageView } from './claudeUsage';

const now = new Date('2026-12-17T07:00:00Z');   // 16:00 JST
const doc = { fiveHour: { pct: 11.6, resetsAt: '2026-12-17T11:00:00+00:00' }, sevenDay: { pct: 92.4, resetsAt: '2026-12-18T10:00:00+00:00' }, asOf: '2026-12-17T06:57:00Z', error: null };

describe('usageView', () => {
  it('shows both bars with reset times in JST', () => {
    const v = usageView(doc, now)!;
    expect(v.bars.map((b) => [b.label, b.pct, b.level, b.resets])).toEqual([
      ['5 hour session', 12, 'ok', 'Resets 20:00 JST'],
      ['Weekly', 92, 'high', 'Resets Fri 18 Dec 19:00 JST'],
    ]);
    expect(v.asOf).toBe('As of 15:57 JST, 3 min ago');
    expect(v.stale).toBe(false);
  });
  it('marks old numbers and keeps them', () => {
    const v = usageView({ ...doc, asOf: '2026-12-17T05:00:00Z', error: 'http-401' }, now)!;
    expect(v.stale).toBe(true);
    expect(v.bars).toHaveLength(2);
    expect(v.error).toBe('http-401');
  });
  it('nothing yet', () => {
    expect(usageView(null, now)).toBeNull();
    expect(usageView({ error: 'no-credentials' }, now)!.asOf).toBe('Not read yet');
  });
  it('ago', () => {
    expect(ago(new Date('2026-12-17T04:30:00Z'), now)).toBe('2 h ago');
  });
});

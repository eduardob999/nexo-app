import { describe, expect, it } from 'vitest';
import { isNew, laterOf } from './seen';
import { toShare, tooOld } from './seensync';
import type { Card } from './types';

const card = (by: string, ts: string): Card => ({ id: 'x', status: 'open', for: 'you', last: { by, text: 't', ts } });
const store = { baseline: '2026-11-04T10:00:00Z', seen: {} as Record<string, string> };

describe('isNew', () => {
  it('is new when Nexo wrote after the baseline and he has not opened the card', () => {
    expect(isNew(card('nexo', '2026-11-04T11:00:00Z'), store)).toBe(true);
  });
  it('is not new when Nexo wrote before the baseline, or he wrote last', () => {
    expect(isNew(card('nexo', '2026-11-04T09:00:00Z'), store)).toBe(false);
    expect(isNew(card('eduardo', '2026-11-04T11:00:00Z'), store)).toBe(false);
  });
  it('stops being new once he has opened the card, and is new again after a later entry', () => {
    const s = { ...store, seen: { x: '2026-11-04T12:00:00Z' } };
    expect(isNew(card('nexo', '2026-11-04T11:00:00Z'), s)).toBe(false);
    expect(isNew(card('nexo', '2026-11-04T13:00:00Z'), s)).toBe(true);
  });
  it('ignores a card with no usable time', () => {
    expect(isNew(card('nexo', 'garbage'), store)).toBe(false);
  });
});

describe('seen on every device', () => {
  const now = Date.parse('2026-12-31T12:00:00Z');
  it('keeps the later time of the two', () => {
    const a = { x: '2026-12-31T10:00:00Z', y: '2026-12-31T10:00:00Z' };
    expect(laterOf(a, { x: '2026-12-31T09:00:00Z', y: '2026-12-31T11:00:00Z', z: '2026-12-31T08:00:00Z' }))
      .toEqual({ x: '2026-12-31T10:00:00Z', y: '2026-12-31T11:00:00Z', z: '2026-12-31T08:00:00Z' });
    expect(laterOf(a, a)).toBe(a);
  });
  it('shares only what the other devices do not know, and nothing old', () => {
    const local = { known: '2026-12-31T09:00:00Z', later: '2026-12-31T11:00:00Z', fresh: '2026-12-31T11:30:00Z', old: '2026-10-01T00:00:00Z' };
    const shared = { known: '2026-12-31T09:00:00Z', later: '2026-12-31T10:00:00Z' };
    expect(toShare(local, shared, now)).toEqual({ later: '2026-12-31T11:00:00Z', fresh: '2026-12-31T11:30:00Z' });
    expect(toShare(local, { ...shared, ...toShare(local, shared, now) }, now)).toEqual({});
  });
  it('drops from the shared copy only what no device would put back', () => {
    const shared = { gone: '2026-11-01T00:00:00Z', month: '2026-11-25T00:00:00Z', new: '2026-12-30T00:00:00Z' };
    expect(tooOld(shared, now)).toEqual(['gone']);
    expect(toShare(shared, {}, now)).not.toHaveProperty('gone');
  });
});

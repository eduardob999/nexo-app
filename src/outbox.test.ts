import { describe, expect, it } from 'vitest';
import { outboxLine } from './outbox';

const now = Date.parse('2026-12-24T01:00:00+09:00');
const at = '2026-12-24T00:30:00+09:00';

describe('outboxLine', () => {
  it('says nothing when all is well, or the PC runs an older sync', () => {
    expect(outboxLine(null, now)).toBeNull();
    expect(outboxLine({ waiting: 0, failed: [], failedCount: 0 }, now)).toBeNull();
    expect(outboxLine({ waiting: 1, oldestAt: '2026-12-24T00:51:00+09:00' }, now)).toBeNull();
  });
  it('names a failed change and its card, until he has opened it', () => {
    const o = { waiting: 0, failed: [{ cardId: 'c1', kind: 'reply', at }], failedCount: 1 };
    expect(outboxLine(o, now)).toEqual({ text: 'Your reply did not reach Nexo.', card: 'c1', failedAt: at });
    expect(outboxLine(o, now, at)).toBeNull();
  });
  it('counts several, and only the new ones after he has opened some', () => {
    const o = { failed: [{ cardId: 'c2', kind: 'done', at }, { cardId: 'c1', kind: 'reply', at: '2026-12-24T00:10:00+09:00' }], failedCount: 7 };
    expect(outboxLine(o, now)?.text).toBe('7 changes did not reach Nexo.');
    expect(outboxLine(o, now, '2026-12-24T00:10:00+09:00')?.text).toBe('A change did not reach Nexo.');
  });
  it('says how long a change has waited', () => {
    expect(outboxLine({ waiting: 1, oldestAt: at, oldestCard: 'c1' }, now)).toEqual({ text: 'A change has waited 30 min to reach Nexo.', card: 'c1' });
    expect(outboxLine({ waiting: 2, oldestAt: at, held: 'tick' }, now)?.text).toBe('2 changes have waited 30 min for Nexo to end its run.');
  });
});

describe('a refused change is named', () => {
  const at = '2026-12-31T10:00:00Z';
  const say = (f: { kind: string; draftId?: string }) => outboxLine({ failed: [{ cardId: 'c', at, ...f }], failedCount: 1 }, Date.parse(at));
  it('a join and a draft', () => {
    expect(say({ kind: 'join' })).toEqual({ text: 'The cards were not joined. They are as they were.', card: null, failedAt: at });
    expect(say({ kind: 'draft' })).toEqual({ text: 'Your change to a draft was not saved.', card: null, failedAt: at, draft: '' });
    expect(say({ kind: 'draft', draftId: 'd1' })?.draft).toBe('d1');
  });
});

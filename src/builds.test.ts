import { describe, expect, it } from 'vitest';
import { buildsNow, buildText } from './builds';
import type { Build } from './types';

const b = (cardId: string, state: Build['state'], endedAt?: string): Build => ({ cardId, title: cardId, state, since: '2026-12-31T09:00:00+09:00', ...(endedAt ? { endedAt } : {}) });
const ENDED = '2026-12-31T10:00:00+09:00';

describe('what is being built', () => {
  it('shows what is in hand first, and what ended until he has opened its card since', () => {
    const all = [b('q', 'queued'), b('l', 'live', ENDED), b('w', 'building'), b('s', 'stopped', ENDED)];
    expect(buildsNow(all, {}, new Set()).map((x) => x.cardId)).toEqual(['w', 'q', 'l', 's']);
    expect(buildsNow(all, { l: '2026-12-31T01:30:00Z', s: '2026-12-31T00:30:00Z', w: '2026-12-31T03:00:00Z' }, new Set()).map((x) => x.cardId)).toEqual(['w', 'q', 's']);
  });
  it('leaves an answer to News when News has it, and is empty for an old PC', () => {
    expect(buildsNow([b('l', 'live', ENDED), b('w', 'building')], {}, new Set(['l', 'w'])).map((x) => x.cardId)).toEqual(['w']);
    expect(buildsNow(undefined, {}, new Set())).toEqual([]);
  });
  it('says since when', () => {
    const now = new Date('2026-12-31T12:00:00+09:00');
    expect(buildText(b('w', 'building'), now)).toMatch(/^Being built since .*0?9:00$/);
    expect(buildText(b('s', 'stopped', ENDED), now)).toMatch(/^Stopped .*10:00, not finished$/);
  });
});

import { describe, expect, it } from 'vitest';
import { keepSame } from './steady';
import { isLate } from './SyncLine';

const c = (id: string, title: string) => ({ id, title });

describe('keepSame', () => {
  it('keeps the very list when nothing changed', () => {
    const old = [c('a', 'A'), c('b', 'B')];
    expect(keepSame(old, [c('a', 'A'), c('b', 'B')])).toBe(old);
  });
  it('changes only the one that changed', () => {
    const old = [c('a', 'A'), c('b', 'B')];
    const now = keepSame(old, [c('a', 'A'), c('b', 'other')]);
    expect(now).not.toBe(old);
    expect(now[0]).toBe(old[0]);
    expect(now[1]).toEqual(c('b', 'other'));
  });
  it('sees a new order, one more and one less', () => {
    const old = [c('a', 'A'), c('b', 'B')];
    expect(keepSame(old, [c('b', 'B'), c('a', 'A')]).map((x) => x.id)).toEqual(['b', 'a']);
    expect(keepSame(old, [c('a', 'A')])).toEqual([c('a', 'A')]);
    expect(keepSame(old, [...old, c('d', 'D')])).toHaveLength(3);
  });
});

describe('the sync line', () => {
  const s = { at: 1_000_000, cache: false, since: 0, outbox: null };
  it('speaks after five minutes without a heartbeat', () => {
    expect(isLate(s, 1_000_000 + 299_000)).toBe(false);
    expect(isLate(s, 1_000_000 + 301_000)).toBe(true);
  });
  it('gives the server 20 seconds while only the saved copy is known, and says nothing before anything is', () => {
    expect(isLate({ ...s, cache: true, since: 5_000 }, 24_000)).toBe(false);
    expect(isLate({ ...s, cache: true, since: 5_000 }, 26_000)).toBe(true);
    expect(isLate({ ...s, at: undefined, cache: true }, 9e9)).toBe(false);
  });
});

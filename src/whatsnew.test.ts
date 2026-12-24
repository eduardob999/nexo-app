import { describe, expect, it } from 'vitest';
import { parseHash } from './useHash';
import { areasUsed, newestFirst, unseen, WHATS_NEW } from './whatsnew';

describe('what is new', () => {
  it('each line opens a screen that exists, or the other app', () => {
    for (const x of WHATS_NEW) if (x.href?.startsWith('#/') && x.href !== '#/') expect(parseHash(x.href).name, x.title).not.toBe('today');
  });
  it('is short, dated and never the same twice', () => {
    for (const x of WHATS_NEW) { expect(x.at).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d$/); expect(x.title.length, x.title).toBeLessThan(46); expect(x.text.length, x.title).toBeLessThan(125); }
    expect(new Set(WHATS_NEW.map((x) => x.title)).size).toBe(WHATS_NEW.length);
  });
  it('counts what came after the last look, and sorts by time', () => {
    const all = newestFirst(WHATS_NEW);
    expect(unseen(WHATS_NEW, '')).toBe(WHATS_NEW.length);
    expect(unseen(WHATS_NEW, all[0]!.at)).toBe(0);
    expect(unseen(WHATS_NEW, all[1]!.at)).toBe(all.filter((x) => x.at > all[1]!.at).length);
    expect(areasUsed(WHATS_NEW).length).toBe(6);
  });
});

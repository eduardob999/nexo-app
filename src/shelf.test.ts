import { describe, expect, it } from 'vitest';
import { doneByDay, fits, shortTarget, doneCutoff, groupResources, isWebLink, onlyDone, recentDone } from './shelf';
import type { Card, Resource } from './types';

const r = (id: string, kind: string, extra: Partial<Resource> = {}): Resource => ({ id, kind, title: id, ...extra });

describe('groupResources', () => {
  it('groups by kind in a fixed order, newest first, leaving archived out', () => {
    const g = groupResources([r('a', 'link', { ts: '2026-01-01' }), r('b', 'deck'), r('c', 'link', { ts: '2026-02-01' }), r('d', 'deck', { archived: true })]);
    expect(g.map((x) => x.label)).toEqual(['Decks', 'Links']);
    expect(g[1]?.items.map((x) => x.id)).toEqual(['c', 'a']);
  });
  it('keeps an unknown kind rather than losing the item', () => {
    expect(groupResources([r('a', 'podcast')]).map((x) => x.label)).toEqual(['podcast']);
  });
});

describe('isWebLink', () => {
  it('links only http and https', () => {
    expect(isWebLink('https://example.org/a')).toBe(true);
    expect(isWebLink('javascript:alert(1)')).toBe(false);
    expect(isWebLink('/home/me/file.pdf')).toBe(false);
  });
});

describe('recentDone', () => {
  it('puts the most recently finished first', () => {
    const c = (id: string, doneAt: string): Card => ({ id, status: 'done', for: 'you', ...({ doneAt } as object) });
    expect(recentDone([c('a', '2026-10-01'), c('b', '2026-11-01')]).map((x) => x.id)).toEqual(['b', 'a']);
  });
});

describe('the Shelf asks for a window, not everything', () => {
  it('doneCutoff is the start of the day N days before, so the same question is asked all day', () => {
    const at = (h: number, m: number) => new Date(2026, 10, 6, h, m, 7, 123);
    expect(doneCutoff(at(12, 0), 30)).toBe(new Date(2026, 9, 7).toISOString());
    expect(doneCutoff(at(0, 0))).toBe(doneCutoff(at(23, 59)));
    expect(doneCutoff(at(12, 0), 2) <= new Date(at(12, 0).getTime() - 48 * 3_600_000).toISOString()).toBe(true);
  });

  it('onlyDone drops a card that was reopened after the window query matched it', () => {
    const cards = [{ id: 'a', status: 'done' }, { id: 'b', status: 'open' }] as never[];
    expect(onlyDone(cards).map((c: { id: string }) => c.id)).toEqual(['a']);
  });
});

describe('finding things on the Shelf', () => {
  it('needs every word, in any order', () => {
    expect([fits('', 'a'), fits('card scan', 'Scan of the card'), fits('card x', 'Scan of the card'), fits('a', undefined)]).toEqual([true, true, false, false]);
  });
  it('puts finished cards under their day', () => {
    const now = new Date(2026, 10, 2, 9);
    const at = (d: Date, id: string) => ({ id, status: 'done', doneAt: d.toISOString() }) as Card;
    const days = doneByDay([at(new Date(2026, 10, 2, 8), 'a'), at(new Date(2026, 10, 1, 23), 'b'), at(new Date(2026, 9, 28, 8), 'c'), { id: 'd', status: 'done' } as Card], now);
    expect(days.map((g) => [g.day, g.cards.map((c) => c.id).join()])).toEqual([['Today', 'a'], ['Yesterday', 'b'], ['Wed 28 Oct', 'c'], ['Earlier', 'd']]);
  });
  it('shows the site of a link and the name of a file', () => {
    expect([shortTarget('https://www.a.example/b/c?d'), shortTarget('/home/me/docs/card.pdf'), shortTarget('C:\\x\\y.txt')]).toEqual(['a.example', 'card.pdf', 'y.txt']);
  });
});

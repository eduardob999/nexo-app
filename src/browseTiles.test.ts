import { describe, expect, it } from 'vitest';
import { addUse, browseTiles, tilesOf, type TileData } from './browseTiles';
import type { Card } from './types';
import { parseHash } from './useHash';

const now = Date.parse('2026-12-23T12:00:00+09:00');
const data = (over: Partial<TileData> = {}): TileData => ({
  cards: [
    { id: 'a', status: 'open', for: 'nexo', title: 'A' },
    { id: 'b', status: 'open', for: 'you', type: 'ASSIGNMENT', title: 'Report', due: '2026-12-29T12:00:00+09:00' },
    { id: 'c', status: 'done', for: 'nexo', title: 'Closed' },
  ] as Card[],
  memos: 0, docs: {}, now, extra: [], apps: [
    { id: 'kanjiba', name: 'Kanjiba', hint: 'Kanji', app: 'kanjiba', href: 'https://example.org/k' },
    { id: 'gre', name: 'GRE', hint: 'On the computer', app: 'gre', href: '' },
    { id: 'portfolio', name: 'Portfolio', hint: '', app: 'portfolio', href: 'https://example.org/p' },
  ], ...over,
});
const get = (d: TileData, id: string) => browseTiles(d).find((t) => t.id === id);

describe('Browse tiles', () => {
  it('counts open work from the cards in memory', () => {
    expect(get(data(), 'nexo')?.count).toBe(1);
    expect(get(data(), 'homework')).toMatchObject({ count: 1 });
    expect(get(data(), 'homework')?.hint).toContain('Next:');
    expect(get(data({ cards: [] }), 'homework')?.hint).toBe('Homework and reports');
  });
  it('links an app with no summary, and leaves out one with no address', () => {
    expect(get(data(), 'kanjiba')).toMatchObject({ group: 'study', href: 'https://example.org/k' });
    expect(get(data(), 'gre')).toBeUndefined();
    expect(get(data(), 'portfolio')?.group).toBe('records');
  });
  it('shows what the guitar app reported, and links it before it has', () => {
    const guitar = { v: 1 as const, app: 'guitar' as const, updatedAt: now - 60_000, appVersion: '1', dueNow: 6, dueSchedule: [{ at: now - 1, n: 1 }], newToday: 0, doneToday: 2, streakDays: 4,
      lastAnswerAt: now - 60_000, headline: '', primary: { label: 'Practise', href: 'https://eduardob999.github.io/GHAPP/#/practise.auto' }, links: [] };
    const apps = [{ id: 'guitar', name: 'Guitar', hint: 'Short practice', app: 'guitar', href: 'https://example.org/g' }];
    expect(get(data({ apps, docs: { guitar } }), 'guitar')).toMatchObject({ app: 'guitar', count: 7, hint: '2 done today · 4-day streak', href: 'https://eduardob999.github.io/GHAPP/?from=nexo#/practise.auto' });
    expect(get(data({ apps }), 'guitar')).toMatchObject({ app: 'guitar', hint: 'Short practice', href: 'https://example.org/g' });
  });
  it('gives a module added to the registry a Study tile', () => {
    expect(get(data({ extra: [{ id: 'course', name: 'Course', hint: 'x', route: 'course' }] }), 'course')).toMatchObject({ group: 'study', href: '#/course' });
  });
  it('points every inside tile at a known screen', () => {
    for (const t of browseTiles(data()).filter((x) => x.href.startsWith('#'))) expect(parseHash(t.href).name, t.href).not.toBe('today');
  });
  it('puts the most used first and keeps the written order otherwise', () => {
    const t = browseTiles(data());
    expect(tilesOf(t, 'home', {}).map((x) => x.id)).toEqual(['kaji/lists', 'kaji/money', 'kaji/chores', 'kaji/food']);
    expect(tilesOf(t, 'home', { 'kaji/food': 3, 'kaji/money': 1 }).map((x) => x.id)).toEqual(['kaji/food', 'kaji/money', 'kaji/lists', 'kaji/chores']);
  });
  it('halves the tally so an old habit fades', () => {
    expect(addUse({}, 'a')).toEqual({ a: 1 });
    expect(addUse({ a: 39, b: 1, c: 10 }, 'a')).toEqual({ a: 20, c: 5 });
  });
});

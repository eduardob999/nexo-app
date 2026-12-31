import { beforeEach, describe, expect, it, vi } from 'vitest';
import { askedKey, loadAsked, saveAsked } from './asked';
import type { Card } from './types';

const card = (id: string, entryCount?: number, ts = '2026-12-31T01:00:00Z'): Card => ({ id, status: 'done', ...(entryCount === undefined ? {} : { entryCount }), last: { by: 'nexo', text: 'x', ts } } as Card);
const kept = new Map<string, string>();
const storage = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => { kept.set(k, v); } };
beforeEach(() => { kept.clear(); vi.stubGlobal('window', { localStorage: { ...storage } }); });

describe('asked', () => {
  it('keeps what was found, also that he never wrote, until the card has a new message', () => {
    const [a, b] = [card('a', 2), card('b', 1)];
    saveAsked('u', new Map([[askedKey(a), '2026-12-30T01:00:00Z'], [askedKey(b), '']]), [a, b]);
    const t = loadAsked('u');
    expect(t.get(askedKey(a))).toBe('2026-12-30T01:00:00Z');
    expect(t.get(askedKey(b))).toBe('');
    expect(t.get(askedKey(card('a', 3)))).toBeUndefined();
    expect(loadAsked('other').size).toBe(0);
  });
  it('sees a new message on a card that carries no count', () => {
    expect(askedKey(card('a', undefined, '1'))).not.toBe(askedKey(card('a', undefined, '2')));
  });
  it('forgets cards that are no longer in the news', () => {
    const [a, b] = [card('a', 2), card('b', 1)];
    const t = new Map([[askedKey(a), 'x'], [askedKey(b), 'y']]);
    saveAsked('u', t, [b]);
    expect([...loadAsked('u').keys()]).toEqual([askedKey(b)]);
  });
  it('starts empty when the storage is broken or blocked', () => {
    window.localStorage.setItem('nexo-asked:u', '{oops');
    expect(loadAsked('u').size).toBe(0);
    window.localStorage.setItem = () => { throw new Error('blocked'); };
    expect(() => saveAsked('u', new Map(), [])).not.toThrow();
  });
});

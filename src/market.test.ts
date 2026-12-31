import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Market } from './types';

const made = vi.hoisted(() => [] as Record<string, unknown>[]);
vi.mock('./firebase', () => ({ db: {} }));
vi.mock('firebase/firestore', async (o) => ({
  ...(await o<typeof import('firebase/firestore')>()),
  doc: () => ({}), collection: () => ({}),
  arrayUnion: (x: unknown) => ({ add: x }), arrayRemove: (x: unknown) => ({ remove: x }),
  writeBatch: () => ({ set: () => {}, update: (_r: unknown, v: Record<string, unknown>) => { made.push(v); }, commit: async () => {} }),
  updateDoc: async (_r: unknown, v: Record<string, unknown>) => { made.push(v); },
}));
const { guestMarket } = await import('./moneystore');
const { undoPurchase } = await import('./cards');
const { liveMarket } = await import('./money');
const milk = { id: 'l1', itemId: 'i1', name: 'Milk', ts: '2030-01-01T10:00:00Z', price: null };
const rice = { id: 'l2', itemId: 'i2', name: 'Rice', ts: '2030-01-01T11:00:00Z', price: null };
const market: Market = { items: [], log: [milk, rice] };
beforeEach(() => { made.length = 0; });

describe('undoing a purchase', () => {
  const only = [{ 'value.log': { remove: milk } }, { 'value.log': { add: { ...milk, deleted: true } } }];
  it('touches only that line of her list, so one logged elsewhere meanwhile stays', async () => {
    await guestMarket.undo('u', market, 'l1');
    expect(made).toEqual(only);
  });
  it('and of his', async () => {
    await undoPurchase('u', market, 'l1');
    expect(made).toEqual(only);
  });
  it('hides the line even when the computer changed it and both copies are there', () => {
    expect(liveMarket({ items: [], log: [{ ...milk, price: 200 }, rice, { ...milk, deleted: true }] })?.log).toEqual([rice]);
  });
});
it('a list with an item and no purchase yet is a list', () => {
  expect(liveMarket({ items: [{ id: 'i1', name: 'Milk' }] } as unknown as Market)).toEqual({ items: [{ id: 'i1', name: 'Milk' }], log: [] });
});

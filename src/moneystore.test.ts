import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Alloc } from './types';

// An in-memory stand-in for the few Firestore calls the seed makes.
const { store } = vi.hoisted(() => ({ store: { docs: new Map<string, Record<string, unknown>>(), offline: false } }));
vi.mock('./firebase', () => ({ db: {} }));
vi.mock('firebase/firestore', () => {
  const at = (...p: unknown[]) => p.slice(1).join('/');
  const set = (ref: string, v: Record<string, unknown>) => { store.docs.set(ref, v); };
  const snap = (ref: string) => ({ id: ref.split('/').pop(), exists: () => store.docs.has(ref), data: () => store.docs.get(ref) });
  return {
    doc: at, collection: at, setDoc: async (r: string, v: Record<string, unknown>) => set(r, v),
    getDocsFromServer: async (c: string) => { if (store.offline) throw new Error('unavailable'); return { docs: [...store.docs.keys()].filter((k) => k.startsWith(`${c}/`)).map(snap) }; },
    runTransaction: async (_: unknown, f: (t: unknown) => Promise<void>) => f({ get: async (r: string) => snap(r), set }),
    writeBatch: () => ({ set, update: () => {}, commit: async () => {} }),
    arrayUnion: () => null, deleteField: () => null, onSnapshot: () => () => {}, query: () => null, updateDoc: async () => {}, where: () => null,
  };
});
import { guestMoney } from './moneystore';

const line = (id: string, month: string, x: Partial<Alloc> = {}): Alloc => ({ id, label: `L${id}`, amount: 100, done: false, recurring: true, month, ts: '2026-12-01T00:00:00Z', ...x });
const put = (a: Alloc) => store.docs.set(`users/u/allocations/${a.id}`, { ...a });
const month = (m: string) => [...store.docs.values()].filter((d) => d.month === m);

describe('a new month in her list', () => {
  beforeEach(() => { store.docs.clear(); store.offline = false; put(line('x1', '2026-12')); put(line('x2', '2026-12')); });

  it('starts from the repeating lines of the last one', async () => {
    await guestMoney.seed('u', '2027-01');
    expect(month('2027-01')).toHaveLength(2);
    expect(month('2027-01').every((d) => d.done === false)).toBe(true);
  });
  it('is left alone when a device that last saw December opens later', async () => {
    await guestMoney.seed('u', '2027-01');
    const id = String(month('2027-01')[0]?.id);
    const mine = { ...store.docs.get(`users/u/allocations/${id}`), amount: 120, done: true, editedAt: 'now' };
    store.docs.set(`users/u/allocations/${id}`, mine);
    await guestMoney.seed('u', '2027-01');
    expect(store.docs.get(`users/u/allocations/${id}`)).toEqual(mine);
    expect(month('2027-01')).toHaveLength(2);
  });
  it('fails without signal instead of guessing, so it can be tried again', async () => {
    store.offline = true;
    await expect(guestMoney.seed('u', '2027-01')).rejects.toThrow();
    expect(month('2027-01')).toHaveLength(0);
  });
});

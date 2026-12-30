import { beforeEach, describe, expect, it, vi } from 'vitest';

const sets = vi.hoisted(() => [] as { data: unknown }[]);
const server = vi.hoisted(() => ({ saved: undefined as unknown, log: [] as unknown[], logReads: 0 }));
vi.mock('../../firebase', () => ({ db: {} }));
vi.mock('firebase/firestore', async (o) => ({
  ...(await o<typeof import('firebase/firestore')>()),
  doc: () => ({}), collection: () => ({}), query: () => ({}), where: () => ({}), orderBy: () => ({}),
  getDocFromServer: async () => ({ data: () => server.saved }),
  getDocsFromServer: async () => { server.logReads += 1; return { docs: server.log.map((x) => ({ data: () => x })) }; },
  setDoc: async (_r: unknown, data: unknown) => { sets.push({ data }); },
}));
const { closeSeason } = await import('./store');
const start = Date.parse('2030-01-07T00:00:00+09:00');

describe('the total of a season is written down once', () => {
  beforeEach(() => { sets.length = 0; server.saved = undefined; server.log = [{ id: 'e' }]; server.logReads = 0; });
  it('saves it under the first day of the season', async () => {
    await closeSeason('h', start, start + 1, (l) => ({ a: l.length, b: 2 }));
    expect(sets).toEqual([{ data: { seasons: { '2030-01-07': { a: 1, b: 2 } } } }]);
  });
  it('leaves a saved one alone, without reading the log again', async () => {
    server.saved = { rules: ['r'], seasons: { '2030-01-07': { a: 9, b: 9 } } };
    await closeSeason('h', start, start + 1, () => ({ a: 1, b: 1 }));
    expect([sets.length, server.logReads]).toEqual([0, 0]);
  });
  it('saves nothing for a season with no chores', async () => {
    await closeSeason('h', start, start + 1, () => ({ a: 0, b: 0 }));
    expect(sets).toEqual([]);
  });
});

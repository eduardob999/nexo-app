import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Take } from './recorder';

vi.mock('../firebase', () => ({ db: {} }));
vi.mock('./flag', () => ({ setVoiceOpen: () => {}, VOICE_EVENT: 'x' }));

const { dropKept, keepTake, keptTakes } = await import('./store');
const take = (text: string, at?: number): Take => ({ blob: new Blob([text]), ms: 2000, mime: 'audio/webm', ...(at ? { at } : {}) });
const said = async () => Promise.all((await keptTakes()).map((t) => t.blob.text()));

beforeEach(() => {
  const box = new Map<string, Response>();
  const url = (k: string | { url: string }) => (typeof k === 'string' ? `https://x.example${k}` : k.url);
  const cache = { put: async (k: string, r: Response) => { box.set(url(k), r); }, match: async (k: { url: string }) => box.get(url(k))?.clone(), keys: async () => [...box.keys()].map((u) => ({ url: u })), delete: async (k: string) => box.delete(url(k)) };
  vi.stubGlobal('caches', { open: async () => cache, delete: async () => { box.clear(); return true; } });
  vi.stubGlobal('window', new EventTarget());
});

describe('recordings cut off before he sent them', () => {
  it('keeps the first when a second is cut off too', async () => {
    await keepTake(take('first', 1000)); await keepTake(take('second', 2000));
    expect(await said()).toEqual(['first', 'second']);
  });
  it('keeps one recording once, however often it is put away', async () => {
    const t = take('first', 1000);
    await keepTake(t); await keepTake(t);
    expect(await said()).toEqual(['first']);
  });
  it('lets go of the one he dealt with and no other, an older one with no time included', async () => {
    const [old, a] = [take('old'), take('a', 1000)];
    await keepTake(old); await keepTake(a); await keepTake(take('b', 2000));
    await dropKept(a);
    expect(await said()).toEqual(['old', 'b']);
    await dropKept(old);
    expect(await said()).toEqual(['b']);
  });
});

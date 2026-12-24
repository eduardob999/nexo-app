import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Uploaded } from './drive';
import { PcFailed, PcWaiting, PIECE, takeBack, viaPc, type PcWire, type UploadDoc } from './pcupload';
import { drain, memoryStore, toItems } from './uploadqueue';

const rec: Uploaded = { id: 'fd', name: 'a.jpg', type: 'image/jpeg', size: 3, driveId: 'd', viewUrl: 'https://x/d' };
const file = (n = 3) => new File([new Uint8Array(n).fill(7)], 'a.jpg', { type: 'image/jpeg' });

function pc(answerWith?: Partial<UploadDoc>) {
  const docs = new Map<string, UploadDoc>();
  const parts = new Map<string, Uint8Array>();
  const seen = new Map<string, (d: UploadDoc | null) => void>();
  const wire: PcWire = {
    read: async (id) => docs.get(id) ?? null,
    putPart: async (n, d) => { parts.set(n, d); },
    write: async (id, d) => { docs.set(id, { ...docs.get(id), ...d } as UploadDoc); if (d.state === 'sent' && answerWith) setTimeout(() => settle(id, answerWith), 100); },
    watch: (id, cb) => { seen.set(id, cb); cb(docs.get(id) ?? null); return () => { seen.delete(id); }; },
  };
  const settle = (id: string, d: Partial<UploadDoc>) => { docs.set(id, { ...docs.get(id), ...d } as UploadDoc); seen.get(id)?.(docs.get(id) ?? null); };
  return { wire, docs, parts, seen, settle };
}

describe('a file through the PC', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });
  const run = async <T,>(p: Promise<T>) => { const r = p.then((v) => ({ v }), (e: unknown) => ({ e })); await vi.runAllTimersAsync(); return r as Promise<{ v?: T; e?: unknown }>; };

  it('cuts it, says it is there, and returns the record', async () => {
    const p = pc({ state: 'done', result: rec });
    expect((await run(viaPc(p.wire, 'u1', file(PIECE + 5), 5000, false))).v).toEqual(rec);
    expect([...p.parts].map(([n, d]) => [n, d.length])).toEqual([['u1-0', PIECE], ['u1-1', 5]]);
    expect(p.docs.get('u1')).toMatchObject({ parts: 2, size: PIECE + 5, name: 'a.jpg' });
    expect(p.seen.size).toBe(0);
  });

  it('does not send it twice when the PC was slow, and finds the answer later', async () => {
    const p = pc();
    expect((await run(viaPc(p.wire, 'u1', file(), 5000, true))).e).toBeInstanceOf(PcWaiting);
    p.parts.clear();
    expect((await run(viaPc(p.wire, 'u1', file(), 5000, false))).e).toBeInstanceOf(PcWaiting);
    expect(p.parts.size).toBe(0);
    p.settle('u1', { state: 'done', result: rec });
    expect((await run(viaPc(p.wire, 'u1', file(), 5000, false))).v).toEqual(rec);
  });

  it('says why when the PC could not save it, and sends it afresh only when he asks', async () => {
    const p = pc({ state: 'failed', error: 'Your Google Drive is full.' });
    const first = await run(viaPc(p.wire, 'u1', file(), 5000, true));
    expect(first.e).toBeInstanceOf(PcFailed);
    expect((first.e as Error).message).toBe('Your Google Drive is full.');
    p.parts.clear();
    await run(viaPc(p.wire, 'u1', file(), 5000, false));
    expect(p.parts.size).toBe(0);
    await run(viaPc(p.wire, 'u1', file(), 5000, true));
    expect(p.parts.size).toBe(1);
  });

  it('takes the record if the PC has it after all, else tells it to leave the file', async () => {
    const p = pc();
    expect(await takeBack(p.wire, 'none')).toBeNull();
    expect(p.docs.has('none')).toBe(false);
    await run(viaPc(p.wire, 'u1', file(), 10, false));
    expect(await takeBack(p.wire, 'u1')).toBeNull();
    expect(p.docs.get('u1')?.state).toBe('cancelled');
    p.settle('u1', { state: 'done', result: rec });
    expect(await takeBack(p.wire, 'u1')).toEqual(rec);
  });
});

describe('the queue when the PC does not answer', () => {
  it('stops at the first file, keeps both, and says it is the PC', async () => {
    const store = memoryStore();
    for (const i of toItems('u', [file(), file()], { target: { cardId: 'c' } })) await store.put(i);
    const upload = vi.fn(async () => { throw new PcWaiting(); });
    const r = await drain(store, { upload, thumb: async () => undefined, attach: async () => undefined });
    expect(r).toMatchObject({ done: 0, waiting: 2, needsTap: false, pc: true });
    expect(r.error).toMatch(/PC has not answered/);
    expect(upload).toHaveBeenCalledTimes(1);
  });
});

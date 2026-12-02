import { describe, expect, it, vi } from 'vitest';
import { drain, memoryStore, NeedsTap, toItems, type Steps } from './uploadqueue';
import type { Uploaded } from './drive';

const up = (n: string): Uploaded => ({ id: `f${n}`, name: n, type: 'image/jpeg', size: 3, driveId: `d${n}`, viewUrl: `https://x/${n}` });
const file = (n: string) => new File(['abc'], n, { type: 'image/jpeg' });

function steps(over: Partial<Steps> = {}): Steps & { attached: string[] } {
  const attached: string[] = [];
  return {
    attached,
    upload: async (f) => up(f.name),
    thumb: async () => undefined,
    attach: async (_i, u) => { attached.push(u.name); },
    ...over,
  };
}

describe('upload queue', () => {
  it('removes a file only after the upload and the card write both worked', async () => {
    const store = memoryStore();
    for (const i of toItems('u', [file('a.jpg')], { target: { cardId: 'c' } })) await store.put(i);
    const s = steps();
    const r = await drain(store, s);
    expect(r).toMatchObject({ done: 1, waiting: 0, needsTap: false });
    expect(s.attached).toEqual(['a.jpg']);
  });

  it('keeps the file when the upload fails, and sends it on the next try', async () => {
    const store = memoryStore();
    for (const i of toItems('u', [file('a.jpg')], { target: { cardId: 'c' } })) await store.put(i);
    let fail = true;
    const s = steps({ upload: async (f) => { if (fail) throw new Error('Failed to fetch'); return up(f.name); } });
    const first = await drain(store, s);
    expect(first).toMatchObject({ done: 0, waiting: 1, error: 'No connection' });
    expect((await store.all())[0]).toMatchObject({ tries: 1, error: 'No connection' });
    fail = false;
    expect(await drain(store, s)).toMatchObject({ done: 1, waiting: 0 });
  });

  it('does not upload twice when only the card write failed', async () => {
    const store = memoryStore();
    for (const i of toItems('u', [file('a.jpg')], { target: { cardId: 'c' } })) await store.put(i);
    const upload = vi.fn(async (f: File) => up(f.name));
    let fail = true;
    const s = steps({ upload, attach: async () => { if (fail) throw new Error('offline'); } });
    await drain(store, s);
    fail = false;
    await drain(store, s);
    expect(upload).toHaveBeenCalledTimes(1);
    expect(await store.all()).toHaveLength(0);
  });

  it('stops at the first file that needs a Google tap and keeps the rest in order', async () => {
    const store = memoryStore();
    for (const i of toItems('u', [file('a.jpg'), file('b.jpg')], { target: { cardId: 'c' } })) await store.put(i);
    const upload = vi.fn(async () => { throw new NeedsTap(); });
    const r = await drain(store, steps({ upload }));
    expect(r).toMatchObject({ done: 0, waiting: 2, needsTap: true });
    expect(upload).toHaveBeenCalledTimes(1);
  });

  it('keeps going past an ordinary failure to the next file', async () => {
    const store = memoryStore();
    for (const i of toItems('u', [file('a.jpg'), file('b.jpg')], { target: { cardId: 'c' } })) await store.put(i);
    const s = steps({ upload: async (f) => { if (f.name === 'a.jpg') throw new Error('Drive said 500'); return up(f.name); } });
    expect(await drain(store, s)).toMatchObject({ done: 1, waiting: 1, error: 'Drive said 500' });
    expect(s.attached).toEqual(['b.jpg']);
  });

  it('adds a reply on the card once the file has arrived, and a failed reply does not lose the file', async () => {
    const store = memoryStore();
    for (const i of toItems('u', [file('a.jpg')], { target: { cardId: 'c' }, announce: { id: 'c' } })) await store.put(i);
    const announce = vi.fn(async () => { throw new Error('x'); });
    expect(await drain(store, steps({ announce }))).toMatchObject({ done: 1, waiting: 0 });
    expect(announce).toHaveBeenCalledTimes(1);
  });

  it('sends files in the order they were chosen', async () => {
    const store = memoryStore();
    for (const i of toItems('u', [file('1.jpg'), file('2.jpg'), file('3.jpg')], { target: { cardId: 'c' } })) await store.put(i);
    const s = steps();
    await drain(store, s);
    expect(s.attached).toEqual(['1.jpg', '2.jpg', '3.jpg']);
  });
});

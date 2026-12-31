import { describe, expect, it, vi } from 'vitest';
import { attachWith, drain, FUDE_THUMB_LIMIT, memoryStore, NeedsTap, thumbWith, toItems, type QueueItem, type Steps, type Writers } from './uploadqueue';
import type { Uploaded } from './drive';
import { PcWaiting } from './pcupload';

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

/** Writers that record where each file went; `failing` makes the named writer throw until it is cleared. */
function writers(failing: Set<string>) {
  const log: string[] = [];
  const go = (k: string, line: string) => { if (failing.has(k)) return Promise.reject(new Error(`${k} write failed`)); log.push(line); return Promise.resolve(); };
  const w: Writers = {
    card: (uid, t, u) => go('card', `card ${uid} ${t.cardId ?? ''}${t.receiptId ?? ''} ${u.name}`),
    guestReceipt: (uid, id, u, th) => go('guestReceipt', `guest ${uid} ${id} ${u.name} ${th ?? '-'}`),
    homework: (uid, set, u, th) => go('homework', `homework ${uid} ${set} ${u.name} ${th ?? '-'}`),
    draft: (uid, id, u) => go('draft', `draft ${uid} ${id} ${u.name}`),
    courseAnswer: (uid, a, u, th) => go('courseAnswer', `answer ${uid} ${a.qid} ${u.name} ${th ?? '-'}`),
  };
  return { w, log };
}

const targets: [string, Parameters<typeof toItems>[2], string, string][] = [
  ['Fude photo', { target: { homeworkSet: 'hw1', thumbMax: 1600 } }, 'homework', 'homework her hw1 p.jpg t1600'],
  ['guest receipt', { target: { receiptId: 'r1', guest: true } }, 'guestReceipt', 'guest her r1 p.jpg t-'],
];

describe.each(targets)('upload queue: %s', (_name, extra, writer, line) => {
  const thumb = thumbWith(async (_f, max) => (max ? `t${max}` : 't-'));
  const run = (failing: Set<string>, uploads: string[], failUpload = false) => {
    const { w, log } = writers(failing);
    const s: Steps = {
      upload: async (f) => { if (failUpload) throw new Error('Failed to fetch'); uploads.push(f.name); return up(f.name); },
      thumb: async (f, i) => { const t = await thumb(f, i); return t === 't-' ? undefined : t; },
      attach: attachWith(w),
    };
    return { s, log };
  };

  it('keeps the file when the upload fails and sends it to the right writer later', async () => {
    const store = memoryStore();
    for (const i of toItems('her', [file('p.jpg')], extra)) await store.put(i);
    const uploads: string[] = [];
    expect(await drain(store, run(new Set(), uploads, true).s)).toMatchObject({ done: 0, waiting: 1, error: 'No connection' });
    const ok = run(new Set(), uploads);
    expect(await drain(store, ok.s)).toMatchObject({ done: 1, waiting: 0 });
    expect(ok.log).toEqual([line.replace(' t-', ' -')]);
  });

  it('keeps the file when the write fails, and the retry does not upload it again', async () => {
    const store = memoryStore();
    for (const i of toItems('her', [file('p.jpg')], extra)) await store.put(i);
    const uploads: string[] = [];
    const failing = new Set([writer]);
    const first = await drain(store, run(failing, uploads).s);
    expect(first).toMatchObject({ done: 0, waiting: 1, error: `${writer} write failed` });
    expect((await store.all())[0]?.uploaded?.name).toBe('p.jpg');
    const ok = run(new Set(), uploads);
    expect(await drain(store, ok.s)).toMatchObject({ done: 1, waiting: 0 });
    expect(uploads).toEqual(['p.jpg']);
    expect(ok.log).toEqual([line.replace(' t-', ' -')]);
  });
});

describe('routing and thumbs', () => {
  const item = (target: QueueItem['target'], draftId?: string) => ({ ...toItems('u', [file('a.jpg')], { target, ...(draftId ? { draftId } : {}) })[0] as QueueItem });

  it('sends a guest receipt only to her receipt writer, and his receipts and cards through the card writer', async () => {
    const { w, log } = writers(new Set());
    const a = attachWith(w);
    await a(item({ receiptId: 'r', guest: true }), up('a'), undefined);
    await a(item({ receiptId: 'r' }), up('b'), undefined);
    await a(item({ cardId: 'c' }, 'd1'), up('c'), undefined);
    expect(log).toEqual(['guest u r a -', 'card u r b', 'card u c c', 'draft u d1 c']);
  });

  it('gives a Fude photo its large thumb, shrinking once when it would not fit', async () => {
    const big = 'x'.repeat(FUDE_THUMB_LIMIT + 1);
    const sizes: (number | undefined)[] = [];
    const t = thumbWith(async (_f, max) => { sizes.push(max); return max === 1600 ? big : 'small'; });
    expect(await t(file('p.jpg'), item({ homeworkSet: 'h' }))).toBe('small');
    expect(sizes).toEqual([1600, 1200]);
    sizes.length = 0;
    await t(file('r.jpg'), item({ receiptId: 'r', guest: true }));
    expect(sizes).toEqual([undefined]);
  });
});

describe('a course answer on paper', () => {
  it('stays on the phone until its record is written, then goes to the course', async () => {
    const store = memoryStore();
    const [item] = toItems('u1', [file('a.jpg')], { target: { courseAnswer: { id: 'x-q', qid: 'q', q: 'why', a: 'because', at: 1 } } });
    await store.put(item!);
    const failing = new Set(['courseAnswer']);
    const { w, log } = writers(failing);
    const s: Steps = { upload: async () => up('a.jpg'), thumb: async () => 'T', attach: attachWith(w) };
    expect((await drain(store, s)).waiting).toBe(1);
    failing.clear();
    expect((await drain(store, s)).waiting).toBe(0);
    expect(log).toEqual(['answer u1 q a.jpg T']);
  });
});

describe('two windows on one queue', () => {
  it('announces a file once', async () => {
    const store = memoryStore();
    for (const i of toItems('u', [file('a.jpg')], { target: { cardId: 'c' }, announce: { id: 'c' } })) await store.put(i);
    // Each window reads its own copy of the items, as IndexedDB gives them.
    const own = () => ({ ...store, all: async () => (await store.all()).map((i) => ({ ...i })) });
    const log: string[] = [];
    const s = steps({ upload: async (f) => { log.push('upload'); await new Promise((r) => setTimeout(r, 20)); return up(f.name); }, attach: async () => { log.push('attach'); }, announce: async () => { log.push('reply'); } });
    await Promise.all([drain(own(), s), drain(own(), s)]);
    expect(log).toEqual(['upload', 'attach', 'reply']);
  });
});

describe('a file that can never arrive', () => {
  const run = async (error: () => Error, times: number) => {
    const store = memoryStore();
    for (const i of toItems('u', [file('a.jpg')], { target: { cardId: 'gone' } })) await store.put(i);
    let r = await drain(store, steps({ attach: async () => { throw error(); } }));
    for (let n = 1; n < times; n += 1) r = await drain(store, steps({ attach: async () => { throw error(); } }));
    return { r, store };
  };
  it('is named after five refusals, so he can remove it', async () => {
    expect((await run(() => new Error('No document to update'), 4)).r.stuck ?? []).toEqual([]);
    const { r, store } = await run(() => new Error('No document to update'), 5);
    expect(r.stuck).toEqual([{ id: (await store.all())[0]!.id, name: 'a.jpg', inDrive: true }]);
    expect(await store.all()).toHaveLength(1);
  });
  it('is never one that only waits for a connection, his PC or a Google tap', async () => {
    for (const e of [() => new Error('Failed to fetch'), () => new PcWaiting(), () => new NeedsTap()]) expect((await run(e, 9)).r.stuck ?? []).toEqual([]);
  });
});

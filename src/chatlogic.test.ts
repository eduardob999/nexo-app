import { describe, expect, it } from 'vitest';
import { chatPartial, chatState, outgoing, sortChat, type ChatMsg, incomingFiles, nearEnd } from './chatlogic';

const m = (id: string, by: 'you' | 'nexo', ts: string, status?: ChatMsg['status']): ChatMsg => ({ id, by, text: id, ts, ...(status ? { status } : {}) });

describe('sortChat', () => {
  it('puts the oldest first without changing the input', () => {
    const input = [m('b', 'nexo', '2026-11-05T10:01:00Z'), m('a', 'you', '2026-11-05T10:00:00Z')];
    expect(sortChat(input).map((x) => x.id)).toEqual(['a', 'b']);
    expect(input[0]?.id).toBe('b');
  });
  it('breaks ties by id', () => {
    const t = '2026-11-05T10:00:00Z';
    expect(sortChat([m('2', 'you', t), m('10', 'nexo', t)]).map((x) => x.id)).toEqual(['2', '10']);
  });
});

const T0 = Date.parse('2026-11-05T10:00:00Z');
const NOW = T0 + 30_000;

describe('chatState', () => {
  it('is idle for an empty chat', () => expect(chatState([], NOW)).toBe('idle'));
  it('is thinking while his latest message is new or working', () => {
    expect(chatState([m('1', 'you', '2026-11-05T10:00:00Z', 'new')], NOW)).toBe('thinking');
    expect(chatState([m('1', 'you', '2026-11-05T10:00:00Z', 'working')], NOW)).toBe('thinking');
  });
  it('is idle once the latest of his messages is done', () => {
    expect(chatState([m('1', 'you', '2026-11-05T10:00:00Z', 'done'), m('2', 'nexo', '2026-11-05T10:00:05Z')], NOW)).toBe('idle');
  });
  it('reports an error on his latest message', () => {
    expect(chatState([m('1', 'you', '2026-11-05T10:00:00Z', 'error')], NOW)).toBe('error');
  });
  it('looks only at his latest message, not older ones', () => {
    expect(chatState([m('1', 'you', '2026-11-05T10:00:00Z', 'error'), m('2', 'you', '2026-11-05T10:05:00Z', 'done')], NOW)).toBe('idle');
  });
});

describe('when the PC is off', () => {
  const say = (o: Partial<ChatMsg>): ChatMsg => ({ id: '1', by: 'you', text: 'q', ts: '2026-11-05T10:00:00Z', status: 'working', ...o });
  const min = (n: number) => T0 + n * 60_000;
  it('says so for a message nobody has picked up in 45 seconds', () => {
    expect(chatState([say({ status: 'new' })], T0 + 44_000)).toBe('thinking');
    expect(chatState([say({ status: 'new' })], T0 + 46_000)).toBe('unreached');
  });
  it('says so after three minutes without a sign of life', () => {
    expect(chatState([say({})], min(2.9))).toBe('thinking');
    expect(chatState([say({})], min(3.1))).toBe('stopped');
    expect(chatState([say({ beatAt: '2026-11-05T10:20:00Z' })], min(22))).toBe('thinking');
    expect(chatState([say({ beatAt: '2026-11-05T10:20:00Z' })], min(24))).toBe('stopped');
  });
  it('waits without end only where the PC said that it waits', () => {
    for (const note of ['Waiting for the one before', 'Usage limit reached. Nexo goes on by itself at 15:00', 'Answering beside the other work']) expect(chatState([say({ note })], min(50))).toBe('thinking');
  });
  it('takes an answer to an earlier message, or a change seen on screen, as a sign of life', () => {
    const before = m('0r', 'nexo', '2026-11-05T10:09:00Z');
    expect(chatState([say({}), before], min(11))).toBe('thinking');
    expect(chatState([say({})], min(11), min(10))).toBe('thinking');
  });
});

describe('chatPartial', () => {
  const q: ChatMsg = { id: '1', by: 'you', text: 'q', ts: '2026-11-05T10:00:00Z', status: 'working', partial: 'The office opens' };
  it('is the answer being written, also under a newer message that waits its turn', () => {
    expect(chatPartial([q])).toBe('The office opens');
    expect(chatPartial([q, { ...q, id: '2', partial: undefined, note: 'Waiting for the one before' }])).toBe('The office opens');
  });
  it('goes the moment the finished answer is there, so nothing is shown twice', () => {
    const done: ChatMsg = { ...m('1r', 'nexo', '2026-11-05T10:00:09Z'), to: '1' };
    expect(chatPartial([q, done])).toBe('');
    expect(chatState([q, done], T0 + 10_000)).toBe('idle');
  });
});

describe('outgoing', () => {
  it('rejects whitespace', () => { expect(outgoing('  \n ')).toBeNull(); });
  it('trims real text', () => { expect(outgoing('  hi ')).toBe('hi'); });
});

describe('incomingFiles', () => {
  const png = new File(['x'], 'image.png', { type: 'image/png' });
  const data = (files: File[], text = '', items: unknown[] = []) => ({ files: files as unknown as FileList, items: items as unknown as DataTransferItemList, getData: () => text });
  it('takes a pasted or dropped image', () => expect(incomingFiles(data([png]))).toEqual([png]));
  it('reads file items where files is empty', () => expect(incomingFiles(data([], '', [{ kind: 'string' }, { kind: 'file', getAsFile: () => png }]))).toEqual([png]));
  it('leaves copied text that carries a picture of itself', () => expect(incomingFiles(data([png], 'a table'))).toEqual([]));
  it('leaves a text paste alone', () => expect(incomingFiles(data([], 'words'))).toEqual([]));
  it('takes a document even with its name as text', () => { const pdf = new File(['x'], 'a.pdf', { type: 'application/pdf' }); expect(incomingFiles(data([pdf], 'a.pdf'))).toEqual([pdf]); });
});

describe('nearEnd', () => {
  it('is true at the end and false once scrolled up', () => { expect(nearEnd(1000, 800, 1800)).toBe(true); expect(nearEnd(400, 800, 1800)).toBe(false); });
});

import { describe, expect, it } from 'vitest';
import { callReopens, callWouldAnswer, hasResponse, liveView, UNREACHED_MS, waitOf, waitSummary, waitView } from './callfor';
import type { Card, CardCall, Entry } from './types';

const card = (ts?: string): Card => ({ id: 'c', status: 'open', for: 'you', ...(ts ? { ts } : {}) });
const e = (by: string, ts: string): Entry => ({ id: ts, by, text: 'x', ts });

describe('hasResponse', () => {
  it('is false on a Nexo card he has not answered', () => {
    expect(hasResponse(card('t0'), [e('nexo', 't0')])).toBe(false);
    expect(hasResponse(card(), [])).toBe(false);
  });
  it('is true once he replies to a Nexo card', () => {
    expect(hasResponse(card('t0'), [e('nexo', 't0'), e('eduardo', 't1')])).toBe(true);
  });
  it('does not count the text of a card he typed in himself', () => {
    expect(hasResponse(card('t0'), [e('eduardo', 't0')])).toBe(false);
    expect(hasResponse(card('t0'), [e('eduardo', 't0'), e('nexo', 't1'), e('eduardo', 't2')])).toBe(true);
  });
  it('counts his first entry on a card Nexo opened with no entry of its own', () => {
    expect(hasResponse(card('t0'), [e('eduardo', 't5')])).toBe(true);
  });
});

describe('callWouldAnswer', () => {
  it('is true only when his entry is last', () => {
    expect(callWouldAnswer([e('nexo', 't0'), e('eduardo', 't1')])).toBe(true);
    expect(callWouldAnswer([e('eduardo', 't1'), e('nexo', 't2')])).toBe(false);
    expect(callWouldAnswer([])).toBe(false);
  });
});

describe('liveView', () => {
  const T = Date.parse('2026-12-15T06:00:00.000Z');
  const call = (over: Partial<CardCall>): CardCall => ({ id: 'k', cardId: 'c', ts: '2026-12-15T06:00:00.000Z', status: 'new', ...over });
  const mine = [e('nexo', 'a'), e('eduardo', 'b')];

  it('shows nothing without a call', () => {
    expect(liveView([], mine, T)).toBeNull();
  });
  it('types while the call is new or working, with what Nexo is doing', () => {
    expect(liveView([call({})], mine, T + 1000)).toEqual({ kind: 'thinking', note: 'Sending to Nexo' });
    expect(liveView([call({ status: 'working', note: 'Searching the web' })], mine, T)).toEqual({ kind: 'thinking', note: 'Searching the web' });
  });
  it('says the PC may be off when nothing picked the call up', () => {
    expect(liveView([call({})], mine, T + UNREACHED_MS + 1)).toEqual({ kind: 'unreached' });
  });
  it('shows the answer from the call until the entry itself arrives', () => {
    const done = call({ status: 'done', reply: 'Kyoto Salon.', replyIndex: 2 });
    expect(liveView([done], mine, T)).toEqual({ kind: 'reply', text: 'Kyoto Salon.' });
    expect(liveView([done], [...mine, e('nexo', 'c')], T)).toBeNull();
  });
  it('keeps a failure only while his message is still unanswered', () => {
    const bad = call({ status: 'error', error: 'Nexo took too long.' });
    expect(liveView([bad], mine, T)).toEqual({ kind: 'error', text: 'Nexo took too long.' });
    expect(liveView([bad], [...mine, e('nexo', 'c')], T)).toBeNull();
  });
  it('follows the newest call', () => {
    const old = call({ id: 'a', ts: '2026-12-15T05:00:00.000Z', status: 'error', error: 'old' });
    const cur = call({ id: 'b', status: 'working', note: 'Reading' });
    expect(liveView([cur, old], mine, T)).toEqual({ kind: 'thinking', note: 'Reading' });
  });
});

describe('callReopens (nmxqz4rbsv50)', () => {
  const done: Card = { ...card('t0'), status: 'done' };
  const answered = [e('nexo', 't0'), e('eduardo', 't1'), e('nexo', 't2')];
  it('reopens a closed card when he types a follow-up', () => {
    expect(callReopens(done, answered, 'can you explain those procedures?')).toBe(true);
  });
  it('reopens a closed card whose last message is his, on an empty press', () => {
    expect(callReopens(done, [...answered, e('eduardo', 't3')], '')).toBe(true);
  });
  it('leaves a closed card closed when there is nothing to answer', () => {
    expect(callReopens(done, answered, '  ')).toBe(false);
  });
  it('never reopens an open card', () => {
    expect(callReopens(card('t0'), [...answered, e('eduardo', 't3')], 'x')).toBe(false);
  });
});

describe('a second and later follow-up on one card', () => {
  const T = Date.parse('2026-12-17T03:00:00.000Z');
  const c = (id: string, ts: string, over: Partial<CardCall>): CardCall => ({ id, cardId: 'c', ts, status: 'done', ...over });
  it('the newest call drives the view, and an answered one leaves nothing stuck', () => {
    const es = [e('nexo', 'a'), e('eduardo', 'b'), e('nexo', 'c'), e('eduardo', 'd'), e('nexo', 'f')];
    const first = c('1', '2026-12-17T02:59:00.000Z', { replyIndex: 2, reply: 'one' });
    const second = c('2', '2026-12-17T03:00:00.000Z', { replyIndex: 4, reply: 'two' });
    expect(liveView([first, second], es, T)).toBeNull();
    expect(callWouldAnswer(es)).toBe(false);
    const third = c('3', '2026-12-17T03:01:00.000Z', { status: 'new' });
    expect(liveView([first, second, third], [...es, e('eduardo', 'g')], T + 61_000)).toEqual({ kind: 'thinking', note: 'Sending to Nexo' });
  });
});

describe('when his message is answered', () => {
  const at = new Date(2026, 11, 25, 10, 0).getTime();
  const card = { id: 'c', status: 'open' } as Card;
  const said = (by: string) => [{ id: '1', by, text: 'x', ts: new Date(at).toISOString() }] as Entry[];
  it('names the time, then says it is late', () => {
    expect(waitView(card, said('eduardo'), null, at + 60_000)).toEqual({ late: false, at: '10:18' });
    expect(waitView(card, said('eduardo'), null, at + 25 * 60_000)).toEqual({ late: false, at: '10:26' });
    expect(waitView(card, said('eduardo'), null, at + 31 * 60_000)!.late).toBe(true);
  });
  it('says nothing when Nexo owes nothing', () => {
    expect(waitView(card, said('nexo'), null, at)).toBeNull();
    expect(waitView({ ...card, status: 'done' }, said('eduardo'), null, at)).toBeNull();
    expect(waitView(card, said('eduardo'), { kind: 'thinking', note: '' }, at)).toBeNull();
    expect(waitView(card, [], null, at)).toBeNull();
  });
});

describe('what he is waiting on, from the lists', () => {
  const at = new Date(2026, 11, 25, 10, 0).getTime();
  const sent = (minutes: number, x: Partial<Card> = {}) => ({ id: `c${minutes}`, status: 'open', for: 'nexo', last: { by: 'eduardo', text: 'x', ts: new Date(at - minutes * 60_000).toISOString() }, ...x }) as Card;
  it('counts only his unanswered messages', () => {
    expect(waitSummary([sent(2)], at)).toBe('Nexo has 1 message of yours, usually answered by 10:16');
    expect(waitSummary([sent(2), sent(40)], at)).toBe('Nexo has 2 messages of yours, 1 late');
    expect(waitSummary([sent(40)], at)).toBe('Nexo has 1 message of yours, not answered yet');
    expect(waitSummary([sent(2, { status: 'done' }), sent(2, { for: 'you' }), sent(2, { last: { by: 'nexo', text: 'x', ts: 'x' } as Card['last'] & object })], at)).toBeNull();
    expect(waitOf({ id: 'n', status: 'open', for: 'nexo' } as Card, at)).toBeNull();
  });
});

describe('an answer being written in a card', () => {
  const at = Date.parse('2026-12-31T01:00:00Z');
  const call = (o: Partial<CardCall>): CardCall => ({ id: 'k', cardId: 'c', ts: '2026-12-31T01:00:00Z', status: 'working', note: 'Thinking', ...o });
  it('shows what is written so far', () => {
    expect(liveView([call({ partial: 'It opens at' })], [], at + 5000)).toEqual({ kind: 'thinking', note: 'Thinking', partial: 'It opens at' });
  });
  it('says that the PC stopped after three minutes without a beat', () => {
    expect(liveView([call({ beatAt: '2026-12-31T01:05:00Z' })], [], at + 7 * 60_000)?.kind).toBe('thinking');
    expect(liveView([call({ beatAt: '2026-12-31T01:05:00Z', partial: 'It' })], [], at + 9 * 60_000)).toEqual({ kind: 'stopped', partial: 'It' });
    expect(liveView([call({ note: 'Waiting for the one before' })], [], at + 9 * 60_000)?.kind).toBe('thinking');
  });
});

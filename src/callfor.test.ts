import { describe, expect, it } from 'vitest';
import { callWouldAnswer, hasResponse, liveView, UNREACHED_MS } from './callfor';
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

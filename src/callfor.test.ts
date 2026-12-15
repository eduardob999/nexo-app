import { describe, expect, it } from 'vitest';
import { callWouldAnswer, hasResponse } from './callfor';
import type { Card, Entry } from './types';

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

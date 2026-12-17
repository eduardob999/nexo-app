import { describe, expect, it, vi } from 'vitest';
import { askOptions, qrepliesStale, suggestedReplies } from './suggest';
import { flushQueued, queueSend } from './quicksend';
import type { Card } from './types';

const base: Card = { id: 'x', status: 'open', for: 'you', title: 'T' };
const nexo = (text: string, ts = '2026-12-17T10:00:00+09:00') => ({ by: 'nexo', text, ts });
const him = (text: string, ts = '2026-12-17T11:00:00+09:00') => ({ by: 'eduardo', text, ts });

describe('suggestedReplies', () => {
  it('uses the options Nexo wrote for the card', () => {
    expect(suggestedReplies({ ...base, qreplies: ['Keep 18:15', 'Move to 19:00'], qrepliesAt: '2026-12-17T10:00:00+09:00', last: nexo('Which?') })).toEqual(['Keep 18:15', 'Move to 19:00']);
  });
  it('drops options written before his latest reply', () => {
    const c = { ...base, qreplies: ['A', 'B'], qrepliesAt: '2026-12-17T10:00:00+09:00', last: him('A') };
    expect(qrepliesStale(c)).toBe(true);
    expect(suggestedReplies(c)).toEqual([]);
  });
  it('treats undated options as stale once he has replied, fresh while Nexo spoke last', () => {
    expect(qrepliesStale({ ...base, qreplies: ['A'], last: him('x') })).toBe(true);
    expect(qrepliesStale({ ...base, qreplies: ['A'], last: nexo('x') })).toBe(false);
  });
  it('reads a two-way question into its options', () => {
    expect(askOptions('Should I send the signed form on Monday, or wait for their reply?')).toEqual(['Send the signed form on Monday', 'Wait for their reply', 'Your call']);
  });
  it('offers yes and no for a yes or no question, and only the last question counts', () => {
    expect(askOptions('The shop opens at 10. Is 11:00 fine?')).toEqual(['Yes', 'No', 'Not sure yet']);
  });
  it('falls back to your call on an open question', () => {
    expect(askOptions('Which station do you leave from?')).toEqual(['Your call', 'Let me think']);
  });
  it('differs by kind of card instead of one generic set', () => {
    expect(suggestedReplies({ ...base, type: 'ASSIGNMENT' })).toContain('Submitted');
    expect(suggestedReplies({ ...base, type: 'INFO' })).toEqual(['Got it, close it']);
    expect(suggestedReplies({ ...base, type: 'TASK' })).toContain('Done');
    expect(suggestedReplies({ ...base, type: 'TRIP' })).toContain('On my way');
  });
  it('offers nothing where no reply is worth making', () => {
    expect(suggestedReplies({ ...base, type: 'HOLIDAY' })).toEqual([]);
    expect(suggestedReplies({ ...base, status: 'done', type: 'TASK' })).toEqual([]);
    expect(suggestedReplies({ ...base, for: 'nexo', type: 'TASK' })).toEqual([]);
    expect(suggestedReplies({ ...base, type: 'TASK', last: him('on it') })).toEqual([]);
    expect(suggestedReplies({ ...base, type: 'ANSWER' })).toEqual([]);
  });
  it('reads a question in Nexo\'s last message on an untyped card', () => {
    expect(suggestedReplies({ ...base, last: nexo('Do you want Thursday or Friday?') })).toEqual(['Thursday', 'Friday', 'Your call']);
  });
});

describe('queueSend', () => {
  it('sends after the wait unless undone', () => {
    vi.useFakeTimers();
    const sent: string[] = [];
    queueSend(() => sent.push('a'), 1000);
    const cancel = queueSend(() => sent.push('b'), 1000);
    expect(cancel()).toBe(true);
    vi.advanceTimersByTime(1000);
    expect(sent).toEqual(['a']);
    expect(cancel()).toBe(false);
    vi.useRealTimers();
  });
  it('flushes what is waiting at once, and only once', () => {
    vi.useFakeTimers();
    const sent: string[] = [];
    const cancel = queueSend(() => sent.push('c'), 1000);
    flushQueued();
    vi.advanceTimersByTime(2000);
    expect(sent).toEqual(['c']);
    expect(cancel()).toBe(false);
    vi.useRealTimers();
  });
});

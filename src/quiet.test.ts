import { describe, expect, it } from 'vitest';
import { isQuiet, seenAction } from './quiet';
import type { Card } from './types';

const now = new Date('2027-01-02T12:00:00+09:00');
const card = (over: Partial<Card> = {}): Card => ({ id: 'a', status: 'open', for: 'you', type: 'TASK', due: '2027-01-05', last: { by: 'nexo', text: 'x', ts: '2027-01-01T10:00:00+09:00' }, ...over });
const seen = { at: '2027-01-02T11:00:00Z', last: '2027-01-01T10:00:00+09:00' };

describe('isQuiet', () => {
  it('lasts until something new is written', () => {
    expect(isQuiet(card({ quiet: seen }), now)).toBe(true);
    expect(isQuiet(card({ quiet: seen, last: { by: 'nexo', text: 'y', ts: '2027-01-02T11:30:00+09:00' } }), now)).toBe(false);
  });
  it('never covers an alarm or an assignment', () => {
    expect(isQuiet(card({ quiet: seen, alarm: true }), now)).toBe(false);
    expect(isQuiet(card({ quiet: seen, type: 'ASSIGNMENT' }), now)).toBe(false);
  });
});

describe('seenAction', () => {
  it('closes a card that is only an answer or news', () => {
    expect(seenAction(card({ type: 'ANSWER' }), [], 0, now)).toBe('close');
    expect(seenAction(card({ type: 'INFO' }), [], 0, now)).toBe('close');
  });
  it('keeps one that still asks for something or is tied to another', () => {
    expect(seenAction(card(), [], 0, now)).toBe('quiet');
    expect(seenAction(card({ type: 'INFO' }), [], 1, now)).toBe('quiet');
    expect(seenAction(card({ type: 'INFO', ask: 'Which?' }), [], 0, now)).toBe('quiet');
    expect(seenAction(card({ type: 'INFO', items: [{ id: '1', text: 't' }] }), [], 0, now)).toBe('quiet');
    expect(seenAction(card({ type: 'ANSWER', last: { by: 'eduardo', text: 'q', ts: 'z' } }), [], 0, now)).toBe('quiet');
    expect(seenAction(card({ type: 'INFO' }), [card({ id: 'b', linkedNote: 'a' })], 0, now)).toBe('quiet');
  });
  it('only reads an alarm or an assignment', () => {
    expect(seenAction(card({ type: 'INFO', alarm: true }), [], 0, now)).toBe('read');
    expect(seenAction(card({ type: 'ASSIGNMENT' }), [], 0, now)).toBe('read');
  });
});

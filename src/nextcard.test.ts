import { describe, expect, it } from 'vitest';
import { nextInQueue } from './nextcard';

describe('the next card in his queue', () => {
  const order = ['a', 'b', 'c', 'd'];
  it('is the one after, also when the one he answered has left', () => {
    expect(nextInQueue(order, 'b', order)).toBe('c');
    expect(nextInQueue(order, 'b', ['a', 'c', 'd'])).toBe('c');
  });
  it('skips what is done and starts again at the top', () => {
    expect(nextInQueue(order, 'b', ['a', 'd'])).toBe('d');
    expect(nextInQueue(order, 'd', ['a', 'c'])).toBe('a');
  });
  it('takes one that arrived meanwhile, and is nothing when nothing is left or the card was not his', () => {
    expect(nextInQueue(order, 'd', ['d', 'new'])).toBe('new');
    expect(nextInQueue(order, 'd', ['d'])).toBeNull();
    expect(nextInQueue(order, 'x', order)).toBeNull();
  });
});

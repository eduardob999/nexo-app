import { describe, expect, it } from 'vitest';
import { afterDone, deskKey, neighbour } from './keys';

describe('keyboard at a computer', () => {
  it('does nothing while he types, except Esc', () => {
    for (const key of ['j', 'e', 'c', '1', '?', 'ArrowDown']) expect(deskKey({ key }, true)).toBeNull();
    expect(deskKey({ key: 'Escape' }, true)).toBe('close');
    expect(deskKey({ key: 'Escape', isComposing: true }, true)).toBeNull();   // Esc that cancels a Japanese conversion
  });
  it('leaves browser shortcuts alone', () => {
    expect(deskKey({ key: 'c', ctrlKey: true }, false)).toBeNull();
    expect(deskKey({ key: 'r', metaKey: true }, false)).toBeNull();
    expect(deskKey({ key: '1', altKey: true }, false)).toBeNull();
  });
  it('reads letters, arrows and numbers', () => {
    expect(['j', 'K', 'ArrowDown', 'E', 'r', 'l', 'c', '?', 'z'].map((key) => deskKey({ key }, false))).toEqual(['next', 'prev', 'next', 'done', 'reply', 'later', 'new', 'help', null]);
    expect(deskKey({ key: '4' }, false)).toEqual({ go: '#/drafts' });
  });
  it('closes one card when E is held down, and keeps moving when J is', () => {
    expect(deskKey({ key: 'e', repeat: true }, false)).toBeNull();
    expect(deskKey({ key: 'j', repeat: true }, false)).toBe('next');
  });
  it('moves through the list and stops at its ends', () => {
    const l = ['a', 'b', 'c'];
    expect([neighbour(l, null, 1), neighbour(l, null, -1), neighbour(l, 'a', 1), neighbour(l, 'c', 1), neighbour(l, 'a', -1), neighbour(l, 'gone', 1), neighbour([], 'a', 1)]).toEqual(['a', 'c', 'b', 'c', 'a', 'a', null]);
    expect([afterDone(l, 'b'), afterDone(l, 'c'), afterDone(['a'], 'a'), afterDone(l, 'x')]).toEqual(['c', 'b', null, null]);
  });
});

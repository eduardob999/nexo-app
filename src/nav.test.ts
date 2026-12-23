import { describe, expect, it } from 'vitest';
import { screenKey, step } from './nav';

describe('moving between screens', () => {
  it('goes into a card and back out', () => {
    const a = step(['today'], 'card:x');
    expect(a).toEqual({ stack: ['today', 'card:x'], dir: 'forward' });
    expect(step(a.stack, 'today')).toEqual({ stack: ['today'], dir: 'back' });
  });
  it('returns to the screen the card was opened from', () => {
    const s = step(step(['today'], 'upcoming').stack, 'card:x').stack;
    expect(step(s, 'upcoming')).toEqual({ stack: ['today', 'upcoming'], dir: 'back' });
  });
  it('moves sideways between sections, in either order', () => {
    expect(step(['today'], 'browse').dir).toBe('across');
    expect(step(['today', 'browse'], 'today').dir).toBe('across');
  });
  it('treats a screen under Browse as deeper', () => {
    expect(step(['browse'], 'notes').dir).toBe('forward');
    expect(step(['browse', 'notes'], 'browse').dir).toBe('back');
  });
  it('steps through linked cards one at a time', () => {
    const s = step(step(['today'], 'card:a').stack, 'card:b').stack;
    expect(step(s, 'card:a').dir).toBe('back');
  });
  it('keeps the list short', () => {
    let s = ['today'];
    for (let i = 0; i < 100; i += 1) s = step(s, `card:${i}`).stack;
    expect(s).toHaveLength(30);
  });
  it('knows one screen by one key', () => {
    expect(screenKey({ name: 'kaji', id: 'money' })).toBe('kaji');
    expect(screenKey({ name: 'search' })).toBe('today');
    expect(screenKey({ name: 'card', id: 'x' })).toBe('card:x');
  });
});

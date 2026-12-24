import { describe, expect, it, vi } from 'vitest';
import { keyMove, Typed } from './webkeys';
import type { WebEvent } from './websession';

const k = (key: string, m: Partial<Record<'ctrlKey' | 'metaKey' | 'shiftKey' | 'altKey', boolean>> = {}) => keyMove({ key, ctrlKey: false, metaKey: false, shiftKey: false, altKey: false, ...m });

describe('keys over the page', () => {
  it('go to the page, copy from it, or stay with the browser', () => {
    expect(k('Enter')).toEqual({ send: [{ t: 'key', k: 'Enter' }] });
    expect(k('Tab', { shiftKey: true })).toEqual({ send: [{ t: 'key', k: 'Shift+Tab' }] });
    expect(k('A', { metaKey: true })).toEqual({ send: [{ t: 'key', k: 'Control+a' }] });
    expect(k('c', { ctrlKey: true })).toEqual({ send: [{ t: 'copy' }] });
    expect(k('x', { ctrlKey: true })).toEqual({ send: [{ t: 'copy' }, { t: 'key', k: 'Control+x' }] });
    expect(k('F6')).toBe('leave');
    for (const e of [k('r', { ctrlKey: true }), k('v', { ctrlKey: true }), k('t', { ctrlKey: true }), k('a'), k('F5')]) expect(e).toBeNull();
  });
  it('keep their order, letters together and a held key counted', () => {
    vi.useFakeTimers();
    const out: WebEvent[] = [];
    const t = new Typed((e) => out.push(e));
    t.add('h'); t.add('i'); t.press({ t: 'key', k: 'Backspace' }); t.press({ t: 'key', k: 'Backspace' }); t.add('ey'); t.press({ t: 'copy' });
    t.press({ t: 'key', k: 'Enter' });
    vi.advanceTimersByTime(100);
    expect(out).toEqual([{ t: 'type', text: 'hi' }, { t: 'key', k: 'Backspace', n: 2 }, { t: 'type', text: 'ey' }, { t: 'copy' }, { t: 'key', k: 'Enter' }]);
    vi.useRealTimers();
  });
});

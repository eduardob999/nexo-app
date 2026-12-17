import { describe, expect, it, vi } from 'vitest';
import { badgeCount, showBadge } from './badge';
import type { Card } from './types';

const now = new Date('2026-11-02T12:00:00+09:00');
const c = (id: string, extra: Partial<Card> = {}): Card => ({ id, status: 'open', for: 'you', ...extra });

describe('badgeCount', () => {
  it('counts his cards due today, overdue or urgent', () => {
    expect(badgeCount([c('a', { due: '2026-11-02' }), c('b', { due: '2026-10-30' }), c('d', { prio: 'high' })], now)).toBe(3);
  });
  it('leaves out later, done, INFO and Nexo-lane cards', () => {
    expect(badgeCount([
      c('a', { due: '2026-11-09' }), c('b', { type: 'INFO', due: '2026-11-02' }), c('d', { due: '2026-11-02', status: 'done' }),
      c('e', { due: '2026-11-02', for: 'nexo', prio: 'high' }),
    ], now)).toBe(0);
  });
  it('counts an undated card, which Today lists as No date', () => {
    expect(badgeCount([c('a')], now)).toBe(1);
  });
  it('counts an assignment only once it is due today or late', () => {
    expect(badgeCount([c('a', { type: 'ASSIGNMENT', due: '2027-01-01' })], now)).toBe(0);
    expect(badgeCount([c('a', { type: 'ASSIGNMENT', due: '2026-11-02T23:59' })], now)).toBe(1);
  });
});

describe('showBadge', () => {
  it('sets a positive count and clears zero', () => {
    const nav = { setAppBadge: vi.fn(() => Promise.resolve()), clearAppBadge: vi.fn(() => Promise.resolve()) };
    showBadge(4, nav); showBadge(0, nav);
    expect(nav.setAppBadge).toHaveBeenCalledWith(4);
    expect(nav.clearAppBadge).toHaveBeenCalledOnce();
  });
  it('does nothing where the platform has no badge', () => {
    expect(() => showBadge(3, {})).not.toThrow();
  });
});

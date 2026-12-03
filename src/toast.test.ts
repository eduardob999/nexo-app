import { describe, expect, it } from 'vitest';
import { dropToast, MAX_TOASTS, pushToast, toastMs, type Toast } from './toast';

const t = (id: number, text: string, action = false): Toast => ({ id, text, tone: 'ok', ms: 4000, ...(action ? { action: { label: 'Undo', run: () => {} } } : {}) });

describe('toast queue', () => {
  it('puts the newest first', () => {
    expect(pushToast(pushToast([], t(1, 'a')), t(2, 'b')).map((x) => x.id)).toEqual([2, 1]);
  });
  it('keeps at most MAX_TOASTS, dropping the oldest', () => {
    let l: Toast[] = [];
    for (let i = 1; i <= MAX_TOASTS + 2; i += 1) l = pushToast(l, t(i, `m${i}`));
    expect(l.map((x) => x.id)).toEqual([5, 4, 3]);
  });
  it('replaces an identical plain toast instead of stacking it', () => {
    const l = pushToast(pushToast([t(1, 'Copied')], t(2, 'Other')), t(3, 'Copied'));
    expect(l.map((x) => x.id)).toEqual([3, 2]);
  });
  it('never merges away a toast that carries an Undo', () => {
    const l = pushToast(pushToast([], t(1, 'Marked done', true)), t(2, 'Marked done', true));
    expect(l.map((x) => x.id)).toEqual([2, 1]);
    expect(pushToast(l, t(3, 'Marked done')).map((x) => x.id)).toEqual([3, 2, 1]);
  });
  it('drops by id', () => {
    expect(dropToast([t(1, 'a'), t(2, 'b')], 1).map((x) => x.id)).toEqual([2]);
  });
  it('gives an action and a warning more time than a plain toast', () => {
    expect(toastMs('ok')).toBe(4000);
    expect(toastMs('warn')).toBe(5000);
    expect(toastMs('ok', { label: 'Undo', run: () => {} })).toBe(6000);
  });
});

import { describe, expect, it, vi } from 'vitest';
import { closeQuick, holdOpen, isQuick, quickHash } from './quick';

describe('the quick window', () => {
  it('is asked for by the address only', () => {
    expect(isQuick('?quick=1')).toBe(true);
    expect(isQuick('?add=1&quick=1')).toBe(true);
    expect(isQuick('?quick=0')).toBe(false);
    expect(isQuick('')).toBe(false);
  });
  it('starts on the chat, and keeps an address that names a screen', () => {
    expect(quickHash('')).toBe('#/chat');
    expect(quickHash('#/')).toBe('#/chat');
    expect(quickHash('#/drafts')).toBe('#/drafts');
  });
  it('waits for a message on its way out before closing', async () => {
    const close = vi.fn(); let sent: () => void = () => {};
    void holdOpen(new Promise<void>((r) => { sent = r; }));
    const done = closeQuick(close, 5000);
    await Promise.resolve();
    expect(close).not.toHaveBeenCalled();
    sent(); await done;
    expect(close).toHaveBeenCalledOnce();
  });
  it('closes anyway when the message cannot leave, and after one that failed', async () => {
    const close = vi.fn();
    void holdOpen(Promise.reject(new Error('no'))).catch(() => {});
    await closeQuick(close, 5000);
    void holdOpen(new Promise(() => {}));
    await closeQuick(close, 10);
    expect(close).toHaveBeenCalledTimes(2);
  });
});

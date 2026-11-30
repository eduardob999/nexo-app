import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HIDDEN_MS, pauseWhenHidden, retryDelay, type IdleEnv } from './idle';

describe('pauseWhenHidden', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  function setup() {
    const doc = Object.assign(new EventTarget(), { visibilityState: 'visible' as DocumentVisibilityState });
    const env = {
      win: { setTimeout: (f: () => void, ms: number) => setTimeout(f, ms), clearTimeout: (id: number) => clearTimeout(id) },
      doc,
    } as unknown as IdleEnv;
    const pause = vi.fn();
    const resume = vi.fn();
    const stop = pauseWhenHidden(pause, resume, env);
    const show = (v: DocumentVisibilityState) => { doc.visibilityState = v; doc.dispatchEvent(new Event('visibilitychange')); };
    return { pause, resume, stop, show };
  }

  it('never disconnects a window that stays on screen', () => {
    const s = setup();
    vi.advanceTimersByTime(48 * 3_600_000);
    expect(s.pause).not.toHaveBeenCalled();
  });

  it('pauses after a few minutes in the background and resumes on return', () => {
    const s = setup();
    s.show('hidden');
    vi.advanceTimersByTime(HIDDEN_MS - 1);
    expect(s.pause).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(s.pause).toHaveBeenCalledTimes(1);
    s.show('visible');
    expect(s.resume).toHaveBeenCalledTimes(1);
  });

  it('keeps the connection through a short trip to another app', () => {
    const s = setup();
    s.show('hidden');
    vi.advanceTimersByTime(60_000);
    s.show('visible');
    vi.advanceTimersByTime(HIDDEN_MS);
    expect(s.pause).not.toHaveBeenCalled();
    expect(s.resume).not.toHaveBeenCalled();
  });

  it('does nothing after being stopped', () => {
    const s = setup();
    s.stop();
    s.show('hidden');
    vi.advanceTimersByTime(HIDDEN_MS);
    expect(s.pause).not.toHaveBeenCalled();
  });
});

describe('retryDelay', () => {
  it('starts quickly, slows down, and never gives up', () => {
    expect(retryDelay(0)).toBe(6_000);
    expect(retryDelay(1)).toBeGreaterThan(retryDelay(0));
    expect(retryDelay(4)).toBe(15 * 60_000);
    expect(retryDelay(500)).toBe(15 * 60_000);
  });
});

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HIDDEN_MS, IDLE_MS, pauseWhenUnused, type IdleEnv } from './idle';

describe('pauseWhenUnused', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  function setup() {
    const win = new EventTarget();
    const doc = Object.assign(new EventTarget(), { visibilityState: 'visible' as DocumentVisibilityState });
    const env = {
      win: Object.assign(win, { setTimeout: (f: () => void, ms: number) => setTimeout(f, ms), clearTimeout: (id: number) => clearTimeout(id) }),
      doc,
    } as unknown as IdleEnv;
    const pause = vi.fn();
    const resume = vi.fn();
    const stop = pauseWhenUnused(pause, resume, env);
    const show = (v: DocumentVisibilityState) => { doc.visibilityState = v; doc.dispatchEvent(new Event('visibilitychange')); };
    const touch = () => { win.dispatchEvent(new Event('pointerdown')); };
    return { pause, resume, stop, show, touch };
  }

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

  it('pauses a screen left open and untouched, and resumes on the next touch', () => {
    const s = setup();
    vi.advanceTimersByTime(IDLE_MS);
    expect(s.pause).toHaveBeenCalledTimes(1);
    s.touch();
    expect(s.resume).toHaveBeenCalledTimes(1);
  });

  it('stays connected while it is being used', () => {
    const s = setup();
    for (let i = 0; i < 6; i += 1) { vi.advanceTimersByTime(IDLE_MS / 2); s.touch(); }
    expect(s.pause).not.toHaveBeenCalled();
  });

  it('ignores input while hidden', () => {
    const s = setup();
    s.show('hidden');
    vi.advanceTimersByTime(HIDDEN_MS);
    s.touch();
    expect(s.resume).not.toHaveBeenCalled();
  });

  it('does nothing after being stopped', () => {
    const s = setup();
    s.stop();
    vi.advanceTimersByTime(IDLE_MS);
    expect(s.pause).not.toHaveBeenCalled();
  });
});

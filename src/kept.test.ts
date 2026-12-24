import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { kept } from './kept';

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

it('says true once the server has it', async () => {
  await expect(kept(Promise.resolve(), 3000)).resolves.toBe(true);
  expect(vi.getTimerCount()).toBe(0);
});
it('stops waiting when nothing answers', async () => {
  const r = kept(new Promise(() => undefined), 3000);
  await vi.advanceTimersByTimeAsync(3000);
  await expect(r).resolves.toBe(false);
});
it('passes a refusal on while the screen still waits', async () => {
  await expect(kept(Promise.reject(new Error('no')), 3000)).rejects.toThrow('no');
});
it('reports a refusal that comes later', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  let refuse: (e: Error) => void = () => undefined;
  const r = kept(new Promise((_ok, no) => { refuse = no; }), 0);
  await vi.advanceTimersByTimeAsync(0);
  await expect(r).resolves.toBe(false);
  refuse(new Error('late'));
  await vi.advanceTimersByTimeAsync(0);
  expect(log).toHaveBeenCalledTimes(1);
});

import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { AWAKE_MS, SETTLE_MS, pace, runner, tilted } from './rest';

/** A window with its own clock: time only moves when a test moves it. */
let clock = 0, queue: ((t: number) => void)[] = [];
const advance = (ms: number) => { for (const end = clock + ms; clock < end;) { clock += 16; const q = queue; queue = []; q.forEach((f) => { f(clock); }); } };
beforeEach(() => {
  clock = 0; queue = [];
  vi.stubGlobal('window', new EventTarget());
  vi.stubGlobal('document', Object.assign(new EventTarget(), { hidden: false }));
  vi.stubGlobal('requestAnimationFrame', (f: (t: number) => void) => queue.push(f));
  vi.stubGlobal('cancelAnimationFrame', () => { queue = []; });
  vi.spyOn(performance, 'now').mockImplementation(() => clock);
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

it('runs at full speed, slows down and stops', () => {
  expect(pace(0)).toBe(1);
  expect(pace(AWAKE_MS)).toBe(1);
  expect(pace(AWAKE_MS + SETTLE_MS / 2)).toBeCloseTo(0.25);
  expect(pace(AWAKE_MS + SETTLE_MS)).toBe(0);
});
it('takes a real tilt and not a trembling hand', () => {
  expect(tilted([0, 0], [0.05, 0.05])).toBe(false);
  expect(tilted([0, 0], [0.3, 0])).toBe(true);
});
it('draws nothing once settled, and again after a touch', () => {
  const frame = vi.fn((_now: number, since: number) => pace(since) > 0);
  const r = runner(frame);
  advance(AWAKE_MS + SETTLE_MS + 500);
  const n = frame.mock.calls.length;
  expect(n).toBeGreaterThan(200);
  advance(20_000);
  expect(frame.mock.calls.length).toBe(n);
  window.dispatchEvent(new Event('pointerdown'));
  advance(1000);
  expect(frame.mock.calls.length).toBeGreaterThan(n + 20);
  r.stop();
  const end = frame.mock.calls.length;
  window.dispatchEvent(new Event('scroll'));
  advance(1000);
  expect(frame.mock.calls.length).toBe(end);
});

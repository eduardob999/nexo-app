/**
 * When the background may stop. It moves while he is using the app and settles to a still picture soon after, so an open
 * app left alone draws nothing at all. A touch, a scroll or tilting the phone wakes it.
 */
export const AWAKE_MS = 8000;
export const SETTLE_MS = 3000;

/** How fast its time runs, 1 to 0: full speed while awake, then slowing to a stop rather than freezing mid-drift. */
export function pace(sinceWake: number): number {
  if (sinceWake <= AWAKE_MS) return 1;
  const k = 1 - (sinceWake - AWAKE_MS) / SETTLE_MS;
  return k <= 0 ? 0 : k * k;
}

/** A phone in a hand never reports quite the same angle twice; only a real tilt counts. */
export const tilted = (a: readonly [number, number], b: readonly [number, number]): boolean => Math.hypot(a[0] - b[0], a[1] - b[1]) > 0.12;

/**
 * Calls `frame` about 30 times a second until it returns false, then nothing until something wakes it. `wake` is for the
 * caller's own signals; touching, scrolling and coming back to the app are watched here.
 */
export function runner(frame: (now: number, sinceWake: number) => boolean): { wake: () => void; stop: () => void } {
  let raf = 0, last = 0, woke = performance.now();
  const loop = (now: number) => {
    raf = 0;
    if (document.hidden) return;
    if (now - last >= 32) { last = now; if (!frame(now, now - woke)) return; }
    raf = requestAnimationFrame(loop);
  };
  const wake = () => { woke = performance.now(); if (!raf && !document.hidden) raf = requestAnimationFrame(loop); };
  const names = ['pointerdown', 'pointermove', 'touchmove', 'scroll'] as const;
  for (const n of names) window.addEventListener(n, wake, { passive: true });
  document.addEventListener('visibilitychange', wake);
  wake();
  return {
    wake,
    stop: () => {
      cancelAnimationFrame(raf); raf = 0;
      for (const n of names) window.removeEventListener(n, wake);
      document.removeEventListener('visibilitychange', wake);
    },
  };
}

/**
 * Stop talking to the server while the app is in the background.
 *
 * Copies of the app used up the free daily read limit on 2026-11-29 and 30. A window that is on screen stays
 * connected, however long it goes untouched: he keeps one open and relies on it being current. Only a hidden
 * one (minimised, another tab, locked phone) disconnects. Notifications are unaffected, they are pushed to the
 * service worker and do not use this connection. The local copy stays, and writes are queued by the SDK.
 */
export const HIDDEN_MS = 3 * 60_000;

/**
 * How long to wait before reopening a connection that is on screen and still has no answer from the server.
 * It keeps trying for ever, so a window left open cannot stay stale, but ever more slowly, so that a server
 * that is refusing (a spent quota) is asked four times an hour and no more.
 */
export function retryDelay(tries: number): number {
  const steps = [6_000, 30_000, 2 * 60_000, 5 * 60_000];
  return steps[tries] ?? 15 * 60_000;
}

export interface IdleEnv {
  win: Pick<Window, 'setTimeout' | 'clearTimeout'>;
  doc: Pick<Document, 'addEventListener' | 'removeEventListener' | 'visibilityState'>;
}

export function pauseWhenHidden(
  pause: () => void,
  resume: () => void,
  env: IdleEnv = { win: window, doc: document },
): () => void {
  const { win, doc } = env;
  let paused = false;
  let timer: number | undefined;

  const visibility = () => {
    win.clearTimeout(timer);
    if (doc.visibilityState === 'hidden') {
      timer = win.setTimeout(() => { if (!paused) { paused = true; pause(); } }, HIDDEN_MS);
      return;
    }
    if (paused) { paused = false; resume(); }
  };

  doc.addEventListener('visibilitychange', visibility);
  visibility();
  return () => {
    win.clearTimeout(timer);
    doc.removeEventListener('visibilitychange', visibility);
  };
}

/**
 * Stop talking to the server while nobody is using the app.
 *
 * A copy left open keeps its live queries running all night, and every time the connection is re-established the
 * server bills the documents again. That used up the free daily read limit on 2026-11-29 and 30. So the connection
 * is closed after a while in the background, or after a long time with no touch or key, and reopened on return.
 * The local copy stays on screen, and anything written meanwhile is queued by the SDK.
 */
export const HIDDEN_MS = 3 * 60_000;
export const IDLE_MS = 10 * 60_000;

const INPUTS = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart', 'focus'] as const;

export interface IdleEnv {
  win: Pick<Window, 'addEventListener' | 'removeEventListener' | 'setTimeout' | 'clearTimeout'>;
  doc: Pick<Document, 'addEventListener' | 'removeEventListener' | 'visibilityState'>;
}

export function pauseWhenUnused(
  pause: () => void,
  resume: () => void,
  env: IdleEnv = { win: window, doc: document },
): () => void {
  const { win, doc } = env;
  let paused = false;
  let timer: number | undefined;
  let deadline = 0;

  const stop = () => { if (!paused) { paused = true; pause(); } };
  const arm = (ms: number) => {
    win.clearTimeout(timer);
    deadline = Date.now() + ms;
    timer = win.setTimeout(stop, ms);
  };
  const used = () => {
    if (doc.visibilityState === 'hidden') return;
    if (paused) { paused = false; resume(); arm(IDLE_MS); return; }
    // pointermove fires constantly: only move the deadline once it has drifted by a few seconds
    if (deadline - Date.now() < IDLE_MS - 5_000) arm(IDLE_MS);
  };
  const visibility = () => {
    if (doc.visibilityState === 'hidden') { arm(HIDDEN_MS); return; }
    if (paused) { paused = false; resume(); }
    arm(IDLE_MS);
  };

  doc.addEventListener('visibilitychange', visibility);
  INPUTS.forEach((e) => win.addEventListener(e, used, { passive: true }));
  arm(doc.visibilityState === 'hidden' ? HIDDEN_MS : IDLE_MS);
  return () => {
    win.clearTimeout(timer);
    doc.removeEventListener('visibilitychange', visibility);
    INPUTS.forEach((e) => win.removeEventListener(e, used));
  };
}

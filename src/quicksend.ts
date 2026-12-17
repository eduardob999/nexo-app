/**
 * A reply tapped from the list waits a few seconds before it is written, so Undo is a real undo: once the entry is in
 * Firestore the sync may already have handed it to Nexo, and taking it back from there is not cheap. If the page is
 * hidden or closed inside the window, everything still waiting is sent at once rather than lost.
 */
export const QUICK_SEND_MS = 5000;

const pending = new Map<number, () => void>();
let nextId = 1;

function flushAll(): void {
  // Each run removes itself from the map, so the map is not cleared here or the runs would find nothing to do.
  [...pending.values()].forEach((r) => r());
}

let hooked = false;
function hook(): void {
  if (hooked || typeof document === 'undefined') return;
  hooked = true;
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flushAll(); });
  window.addEventListener('pagehide', flushAll);
}

/** Runs `send` after `ms` unless the returned cancel is called first. Cancel answers whether it was still in time. */
export function queueSend(send: () => void, ms = QUICK_SEND_MS): () => boolean {
  hook();
  const id = nextId++;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const run = () => { if (!pending.delete(id)) return; if (timer !== undefined) clearTimeout(timer); send(); };
  pending.set(id, run);
  timer = setTimeout(run, ms);
  return () => {
    if (!pending.delete(id)) return false;
    if (timer !== undefined) clearTimeout(timer);
    return true;
  };
}

/** For tests and for anything that must not wait (sign-out). */
export function flushQueued(): void { flushAll(); }

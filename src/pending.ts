import { addEntry, attachFile, attachToDraft } from './cards';
import { makeThumb, sendToDrive, watchPc } from './drive';
import type { Card, Draft } from './types';
import { alone, attachWith, drain, idbStore, stuckOf, thumbWith, toItems, type DrainResult, type QueueStore, type Steps, type Stuck } from './uploadqueue';

/**
 * The phone side of the upload queue: where the files wait, and the steps that send them.
 * See uploadqueue.ts for why. Nothing here throws to the caller: a failed send leaves the file queued.
 */
let store: QueueStore | null = null;
const queue = (): QueueStore => (store ??= idbStore());

const listeners = new Set<(s: PendingState) => void>();
export interface PendingState { count: number; busy: boolean; error: string; needsTap: boolean; pc?: boolean; stuck?: Stuck[] }
let state: PendingState = { count: 0, busy: false, error: '', needsTap: false };

function set(next: Partial<PendingState>): void {
  state = { ...state, ...next };
  listeners.forEach((l) => l(state));
}
export function watchPending(l: (s: PendingState) => void): () => void {
  listeners.add(l);
  l(state);
  void refreshCount();
  return () => { listeners.delete(l); };
}
async function refreshCount(): Promise<void> {
  try { const all = await queue().all(); set({ count: all.length, stuck: stuckOf(all) }); } catch { /* storage blocked: nothing can be queued either */ }
}

function stepsFor(interactive: boolean, direct: boolean): Steps {
  return {
    upload: (f, item) => sendToDrive(item, f, interactive, direct),
    thumb: thumbWith(makeThumb),
    // Guest receipts and Fude photos load their writers on demand, so the queue adds nothing to the first screen.
    attach: attachWith({
      card: (uid, target, up, thumb) => attachFile(uid, target, up, thumb),
      guestReceipt: async (uid, id, up, thumb) => { const { guestMarket } = await import('./moneystore'); await guestMarket.attach(uid, id, up, thumb); },
      homework: async (uid, setId, up, thumb) => { const { savePhoto } = await import('./modules/fude/store'); await savePhoto(uid, setId, up, thumb, new Date()); },
      draft: (uid, draftId, up) => attachToDraft(uid, { id: draftId } as Draft, up),
      courseAnswer: async (uid, answer, up, thumb) => { const { saveAnswer } = await import('./modules/course/answers'); await saveAnswer(uid, answer, up, thumb); },
    }),
    announce: async (item, up) => {
      if (!item.announce) return;
      await addEntry(item.uid, item.announce as Card, `Attached:\n${up.name}: ${up.viewUrl}`);
    },
  };
}

/** Takes a file out of the queue, at his word only. In turn with a send, which would otherwise put it back. */
export async function removePending(id: string): Promise<void> {
  await alone(() => queue().del(id));
  await refreshCount();
}

let running: Promise<DrainResult> | null = null;

/**
 * Send what is waiting. `interactive` is true only from inside a tap, because only then may Google's
 * sign-in window open; every automatic call is quiet and simply leaves the files queued.
 * `direct` sends them from this device, for when his PC did not manage it.
 */
export function sendPending(interactive = false, direct = false): Promise<DrainResult> {
  if (running) return running;
  set({ busy: true });
  running = (async () => {
    try {
      const r = await drain(queue(), stepsFor(interactive, direct));
      set({ count: r.waiting, busy: false, needsTap: r.needsTap, pc: r.pc === true, stuck: r.stuck ?? [], error: r.waiting > 0 ? (r.error ?? '') : '' });
      return r;
    } catch (e) {
      set({ busy: false, error: e instanceof Error ? e.message : 'Could not send' });
      return { done: 0, waiting: state.count, needsTap: false };
    } finally { running = null; }
  })();
  return running;
}

/**
 * Put files on a card (or receipt, or draft). They are written to the phone first, so they cannot be lost,
 * then sent at once if Google already allows it. Resolves with how many reached the card now.
 */
export async function queueFiles(
  uid: string, files: File[], extra: Parameters<typeof toItems>[2],
): Promise<DrainResult> {
  if (files.length === 0) return { done: 0, waiting: 0, needsTap: false };
  const items = toItems(uid, files, extra);
  askPersist();
  try { for (const i of items) await queue().put(i); }
  catch { throw new Error('This phone would not keep the file, so it was not saved. Try again.'); }
  await refreshCount();
  // A send already under way took its list before these arrived; without this they waited for the next minute's try.
  if (running) await running;
  return sendPending(true);
}

let persistAsked = false;
/**
 * Ask once per session that the browser never evicts the queue under storage pressure. Chrome grants it to an installed
 * PWA without a prompt; a refusal changes nothing (the queue still works, it is only evictable). The result is logged.
 */
function askPersist(): void {
  if (persistAsked) return;
  persistAsked = true;
  try {
    void navigator.storage?.persist?.().then((ok) => console.info(`[uploads] persistent storage ${ok ? 'granted' : 'not granted'}`), () => undefined);
  } catch { /* no StorageManager: nothing to ask */ }
}

/** Retry on the events that mean the network or the app is back. */
export function startPendingWatch(): () => void {
  const quiet = () => { void sendPending(false); };
  const onVisible = () => { if (document.visibilityState === 'visible') quiet(); };
  window.addEventListener('online', quiet);
  window.addEventListener('nexo:resume', quiet);
  document.addEventListener('visibilitychange', onVisible);
  const stopPc = watchPc();
  const timer = window.setInterval(() => { if (state.count > 0) quiet(); }, 60_000);
  quiet();
  return () => {
    window.removeEventListener('online', quiet);
    window.removeEventListener('nexo:resume', quiet);
    document.removeEventListener('visibilitychange', onVisible);
    window.clearInterval(timer);
    stopPc();
  };
}

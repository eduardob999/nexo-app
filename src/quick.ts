/**
 * The quick window: Nexo's chat in a small window of its own, opened on a computer by a key that works in any program.
 * A Windows shortcut opens `?quick=1`. The cursor is in the box, Esc closes it, and only one is ever open.
 */
export const isQuick = (search: string): boolean => new URLSearchParams(search).get('quick') === '1';

/** Where it starts: the chat, unless the address already names a screen. */
export const quickHash = (hash: string): string => (/^#\/.+/.test(hash) ? hash : '#/chat');

const sending = new Set<Promise<unknown>>();

/** A message on its way out. Closing waits for it, or it would sit on this PC until Nexo is opened again. */
export function holdOpen<T>(p: Promise<T>): Promise<T> {
  sending.add(p);
  const drop = () => { sending.delete(p); };
  p.then(drop, drop);
  return p;
}

/** Closes once everything is sent, or after `patience` when there is no connection: the message is saved here by then. */
export async function closeQuick(close: () => void = () => window.close(), patience = 4000): Promise<void> {
  await Promise.race([Promise.allSettled([...sending]), new Promise((r) => { setTimeout(r, patience); })]);
  close();
}

export function startQuick(w: Window = window): boolean {
  if (!isQuick(w.location.search)) return false;
  // Replaced, not added: a window with a history of its own may not close itself.
  w.history.replaceState(null, '', w.location.pathname + w.location.search + quickHash(w.location.hash));
  if (typeof BroadcastChannel !== 'undefined') {
    const line = new BroadcastChannel('nexo-quick');
    line.postMessage('here');
    line.onmessage = () => { void closeQuick(); };
  }
  const box = () => w.document.getElementById('chat-input')?.focus();
  w.addEventListener('focus', box);
  w.document.addEventListener('keydown', (e) => {
    // Esc first belongs to Japanese input and to whatever is open over the chat.
    if (e.key !== 'Escape' || e.isComposing || e.keyCode === 229 || e.defaultPrevented || w.document.querySelector('dialog[open]')) return;
    void closeQuick();
  });
  return true;
}

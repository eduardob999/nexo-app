export type Tone = 'ok' | 'warn';

/** One button on a toast, for undoing a one-tap act (Done, a rest day marked). */
export interface ToastAction { label: string; run: () => void }

export interface Toast {
  id: number;
  text: string;
  tone: Tone;
  action?: ToastAction;
  /** How long it stays, unpaused. Longer when there is something to press or something went wrong. */
  ms: number;
}

/** At most this many on screen; the oldest leaves first. */
export const MAX_TOASTS = 3;

/**
 * The queue after a new toast arrives: newest first, at most MAX_TOASTS. A toast with the same text and no action
 * replaces its older twin instead of stacking ("Copied" three times is one toast). Pure, so it is tested on its own.
 */
export function pushToast(list: readonly Toast[], t: Toast, max = MAX_TOASTS): Toast[] {
  const rest = t.action ? list : list.filter((x) => x.action || x.text !== t.text);
  return [t, ...rest].slice(0, max);
}

export function dropToast(list: readonly Toast[], id: number): Toast[] {
  return list.filter((x) => x.id !== id);
}

export function toastMs(tone: Tone, action?: ToastAction): number {
  return action ? 6000 : tone === 'warn' ? 5000 : 4000;
}

type Listener = (t: Toast) => void;
const listeners = new Set<Listener>();
let nextId = 1;

/** A short message at the bottom of the screen. Calm for what worked, a warning for what did not, and an optional action (Undo). */
export function flash(msg: string, tone: Tone = 'ok', action?: ToastAction): void {
  const t: Toast = { id: nextId++, text: msg, tone, ms: toastMs(tone, action), ...(action ? { action } : {}) };
  listeners.forEach((l) => l(t));
}
export function subscribeFlash(l: Listener): () => void {
  listeners.add(l);
  return () => { listeners.delete(l); };
}

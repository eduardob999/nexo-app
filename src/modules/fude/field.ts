import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { storeDraft, storedDraft } from '../../persist';
import { Autosaver, type SaveState } from './autosave';

/**
 * A page that is reloaded or closed does not wait for the database, so the last words also go to the phone's plain storage,
 * with the stored text they were typed over. When the box opens again they are put back only if that text is still the one.
 */
const KEEP = (key: string) => `fude-keep-${key}`;
function keep(key: string, base: string, text: string): void { if (text !== base) storeDraft(KEEP(key), JSON.stringify({ base, text })); }
export function keptText(raw: string, remote: string): string | null {
  try {
    const k = JSON.parse(raw) as { base?: unknown; text?: unknown };
    return typeof k.text === 'string' && k.base === remote && k.text !== remote ? k.text : null;
  } catch { return null; }
}

/**
 * A box saved when he leaves it. It follows the saved text (another device, the helper, a button on the same screen)
 * until he types in it, and leaving a box he did not type in writes nothing, so an old copy on a screen left open
 * never replaces newer text.
 */
export function useField(key: string, remote: string, save: (v: string) => void) {
  const [kept] = useState(() => keptText(storedDraft(KEEP(key), ''), remote));
  const [value, setValue] = useState(kept ?? remote);
  const now = useRef({ value, remote, save });
  now.current.remote = remote;
  now.current.save = save;
  const touched = useRef(kept !== null);
  const put = (v: string) => { now.current.value = v; setValue(v); };
  useEffect(() => { if (!touched.current) put(remote); }, [remote]);
  const blur = () => {
    if (!touched.current) return;
    touched.current = false;
    if (now.current.value !== now.current.remote) now.current.save(now.current.value);
  };
  // The back gesture takes the box away with no blur, and a hidden app may never come back: both save.
  useEffect(() => {
    const hide = () => { if (document.visibilityState === 'hidden') blur(); };
    document.addEventListener('visibilitychange', hide);
    const close = () => { if (touched.current) keep(key, now.current.remote, now.current.value); blur(); };
    window.addEventListener('pagehide', close);
    if (touched.current) blur();
    storeDraft(KEEP(key), '');
    return () => { document.removeEventListener('visibilitychange', hide); window.removeEventListener('pagehide', close); blur(); };
  // Reads refs only, so the first render's `blur` stays right.
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return {
    value,
    /** Text put there by a button, not typed: the button saves it itself. */
    set: put,
    change: (v: string) => { touched.current = true; put(v); },
    blur,
  };
}

/**
 * The text of an autosaved box, kept in step with the stored one. Text from another device is taken over while he has
 * nothing unsaved here, even with the cursor in the box: otherwise his next letter would save the old text over it.
 * A refused save leaves his words on the screen and says so.
 */
export function useSavedText(key: string, remote: string, save: (t: string) => void | Promise<void>, delay: number, box: () => HTMLTextAreaElement | null) {
  const [kept] = useState(() => keptText(storedDraft(KEEP(key), ''), remote));
  const [text, setText] = useState(kept ?? remote);
  const [state, setState] = useState<SaveState>('idle');
  const latest = useRef(save);
  latest.current = save;
  /** Saves not confirmed yet, and the stored text before them. */
  const sending = useRef(0);
  const before = useRef(remote);
  const [settled, setSettled] = useState(0);
  const saver = useRef<Autosaver | null>(null);
  if (saver.current === null) {
    saver.current = new Autosaver(remote, (t) => {
      sending.current++;
      Promise.resolve(latest.current(t)).then(() => { sending.current--; setSettled((n) => n + 1); }, () => {
        sending.current--; saver.current?.refused(); setSettled((n) => n + 1);
      });
    }, setState, delay);
  }
  const s = saver.current;
  useEffect(() => {
    const hide = () => { if (document.visibilityState === 'hidden') s.flush(); };
    const leave = () => { if (!s.clean) keep(key, before.current, s.value); s.flush(); };
    if (kept !== null && s.value !== kept) { s.change(kept); s.flush(); }
    storeDraft(KEEP(key), '');
    document.addEventListener('visibilitychange', hide);
    window.addEventListener('pagehide', leave);
    return () => { document.removeEventListener('visibilitychange', hide); window.removeEventListener('pagehide', leave); s.dispose(); };
  }, [s]); // eslint-disable-line react-hooks/exhaustive-deps
  const caret = useRef<[number, number] | null>(null);
  useEffect(() => {
    // Nothing new: the screen opened, or a refused write put the old text back and his words stay in the box.
    if (remote === before.current) return;
    const el = box();
    const typing = !!el && document.activeElement === el;
    if (typing && (sending.current > 0 || !s.clean)) return;
    if (sending.current === 0) before.current = remote;
    if (s.value === remote) return;
    if (typing && el && el.value !== remote) caret.current = [el.selectionStart, el.selectionEnd];
    setText(remote);
    s.adopt(remote);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [remote, settled]);
  useLayoutEffect(() => { const el = box(); if (caret.current && el) el.setSelectionRange(caret.current[0], caret.current[1]); caret.current = null; });
  return { text, setText, state, setState, saver: saver as RefObject<Autosaver> };
}

export const SAVE_TEXT: Record<SaveState, string> = { idle: '', dirty: 'Typing…', saved: 'Saved', refused: 'Not saved' };

/** An edit opened over something saved: null while closed. An unfinished one is kept on this device and is open again when he comes back. */
export function useKeptEdit(key: string): [string | null, (v: string | null) => void] {
  const [edit, set] = useState<string | null>(() => { try { return window.localStorage.getItem(`nexo-draft-${key}`); } catch { return null; } });
  return [edit, (v) => { set(v); storeDraft(key, v ?? ''); }];
}

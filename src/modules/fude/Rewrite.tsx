import { useEffect, useRef, useState } from 'react';
import { Autosaver, type SaveState } from './autosave';

/**
 * The second box beside the draft: he rewrites it in his own words while reading the original, then takes the
 * rewrite as the text before naturalizing. The rewrite is saved as it is typed, and the draft it replaces is kept.
 */
export function RewriteBox({ saved, before, text, count, onSave, onUse, onRestore, onClose }: {
  saved: string; before: string | undefined; text: string; count: (t: string) => string;
  onSave: (t: string) => void; onUse: (rewrite: string) => void; onRestore: (earlier: string) => void; onClose: () => void;
}) {
  const [value, setValue] = useState(saved);
  const [state, setState] = useState<SaveState>('idle');
  const latest = useRef(onSave);
  latest.current = onSave;
  const saver = useRef<Autosaver | null>(null);
  if (saver.current === null) saver.current = new Autosaver(saved, (t) => latest.current(t), setState, 900);
  // Leaving the step removes the box without a blur, so what is typed is saved on the way out.
  useEffect(() => () => { saver.current?.blur(); saver.current?.dispose(); }, []);
  useEffect(() => { if (document.activeElement?.id !== 'fude-rewrite-text') { setValue(saved); saver.current?.adopt(saved); } }, [saved]);
  const put = (t: string) => { setValue(t); saver.current?.change(t); saver.current?.blur(); };
  const ready = !!value.trim() && value.trim() !== text.trim();
  return (
    <section className="fude-rewrite" aria-label="Rewrite in my own words">
      <textarea id="fude-rewrite-text" className="hw-answer fude-text" autoCorrect="off" spellCheck placeholder="Rewrite it here in your own words" value={value}
        onChange={(e) => { setValue(e.target.value); saver.current?.change(e.target.value, (e.nativeEvent as InputEvent).isComposing === true); }}
        onCompositionStart={() => saver.current?.compositionStart()}
        onCompositionEnd={(e) => saver.current?.compositionEnd(e.currentTarget.value)}
        onBlur={() => saver.current?.blur()} />
      <div className="fude-counts">
        <span>My rewrite: {count(value)}</span>
        <span className={`hw-save ${state}`} aria-live="polite">{state === 'dirty' ? 'Typing…' : state === 'saved' ? 'Saved' : ''}</span>
      </div>
      <div className="fude-review">
        <button type="button" className="tool-chip" disabled={!ready} onClick={() => { saver.current?.blur(); onUse(value.trim()); }}>Use my rewrite as the text</button>
        {!value.trim() ? <button type="button" className="tool-chip" disabled={!text.trim()} onClick={() => put(text)}>Start from a copy</button> : null}
        {before && before.trim() !== text.trim() ? <button type="button" className="tool-chip" onClick={() => onRestore(before)}>Bring back the earlier draft</button> : null}
        <button type="button" className="tool-chip" onClick={() => { saver.current?.blur(); onClose(); }}>Close rewrite box</button>
      </div>
    </section>
  );
}

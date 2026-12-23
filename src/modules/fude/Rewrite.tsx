import { SAVE_TEXT, useSavedText } from './field';

/**
 * The second box beside the draft: he rewrites it in his own words while reading the original, then takes the
 * rewrite as the text before naturalizing. The rewrite is saved as it is typed, and the draft it replaces is kept.
 */
export function RewriteBox({ keep, saved, before, text, count, onSave, onUse, onRestore, onClose }: {
  keep: string; saved: string; before: string | undefined; text: string; count: (t: string) => string;
  onSave: (t: string) => void | Promise<void>; onUse: (rewrite: string) => void; onRestore: (earlier: string) => void; onClose: () => void;
}) {
  const { text: value, setText: setValue, state, saver } = useSavedText(keep, saved, onSave, 900, () => document.getElementById('fude-rewrite-text') as HTMLTextAreaElement | null);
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
        <span className={`hw-save ${state}`} aria-live="polite">{SAVE_TEXT[state]}</span>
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

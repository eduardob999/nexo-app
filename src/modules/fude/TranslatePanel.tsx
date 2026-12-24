/** The translation prompt, and the check of the Japanese he got back. Used by the old flow (steps 8 and 9) and the composer's Submit stage. */
import { useEffect, useRef, useState } from 'react';
import { useOneTap } from '../../ConfirmButton';
import { applyFix, type FudeDoc } from './documents';
import { useField } from './field';
import { lengthVerdict } from './lengths';
import { translationPrompt } from './translation';

export function TranslatePanel({ doc, text, onAsk, onClear, onSaveJa, onCheck, onClearCheck, part = 'both', extra }: { extra?: { request?: string; jaRule?: string; context?: string; header?: string; jaBudget?: { min?: number; max?: number } | undefined } | undefined; part?: 'prompt' | 'check' | 'both'; doc: FudeDoc; text: string; onAsk: () => void; onClear: () => void; onSaveJa?: ((doc: FudeDoc, ja: string) => void) | undefined; onCheck?: ((doc: FudeDoc, en: string, ja: string) => void) | undefined; onClearCheck?: ((doc: FudeDoc) => void) | undefined }) {
  const req = doc.translationRequest;
  const [copied, setCopied] = useState(false);
  const busy = req?.status === 'requested' || req?.status === 'working';
  const prompt = req?.status === 'ready' && req.items ? translationPrompt(req.text, req.items, { budget: doc.budget, ...(extra ?? {}) }) : '';
  const outdated = !!req && req.status === 'ready' && req.text !== text;
  const box = useField(`${doc.id}-ja`, doc.translationDraft ?? '', (v) => onSaveJa?.(doc, v));
  const ja = box.value;
  const one = useOneTap();
  const [skip, setSkip] = useState<number[]>([]);
  const chk = doc.translationCheck;
  const checking = chk?.status === 'requested' || chk?.status === 'working';
  const notes = chk?.status === 'ready' ? (chk.items ?? []).map((n, i) => ({ n, i })).filter((x) => !skip.includes(x.i)) : [];
  const jaChanged = chk?.status === 'ready' && chk.japanese !== ja;
  // In the assignment flow the glossary is built as soon as the step opens, so the prompt is simply there.
  const asked = useRef(false);
  useEffect(() => { if (extra && part === 'prompt' && !req && text.trim() && !asked.current) { asked.current = true; onAsk(); } }, [extra, part, req, text, onAsk]);
  return (
    <div className="fude-tools">
      {part === 'check' ? null : <div className="fude-review">
        {busy ? <span className="mut" role="status">Finding what is easy to mistranslate…</span>
          : <button type="button" className="tool-chip" disabled={!text.trim()} onClick={() => { setCopied(false); onAsk(); }}>{prompt ? 'Rebuild translation prompt' : 'Translation prompt'}</button>}
        {req?.status === 'error' ? <span className="hw-note" role="alert">{req.message}</span> : null}
        {req?.status === 'stale' ? <span className="mut">The text changed while it was working. Press the button again.</span> : null}
      </div>}
      {part !== 'check' && prompt ? (
        <section className="panel fude-tool" aria-label="Translation prompt">
          <header className="fude-tool-head"><h3>Translation prompt</h3><p>{req?.items?.length ?? 0} terms, names and nuances pinned down. Paste it into ChatGPT.</p></header>
          {outdated ? <p className="fude-tool-warn">You changed the text after this was built. Rebuild it before you copy.</p> : null}
          <textarea className="hw-answer fude-tool-box" readOnly rows={9} value={prompt} onFocus={(e) => e.currentTarget.select()} />
          <div className="fude-tool-actions">
            <button type="button" className="tool-chip" disabled={outdated} onClick={() => { void navigator.clipboard.writeText(prompt).then(() => setCopied(true), () => setCopied(false)); }}>{copied ? 'Copied' : 'Copy prompt'}</button>
            <button type="button" className="tool-chip" onClick={onClear}>Close</button>
          </div>
        </section>
      ) : null}
      {onCheck && part !== 'prompt' ? (
        <section className="panel fude-tool" aria-label="Translation check">
          <header className="fude-tool-head"><h3>Check the translation</h3><p>Paste the Japanese you got back. It is compared with your English above, sentence by sentence.</p></header>
          <textarea className="hw-answer fude-tool-box" lang="ja" rows={7} value={ja} placeholder="ここに日本語訳を貼り付け" autoCorrect="off"
            onChange={(e) => { box.change(e.target.value); setSkip([]); }} onBlur={box.blur} />
          <div className="fude-tool-actions">
            <span className={`fude-tool-count${extra?.jaBudget && lengthVerdict(ja, extra.jaBudget).status === 'over' ? ' bad' : ''}`}>{extra?.jaBudget ? lengthVerdict(ja, extra.jaBudget).message : `${Array.from(ja.replace(/\s+/g, '')).length} characters`}</span>
            {checking ? <span className="mut" role="status">Comparing with your English…</span>
              : <button type="button" className="tool-chip" disabled={!ja.trim() || !text.trim()} onClick={() => { setSkip([]); onCheck(doc, text, ja); }}>Submit for checking</button>}
          </div>
          {chk?.status === 'error' ? <p className="fude-tool-warn" role="alert">{chk.message}</p> : null}
          {chk?.status === 'ready' ? (
            <>
              {jaChanged ? <p className="fude-tool-warn">You changed the Japanese after this check. Submit again to check the new version.</p> : null}
              {notes.length === 0 ? <p className="mut">{(chk.items ?? []).length ? 'All notes handled.' : 'No departures from your English found.'}</p> : (
                <ul className="fude-notes" aria-label="Translation notes">
                  {notes.map(({ n, i }) => (
                    <li key={i}>
                      <p><b>{n.kind}</b>{n.find ? <> “{n.find}”</> : null}{n.en ? <> · English: “{n.en}”</> : null}</p>
                      <p>{n.msg}</p>
                      {n.fix ? <p className="fude-fix" lang="ja">→ {n.fix}</p> : null}
                      <div className="hw-photo-actions">
                        {n.fix && n.find && !jaChanged ? <button type="button" className="tool-chip" onClick={() => one(() => {
                          const next = applyFix(ja, n.find, n.fix);
                          if (next !== null) { box.set(next); onSaveJa?.(doc, next); setSkip((s) => [...s, i]); }
                        })}>Use this fix</button> : null}
                        <button type="button" className="tool-chip" onClick={() => one(() => setSkip((s) => [...s, i]))}>{n.fix ? 'Keep mine' : 'Got it'}</button>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
              <div className="fude-tool-actions"><button type="button" className="tool-chip" onClick={() => onClearCheck?.(doc)}>Close results</button></div>
            </>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}

/**
 * The last stage. An English report is copied and marked submitted. A Japanese one is finished here too: the translation prompt,
 * the versions he pastes back compared and merged, the count each way a course may count, and a check of what is on the page.
 */
import { isMine, localChecks, requirementsLine, wordRange, type Compose } from './compose';
import { useEffect, useState } from 'react';
import { ConfirmButton } from '../../ConfirmButton';
import type { ComposeApi } from './Compose';
import type { FudeDoc } from './documents';
import { compileContext, headerFor, jaBudgetOf, meJaRule } from './flow';
import { CompareBox, HeaderBox, JaRequirementBox, SkipTranslation, type FlowApi } from './Flow';
import { editorCounterNote, enWords, lengthVerdict } from './lengths';
import { countRows, pasteCheck } from './talk';
import { TranslatePanel } from './TranslatePanel';

export function Submit({ doc, api, capi, text, onCheck }: { doc: FudeDoc; api: FlowApi; capi: ComposeApi; text: string; onCheck: () => void }) {
  const flow = doc.flow ?? {};
  const toJa = flow.lectureLanguage === 'ja' && !flow.skipTranslation;
  const ja = (doc.translationDraft ?? '').trim();
  const out = toJa ? ja : text.trim();
  const budget = jaBudgetOf(doc);
  const len = lengthVerdict(ja, budget);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [page, setPage] = useState('');
  const done = !!flow.submittedAt;
  const archive = (doc as { archiveRequest?: { status?: string } }).archiveRequest;
  useEffect(() => setCopied(false), [out]);
  const submit = async () => {
    setBusy(true); setErr('');
    try { await api.submit(doc, { english: text.trim(), ...(toJa && ja ? { japanese: ja } : {}) }); } catch { setErr('Could not save. Check the connection and try again.'); }
    setBusy(false);
  };
  // What Check still says about the English text, so nothing left open there is found out after handing it in.
  const notMine = (doc.compose?.slots ?? []).filter((s) => s.kind === 'para' && !isMine(doc.compose as Compose, s)).length;
  const review = [requirementsLine(doc.assignmentCheck, text), ...localChecks(text, wordRange(doc), notMine).filter((k) => !k.ok)];
  const check = page.trim() && out ? pasteCheck(out, page) : undefined;
  return (
    <div className="fude-tools">
      {flow.lectureLanguage === 'ja' ? (
        <SkipTranslation doc={doc} api={api}>
          <details className="panel cmp-sec"><summary>Header lines<span className="mut">{headerFor(doc.flow).trim() ? 'filled in' : 'none'}</span></summary><HeaderBox doc={doc} api={api} /></details>
          <TranslatePanel doc={doc} text={text} onAsk={() => capi.askTranslation(doc, text)} onClear={() => capi.clearTranslation(doc)} onSaveJa={capi.saveJa} onCheck={capi.checkJa} onClearCheck={capi.clearCheckJa}
            extra={{ request: doc.requirements ?? '', jaRule: meJaRule(api.me), context: compileContext(doc.flow), header: headerFor(doc.flow), jaBudget: budget }} />
          <CompareBox doc={doc} api={api} text={text} ja={doc.translationDraft ?? ''} onUseMerged={(m) => capi.saveJa(doc, m)} />
          {ja ? <JaRequirementBox doc={doc} api={api} ja={ja} /> : null}
        </SkipTranslation>
      ) : null}
      <section className="panel fude-tool" aria-label="Final text">
        <header className="fude-tool-head"><h3>Final text{toJa ? ', in Japanese' : ''}</h3><p>{!out ? (toJa ? 'It appears here once a Japanese version is pasted above.' : 'Nothing written yet.') : toJa ? 'This is what you submit.' : `${enWords(text)} words.`}</p></header>
        {out ? <pre className="flow-pre cmp-final" {...(toJa ? { lang: 'ja' } : {})}>{out}</pre> : null}
        {out && toJa ? (<>
          <dl className="talk-counts">{countRows(ja).map((r) => <div key={r.label}><dt>{r.label}</dt><dd>{r.n.toLocaleString('en-GB')}</dd></div>)}</dl>
          <p className={len.status === 'over' ? 'fude-tool-warn' : 'mut'}>{len.message} {editorCounterNote}</p>
        </>) : null}
        <div className="fude-tool-actions">
          <button type="button" className="flow-primary" disabled={!out} onClick={() => { void navigator.clipboard.writeText(out).then(() => setCopied(true), () => setCopied(false)); }}>{copied ? 'Copied' : 'Copy text'}</button>
        </div>
      </section>
      {out ? (
        <section className="panel fude-tool" aria-label="Check the page">
          <header className="fude-tool-head"><h3>Is the right text on the page?</h3><p>Optional. Copy the submission page and paste it here.</p></header>
          <textarea className="hw-answer" rows={3} value={page} autoCorrect="off" aria-label="What is on the submission page" onChange={(e) => setPage(e.target.value)} />
          {check?.same ? <p role="status">It matches the final text exactly.</p> : null}
          {check && !check.same ? <div className="fude-tool-warn" role="status">It is different from here:<p>Final text: “{check.ours}”</p><p>On the page: “{check.theirs || 'nothing'}”</p></div> : null}
        </section>
      ) : null}
      <section className="panel fude-tool" aria-label="Submit">
        <ul className="flow-checks">
          {done || !text.trim() ? null : review.map((k) => <li key={k.key} className={k.ok ? 'ok' : 'no'}><span aria-hidden="true">{k.ok ? '✓' : '○'}</span>{k.label}</li>)}
          <li className={flow.aiRulesChecked ? 'ok' : 'no'}><span aria-hidden="true">{flow.aiRulesChecked ? '✓' : '○'}</span>Checked the course's generative-AI rules (disclosure, limits)</li>
        </ul>
        {done ? null : (
          <div className="fude-tool-actions">
            {text.trim() && review.some((k) => !k.ok) ? <button type="button" className="tool-chip" onClick={onCheck}>Back to Check</button> : null}
            {flow.aiRulesChecked ? null : <button type="button" className="tool-chip" onClick={() => api.save(doc, { aiRulesChecked: true })}>I checked the AI rules</button>}
          </div>
        )}
        {done ? (<>
          <p className="fude-tool-warn">Submitted {new Date(flow.submittedAt as string).toLocaleString('en-GB', { timeZone: 'Asia/Tokyo', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}.
            {archive?.status === 'ready' ? ' Archived on the computer.' : archive?.status === 'error' ? ' The archive could not be written.' : ' Archiving…'}</p>
          <div className="fude-tool-actions"><ConfirmButton className="tool-chip" label="Undo: not submitted" onConfirm={() => api.reopen(doc)} /></div>
        </>) : (
          <div className="fude-tool-actions">
            <button type="button" className="flow-primary" disabled={busy || !out} onClick={() => { void submit(); }}>{busy ? 'Saving…' : doc.cardId && api.canCloseCard ? 'Mark submitted and close the card' : 'Mark submitted'}</button>
          </div>
        )}
        {err ? <p className="fude-tool-warn" role="alert">{err}</p> : null}
      </section>
    </div>
  );
}

/** The final check on the Submit screen (rules in finalcheck.ts): one button, the answer with its fixes, and a box to ask or paste the page into. */
import { onEnterSend } from '../../enterkey';
import { useEffect, useRef } from 'react';
import { useOneTap } from '../../ConfirmButton';
import { usePersisted } from '../../persist';
import type { ComposeApi } from './Compose';
import type { FudeDoc } from './documents';
import { newId } from './compose';
import { finalTurns, fixPatch, lastCheck, looksLikePage, VERDICT, type FinalFix, type FinalTurn } from './finalcheck';
import { pasteCheck } from './talk';

export function FinalCheck({ doc, capi, out, ja }: { doc: FudeDoc; capi: ComposeApi; /** The exact text he will hand in. */ out: string; ja: boolean }) {
  const [said, setSaid] = usePersisted(`fude-${doc.id}-final`);
  const turns = finalTurns(doc);
  const last = turns[turns.length - 1];
  const busy = last?.status === 'requested' || last?.status === 'working';
  const check = lastCheck(doc, out);
  const page = looksLikePage(said) ? pasteCheck(out, said) : undefined;
  const end = useRef<HTMLDivElement | null>(null);
  const seen = useRef(last ? `${last.id}${last.status}` : '');
  useEffect(() => {
    const k = last ? `${last.id}${last.status}` : '';
    if (k === seen.current) return;
    seen.current = k;
    end.current?.scrollIntoView({ block: 'nearest', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }, [last?.id, last?.status]);
  const ask = (t: string) => { capi.sendFinal(doc, { id: newId('f'), order: Math.max(0, ...turns.map((x) => x.order)) + 1, said: t, text: out, status: 'requested', at: new Date().toISOString() }); };
  const send = () => { const t = said.trim(); if (t && !busy) { ask(t); setSaid(''); } };
  const state = busy ? '' : !check ? 'It reads the text against the assignment, the lecture and your notes.' : check.current ? 'This text has been checked.' : 'The text changed after the last check.';
  return (
    <section className="panel fude-tool final" aria-label="Final check">
      <header className="fude-tool-head"><h3>Final check</h3>{state ? <p>{state}</p> : null}</header>
      {turns.length > 1 ? (
        <details className="cmp-more"><summary>Earlier ({turns.length - 1})</summary><div className="final-past">{turns.slice(0, -1).map((t) => <Reply key={t.id} doc={doc} capi={capi} t={t} ja={ja} old />)}</div></details>
      ) : null}
      <div ref={end}>{last ? <Reply key={last.id} doc={doc} capi={capi} t={last} ja={ja} /> : null}</div>
      {busy || check?.current ? null : <div className="fude-tool-actions"><button type="button" className="flow-primary" onClick={() => ask('')}>{check ? 'Check it again' : 'Check it before I submit'}</button></div>}
      <div className="talk-say">
        <textarea className="hw-answer" rows={1} value={said} aria-label="Ask about the report, or paste the submission page" placeholder="Ask, or paste the page"
          onChange={(e) => setSaid(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !e.nativeEvent.isComposing) { e.preventDefault(); send(); } else onEnterSend(e, send); }} />
        <button type="button" className="flow-primary" disabled={!said.trim() || busy} onClick={send}>Send</button>
      </div>
      {page ? <p role="status" className={page.same ? 'mut' : 'fude-tool-warn'}>{page.same ? 'The text on that page matches the final text exactly.' : `That page is different from the final text at “${page.ours}”.`}</p> : null}
    </section>
  );
}

function Reply({ doc, capi, t, ja, old = false }: { doc: FudeDoc; capi: ComposeApi; t: FinalTurn; ja: boolean; old?: boolean }) {
  const one = useOneTap();
  const said = t.said ? (looksLikePage(t.said) ? 'The submission page' : t.said) : '';
  if (t.status === 'requested' || t.status === 'working') return <div className="final-a" aria-busy="true">{said ? <p className="talk-said">{said}</p> : null}<p className="mut" role="status">Reading it. About 20 seconds, and the PC has to be on.</p></div>;
  if (t.status === 'error') {
    return <div className="final-a">{said ? <p className="talk-said">{said}</p> : null}<p className="fude-tool-warn" role="alert">{t.reply}</p>{old ? null : <div className="fude-tool-actions"><button type="button" className="flow-primary" onClick={() => capi.sendFinal(doc, { ...t, status: 'requested' })}>Try again</button></div>}</div>;
  }
  const fixes = t.fixes ?? [];
  const patchOf = (f: FinalFix) => fixPatch(doc.compose, ja ? doc.translationDraft ?? '' : undefined, f.used ? f.to : f.find, f.used ? f.find : f.to);
  const use = (f: FinalFix) => {
    const p = patchOf(f);
    if (!p) return;
    if (p.ja !== undefined) capi.saveJa(doc, p.ja); else if (p.compose) capi.save(doc, p.compose);
    capi.markFixes(doc, t.id, fixes.map((x) => { if (x !== f) return x; const { used, ...rest } = x; return used ? rest : { ...rest, used: true }; }));
  };
  const asks = t.asks ?? [];
  const missing = asks.filter((a) => !a.ok);
  return (
    <div className="final-a" aria-live={old ? undefined : 'polite'}>
      {said ? <p className="talk-said">{said}</p> : null}
      {t.verdict && t.verdict !== 'answer' ? <p className={`final-v ${t.verdict}`}><span aria-hidden="true">{t.verdict === 'submit' ? '✓' : '!'}</span>{VERDICT[t.verdict]}</p> : null}
      <p>{t.reply}</p>
      {fixes.length ? (
        <ul className="final-fixes">{fixes.map((f, i) => {
          const can = !!patchOf(f);
          return (
            <li key={i}><p><s>{f.find}</s></p><p>{f.to || 'Remove it'}</p><small>{f.must ? '' : 'Optional. '}{f.why}</small>
              {can ? <button type="button" className={f.used || !f.must ? 'tool-chip' : 'flow-primary'} onClick={() => one(() => use(f))}>{f.used ? 'Used. Put it back' : 'Use it'}</button> : <small>{f.used ? 'Used.' : 'Those words are not in the text any more.'}</small>}</li>
          );
        })}</ul>
      ) : null}
      {asks.length ? (
        <details className="cmp-more" open={missing.length > 0}><summary>{missing.length ? `${missing.length} of ${asks.length} parts of the assignment not met` : 'Every part of the assignment is there'}</summary>
          <ul className="flow-checks">{asks.map((a) => <li key={a.what} className={a.ok ? 'ok' : 'no'}><span aria-hidden="true">{a.ok ? '✓' : '○'}</span><span>{a.what}{a.note ? <small> {a.note}</small> : null}</span></li>)}</ul></details>
      ) : null}
      {t.checked ? (
        <details className="cmp-more"><summary>{t.checked} statements read against the lecture{t.unsure?.length ? `, ${t.unsure.length} in doubt` : ''}</summary>
          {t.unsure?.length ? <ul className="cmp-list">{t.unsure.map((u) => <li key={u.said}>{u.said}<small> {u.source}</small></li>)}</ul> : <p className="mut">None goes against it.</p>}</details>
      ) : null}
    </div>
  );
}

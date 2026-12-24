/**
 * Fude v3, the composer. Four stages on one screen: Prepare (request, sources, first draft), Dictate (his rewrite, piece by
 * piece, each cleaned with minimal edits), Check (length, dashes, abbreviations, repeats, requirements, gaps, claims), Submit.
 * The pure rules are in compose.ts; the cleaning is done by the helper and comes back as a list of fixes with reasons.
 */
import { useEffect, useRef, useState } from 'react';
import { ConfirmButton } from '../../ConfirmButton';
import { usePersisted } from '../../persist';
import type { FudeDoc } from './documents';
import { useField, useKeptEdit } from './field';
import { AnswerStep, ContextStep, PromptStep, RequestStep, SourcesBox, type FlowApi } from './Flow';
import { STATUS_LABEL } from './assignment';
import {
  acceptedOf, assemble, composeProgress, currentSlot, fixSegments, headingOf, insertSlot, localChecks, newId, OPTION_LABEL, piecesOf,
  pieceWords, slotText, splitDraft, STAGES, WHY_LABEL, wordRange, type Compose, type Piece, type PieceOption, type PiecePatch, type Slot, type Stage,
  prepareSection,
} from './compose';
import { missingOwnInput } from './flow';
import { enWords } from './lengths';

/** What the composer needs from the module, on top of the flow's own calls. */
export interface ComposeApi {
  save: (doc: FudeDoc, patch: Record<string, unknown>) => void;
  addPiece: (doc: FudeDoc, piece: Piece) => void;
  patchPiece: (doc: FudeDoc, pid: string, patch: PiecePatch, clean?: boolean) => void;
  setText: (doc: FudeDoc, text: string) => void;
  askGaps: (doc: FudeDoc, text: string) => void;
  clearGaps: (doc: FudeDoc) => void;
  askAssignmentCheck: (doc: FudeDoc, text: string) => void;
  clearAssignmentCheck: (doc: FudeDoc) => void;
}

const dueText = (due?: string) => (due ? new Date(due).toLocaleString('en-GB', { timeZone: 'Asia/Tokyo', weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : 'no deadline');

/** The composer. `doc.compose` is set; the old screen stays one tap away for anything it still does (the Japanese translation). */
export function ComposeView({ doc, api, capi }: { doc: FudeDoc; api: FlowApi; capi: ComposeApi }) {
  const c = doc.compose as Compose;
  const started = !!c.slots?.length;
  const stage: Stage = c.stage ?? (started ? 'dictate' : 'prepare');
  const go = (s: Stage) => { capi.save(doc, { stage: s }); window.scrollTo(0, 0); };
  const prog = composeProgress(c);
  const text = assemble(c);
  // The document's own text follows the composed text, so the checks, the archive and every other screen see his words.
  useEffect(() => { if (started && text !== doc.text) capi.setText(doc, text); }, [started, text]); // eslint-disable-line react-hooks/exhaustive-deps
  const badge: Record<Stage, string> = {
    prepare: started ? '✓' : '',
    dictate: started ? `${prog.done}/${prog.total}` : '',
    check: '',
    submit: doc.flow?.submittedAt ? '✓' : '',
  };
  return (
    <main className="screen hw cmp">
      <header className="thread-top"><a className="icon-btn" aria-label="Back" href="#/homework"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m15 5-7 7 7 7" /></svg></a><span className="kicker">Report · due {dueText(doc.due)}</span></header>
      <h1 className="thread-title">{doc.title}</h1>
      <nav className="cmp-stages" aria-label="Stages">
        {STAGES.map((s) => (
          <button key={s.key} type="button" className={s.key === stage ? 'now' : ''} aria-current={s.key === stage ? 'step' : undefined} onClick={() => go(s.key)}>
            {s.label}{badge[s.key] ? <small>{badge[s.key]}</small> : null}
          </button>
        ))}
      </nav>
      {stage === 'prepare' ? <Prepare doc={doc} api={api} capi={capi} onStart={() => go('dictate')} /> : null}
      {stage === 'dictate' ? (started ? <Dictate doc={doc} capi={capi} onCheck={() => go('check')} /> : <Empty onGo={() => go('prepare')} />) : null}
      {stage === 'check' ? <Check doc={doc} api={api} capi={capi} text={text} onDictate={() => go('dictate')} /> : null}
      {stage === 'submit' ? <Submit doc={doc} api={api} capi={capi} text={text} /> : null}
      <p className="cmp-foot mut">
        <button type="button" className="link-btn" onClick={() => capi.save(doc, { off: true })}>Open the old ten-step screen</button>
      </p>
    </main>
  );
}

function Empty({ onGo }: { onGo: () => void }) {
  return (
    <section className="panel cmp-card">
      <p>There is no draft to read from yet. Paste or write the first draft in Prepare, then start dictating.</p>
      <div className="fude-tool-actions"><button type="button" className="flow-primary" onClick={onGo}>Go to Prepare</button></div>
    </section>
  );
}

// ---- Prepare -----------------------------------------------------------------------------------------------------
function Prepare({ doc, api, capi, onStart }: { doc: FudeDoc; api: FlowApi; capi: ComposeApi; onStart: () => void }) {
  const c = doc.compose as Compose;
  const started = !!c.slots?.length;
  const box = useField(`${doc.id}-draft`, c.draft ?? (started ? '' : doc.text), (v) => capi.save(doc, { draft: v }));
  const draft = box.value;
  const ctx = (doc.flow?.contextItems ?? []).filter((i) => i.on).length;
  const hasRequest = !!(doc.requirements ?? '').trim();
  const own = missingOwnInput(doc).length;
  // Decided once on opening, so a section does not close under him while he is typing in it.
  const [first] = useState(() => prepareSection({ hasDraft: started || !!draft.trim(), hasRequest, sources: ctx, ownMissing: own }));
  const start = () => { capi.save(doc, { draft, slots: splitDraft(draft), pieces: {}, keep: [], current: undefined, stage: 'dictate' }); onStart(); };
  return (
    <div className="cmp-prep">
      <details className="panel cmp-sec" open={first === 1 || undefined}>
        <summary><b>1</b> Request<span className="mut">{(doc.requirements ?? '').trim() ? 'filled in' : 'empty'}</span></summary>
        <RequestStep doc={doc} api={api} />
      </details>
      <details className="panel cmp-sec" open={first === 2 || undefined}>
        <summary><b>2</b> Sources<span className="mut">{ctx ? `${ctx} ticked` : 'none yet'}{own ? ' · your view missing' : ''}</span></summary>
        <p className="mut cmp-pad">Note photos, the lecture transcript and mail. Every fact in your dictation is checked against what is ticked here, the request and ME.md.</p>
        <ContextStep doc={doc} api={api} />
      </details>
      <details className="panel cmp-sec">
        <summary><b>3</b> Research<span className="mut">{doc.flow?.research?.trim() ? 'pasted' : 'optional'}</span></summary>
        <PromptStep doc={doc} api={api} kind="research" />
        <AnswerStep doc={doc} api={api} />
      </details>
      <details className="panel cmp-sec" open={first === 4 || undefined}>
        <summary><b>4</b> First draft<span className="mut">{draft.trim() ? 'written' : 'empty'}</span></summary>
        <div className="cmp-open">
        <details className="cmp-inner"><summary>Draft prompt to paste into a model</summary><PromptStep doc={doc} api={api} kind="draft" /></details>
        <textarea id="cmp-draft" className="hw-answer cmp-draft" rows={12} autoCorrect="off" value={draft} readOnly={started}
          placeholder="Paste the first draft here, headings included. You will read it paragraph by paragraph and dictate your own version."
          onChange={(e) => box.change(e.target.value)} onBlur={box.blur} />
        <div className="fude-tool-actions">
          <span className="fude-tool-count">{enWords(draft)} words · {splitDraft(draft).filter((s) => s.kind === 'para').length} paragraphs</span>
          {started
            ? <ConfirmButton className="tool-chip" label="Start over from a new draft" armedLabel="Tap again: drops what you dictated" onConfirm={() => capi.save(doc, { slots: [], pieces: {}, keep: [], current: undefined })} />
            : <button type="button" className="flow-primary" disabled={!draft.trim()} onClick={start}>Start dictating</button>}
        </div>
        {started ? <p className="mut">Dictation has started, so the draft is fixed. To add a paragraph the draft lacks, use “New paragraph” in Dictate.</p> : null}
        </div>
      </details>
    </div>
  );
}

// ---- Dictate -----------------------------------------------------------------------------------------------------
function Dictate({ doc, capi, onCheck }: { doc: FudeDoc; capi: ComposeApi; onCheck: () => void }) {
  const c = doc.compose as Compose;
  const [view, setView] = useState<'para' | 'all'>('para');
  const paras = (c.slots ?? []).filter((s) => s.kind === 'para');
  const slot = currentSlot(c);
  const open = (s: Slot) => { capi.save(doc, { current: s.id }); setView('para'); window.scrollTo(0, 0); };
  const prog = composeProgress(c);
  return (
    <>
      <div className="cmp-viewbar" role="group" aria-label="View">
        <button type="button" className={`tool-chip${view === 'para' ? ' on' : ''}`} aria-pressed={view === 'para'} onClick={() => setView('para')}>Paragraph</button>
        <button type="button" className={`tool-chip${view === 'all' ? ' on' : ''}`} aria-pressed={view === 'all'} onClick={() => setView('all')}>Whole text</button>
        <span className="fude-tool-count">{prog.done} of {prog.total} in your words{prog.waiting ? ` · ${prog.waiting} cleaning` : ''}</span>
      </div>
      {view === 'all' ? <Overview doc={doc} onOpen={open} onCheck={onCheck} /> : slot ? <ParagraphView key={slot.id} doc={doc} capi={capi} slot={slot} index={paras.indexOf(slot)} total={paras.length} onOpen={open} onCheck={onCheck} /> : null}
    </>
  );
}

function ParagraphView({ doc, capi, slot, index, total, onOpen, onCheck }: { doc: FudeDoc; capi: ComposeApi; slot: Slot; index: number; total: number; onOpen: (s: Slot) => void; onCheck: () => void }) {
  const c = doc.compose as Compose;
  const paras = (c.slots ?? []).filter((s) => s.kind === 'para');
  const prev = paras[index - 1];
  const next = paras[index + 1];
  const heading = headingOf(c, slot.id);
  const accepted = acceptedOf(c, slot.id);
  const live = piecesOf(c, slot.id).filter((p) => p.status !== 'accepted');
  const kept = c.keep?.includes(slot.id);
  const [heard, setHeard] = usePersisted(`fude-${doc.id}-${slot.id}`);
  const box = useRef<HTMLTextAreaElement | null>(null);
  const send = () => {
    const h = heard.trim();
    if (!h) return;
    const order = Math.max(0, ...Object.values(c.pieces ?? {}).map((p) => p.order)) + 1;
    capi.addPiece(doc, { id: newId('p'), slot: slot.id, order, heard: h, status: 'requested' });
    setHeard('');
    box.current?.focus();
  };
  const toggleKeep = () => capi.save(doc, { keep: kept ? (c.keep ?? []).filter((k) => k !== slot.id) : [...(c.keep ?? []), slot.id] });
  const addAfter = () => { const s: Slot = { id: newId('s'), kind: 'para', text: '' }; capi.save(doc, { slots: insertSlot(c.slots ?? [], slot.id, s), current: s.id }); };
  const yours = slotText(c, slot);
  return (
    <>
      <div className="cmp-nav">
        <button type="button" className="cmp-arrow" disabled={!prev} aria-label="Previous paragraph" onClick={() => prev && onOpen(prev)}>‹</button>
        <div><span className="kicker">Paragraph {index + 1} of {total}</span>{heading ? <b>{heading}</b> : null}</div>
        <button type="button" className="cmp-arrow" disabled={!next} aria-label="Next paragraph" onClick={() => next && onOpen(next)}>›</button>
      </div>
      <section className="cmp-draftcard" aria-label="Draft paragraph">
        <span className="kicker">Draft</span>
        {slot.text ? <p>{slot.text}</p> : <p className="mut">A paragraph the draft does not have. Dictate it from your notes.</p>}
      </section>
      <section className="panel cmp-card" aria-label="Your version">
        <span className="kicker">Your version</span>
        {accepted.length ? (
          <p className="cmp-yours">{accepted.map((p) => <AcceptedPiece key={p.id} doc={doc} capi={capi} p={p} />)}</p>
        ) : kept ? <p className="cmp-yours mut">Keeping the draft's wording for this paragraph.</p> : <p className="mut">Nothing yet. Read the draft, then dictate your version below, a sentence or a few at a time.</p>}
        {live.map((p) => <PieceCard key={p.id} doc={doc} capi={capi} p={p} />)}
        <label className="cmp-input">
          <span className="sr">Dictate here</span>
          <textarea ref={box} className="hw-answer" rows={4} value={heard} autoCorrect="off" spellCheck={false}
            placeholder="Tap the microphone on your keyboard and say your version of the next sentence."
            onChange={(e) => setHeard(e.target.value)} />
        </label>
        <div className="fude-tool-actions">
          <span className="fude-tool-count">{enWords(heard) ? `${enWords(heard)} words` : ''}</span>
          <button type="button" className="flow-primary" disabled={!heard.trim()} onClick={send}>Clean</button>
        </div>
        <div className="fude-tool-actions cmp-small">
          {!accepted.length && slot.text ? <button type="button" className={`tool-chip${kept ? ' on' : ''}`} aria-pressed={!!kept} onClick={toggleKeep}>Keep the draft wording</button> : null}
          <button type="button" className="tool-chip" onClick={addAfter}>New paragraph after this</button>
        </div>
      </section>
      <div className="flow-nav">
        {prev ? <button type="button" className="tool-chip" onClick={() => onOpen(prev)}>Previous</button> : <span />}
        {next ? <button type="button" className={`flow-next${yours ? ' ready' : ''}`} onClick={() => onOpen(next)}>Next paragraph</button>
          : <button type="button" className="flow-next ready" onClick={onCheck}>Final check</button>}
      </div>
    </>
  );
}

/** A piece already in the paragraph. Tap to change it or take it back out. */
function AcceptedPiece({ doc, capi, p }: { doc: FudeDoc; capi: ComposeApi; p: Piece }) {
  const [open, setOpen] = useState(false);
  const [edit, setEdit] = useKeptEdit(`fude-${doc.id}-${p.id}`);
  if (edit !== null) {
    return (
      <span className="cmp-edit">
        <textarea className="hw-answer" rows={3} value={edit} onChange={(e) => setEdit(e.target.value)} autoFocus />
        <span className="fude-tool-actions">
          <button type="button" className="tool-chip" onClick={() => setEdit(null)}>Cancel</button>
          <button type="button" className="flow-primary" onClick={() => { capi.patchPiece(doc, p.id, { text: edit.trim() }); setEdit(null); setOpen(false); }}>Save</button>
        </span>
      </span>
    );
  }
  return (
    <>
      <button type="button" className={`cmp-piece${open ? ' sel' : ''}`} aria-expanded={open} onClick={() => setOpen(!open)}>{pieceWords(p)}</button>{' '}
      {open ? (
        <span className="cmp-piece-actions">
          <button type="button" className="tool-chip" onClick={() => setEdit(pieceWords(p))}>Edit</button>
          <button type="button" className="tool-chip" onClick={() => { capi.patchPiece(doc, p.id, { status: 'ready' }); setOpen(false); }}>Back to review</button>
          <ConfirmButton className="tool-chip" label="Remove" onConfirm={() => capi.patchPiece(doc, p.id, { status: 'discarded' })} />
        </span>
      ) : null}
    </>
  );
}

/** A dictated piece being cleaned, or cleaned and waiting for him: the fixes with their reasons, the options, the facts. */
function PieceCard({ doc, capi, p }: { doc: FudeDoc; capi: ComposeApi; p: Piece }) {
  const [edit, setEdit] = useKeptEdit(`fude-${doc.id}-${p.id}`);
  const [heardEdit, setHeardEdit] = useKeptEdit(`fude-${doc.id}-${p.id}-heard`);
  const busy = p.status === 'requested' || p.status === 'working';
  const setOption = (o: PieceOption, decision: 'accept' | 'reject') =>
    capi.patchPiece(doc, p.id, { options: (p.options ?? []).map((x) => (x.id === o.id ? { ...x, decision } : x)), text: undefined });
  const flagged = (p.facts ?? []).filter((f) => f.status !== 'supported');
  const supported = (p.facts ?? []).filter((f) => f.status === 'supported');
  const accept = () => { capi.patchPiece(doc, p.id, { status: 'accepted', ...(edit !== null ? { text: edit.trim() } : {}) }); setEdit(null); };
  if (busy) {
    return (
      <article className="cmp-piececard busy" aria-busy="true">
        <p className="mut" role="status">Cleaning…</p>
        <p className="cmp-heard">{p.heard}</p>
      </article>
    );
  }
  if (p.status === 'error') {
    return (
      <article className="cmp-piececard">
        <p className="fude-tool-warn" role="alert">{p.message ?? 'The cleaner could not run.'}</p>
        <p className="cmp-heard">{p.heard}</p>
        <div className="fude-tool-actions">
          <ConfirmButton className="tool-chip" label="Discard" onConfirm={() => capi.patchPiece(doc, p.id, { status: 'discarded' })} />
          <button type="button" className="flow-primary" onClick={() => capi.patchPiece(doc, p.id, { status: 'requested', message: undefined }, true)}>Try again</button>
        </div>
      </article>
    );
  }
  const clean = p.clean ?? p.heard;
  const words = pieceWords(p);
  return (
    <article className="cmp-piececard" aria-label="Cleaned piece">
      {edit !== null ? (
        <textarea className="hw-answer" rows={4} value={edit} onChange={(e) => setEdit(e.target.value)} autoFocus />
      ) : (
        <p className="cmp-clean">
          {words === clean ? fixSegments(clean, p.fixes).map((s, i) => (s.fix ? <mark key={i} className={`cmp-fix why-${s.fix.why}`}>{s.text}</mark> : <span key={i}>{s.text}</span>)) : words}
        </p>
      )}
      {p.fixes?.length ? (
        <ul className="cmp-list" aria-label="Fixes">
          {p.fixes.map((f, i) => (
            <li key={i}><b className={`why-${f.why}`}>{WHY_LABEL[f.why]}</b> <s>{f.from}</s> → {f.to}{f.note ? <small> · {f.note}</small> : null}</li>
          ))}
        </ul>
      ) : <p className="mut cmp-none">No fixes: this is exactly what was heard.</p>}
      {p.options?.length ? (
        <ul className="cmp-list cmp-options" aria-label="Optional points">
          {p.options.map((o) => (
            <li key={o.id}>
              <p><b className="opt">{OPTION_LABEL[o.kind]}</b> “{o.find}” → “{o.suggest}”{o.note ? <small> · {o.note}</small> : null}</p>
              <span className="fude-tool-actions">
                <button type="button" className={`tool-chip${o.decision === 'accept' ? ' on' : ''}`} aria-pressed={o.decision === 'accept'} onClick={() => setOption(o, 'accept')}>Use it</button>
                <button type="button" className={`tool-chip${o.decision !== 'accept' ? ' on' : ''}`} aria-pressed={o.decision !== 'accept'} onClick={() => setOption(o, 'reject')}>Keep mine</button>
              </span>
            </li>
          ))}
        </ul>
      ) : null}
      {flagged.length ? (
        <ul className="cmp-list cmp-facts" aria-label="Facts to check">
          {flagged.map((f, i) => (
            <li key={i}><b className={`fact-${f.status}`}>{f.status === 'contradicted' ? 'Sources differ' : 'Not in your sources'}</b> {f.claim}{f.note ? <small> · {f.note}</small> : null}{f.quote ? <q>{f.quote}</q> : null}</li>
          ))}
        </ul>
      ) : null}
      {supported.length ? <details className="cmp-more"><summary>{supported.length} claim{supported.length === 1 ? '' : 's'} found in your sources</summary>
        <ul className="cmp-list">{supported.map((f, i) => <li key={i}>{f.claim}<q>{f.quote}</q></li>)}</ul></details> : null}
      {p.dropped?.length ? <details className="cmp-more"><summary>{p.dropped.length} suggested fix{p.dropped.length === 1 ? '' : 'es'} not applied</summary>
        <ul className="cmp-list">{p.dropped.map((f, i) => <li key={i}><s>{f.from}</s> → {f.to}<small> · {f.reason ?? f.note}</small></li>)}</ul></details> : null}
      <details className="cmp-more">
        <summary>What was heard</summary>
        {heardEdit !== null ? (<>
          <textarea className="hw-answer" rows={4} value={heardEdit} onChange={(e) => setHeardEdit(e.target.value)} />
          <div className="fude-tool-actions"><button type="button" className="tool-chip" onClick={() => setHeardEdit(null)}>Cancel</button>
            <button type="button" className="flow-primary" disabled={!heardEdit.trim()} onClick={() => { capi.patchPiece(doc, p.id, { heard: heardEdit.trim(), status: 'requested', text: undefined, clean: undefined, fixes: undefined, options: undefined, facts: undefined, dropped: undefined }, true); setHeardEdit(null); }}>Clean again</button></div>
        </>) : (<>
          <p className="cmp-heard">{p.heard}</p>
          <button type="button" className="tool-chip" onClick={() => setHeardEdit(p.heard)}>Correct it and clean again</button>
        </>)}
      </details>
      <div className="fude-tool-actions">
        <ConfirmButton className="tool-chip" label="Discard" onConfirm={() => capi.patchPiece(doc, p.id, { status: 'discarded' })} />
        {edit === null ? <button type="button" className="tool-chip" onClick={() => setEdit(words)}>Edit</button> : <button type="button" className="tool-chip" onClick={() => setEdit(null)}>Cancel edit</button>}
        <button type="button" className="flow-primary" onClick={accept}>Add to paragraph</button>
      </div>
    </article>
  );
}

/** The whole text, paragraph by paragraph, each with the draft paragraph it replaces beside it. */
function Overview({ doc, onOpen, onCheck }: { doc: FudeDoc; onOpen: (s: Slot) => void; onCheck: () => void }) {
  const c = doc.compose as Compose;
  return (
    <section className="cmp-overview" aria-label="Whole text">
      {(c.slots ?? []).map((s) => {
        if (s.kind === 'heading') return <h2 key={s.id} className="cmp-h">{s.text}</h2>;
        const yours = slotText(c, s);
        const waiting = piecesOf(c, s.id).filter((p) => p.status !== 'accepted').length;
        return (
          <button key={s.id} type="button" className={`cmp-row${yours ? '' : ' todo'}`} onClick={() => onOpen(s)}>
            <span className="cmp-yours-col">{yours || <span className="mut">Not dictated yet{waiting ? ` · ${waiting} waiting` : ''}</span>}</span>
            <span className="cmp-draft-col">{s.text || 'No draft paragraph'}</span>
          </button>
        );
      })}
      <div className="flow-nav"><span /><button type="button" className="flow-next ready" onClick={onCheck}>Final check</button></div>
    </section>
  );
}

// ---- Check -------------------------------------------------------------------------------------------------------
function Check({ doc, api, capi, text, onDictate }: { doc: FudeDoc; api: FlowApi; capi: ComposeApi; text: string; onDictate: () => void }) {
  const c = doc.compose as Compose;
  const notDictated = (c.slots ?? []).filter((s) => s.kind === 'para' && !slotText(c, s).trim()).length;
  const checks = localChecks(text, wordRange(doc), notDictated);
  const ac = doc.assignmentCheck;
  const acBusy = ac?.status === 'requested' || ac?.status === 'working';
  const acItems = ac?.status === 'ready' ? ac.items ?? [] : [];
  const gc = doc.gapCheck;
  const gcBusy = gc?.status === 'requested' || gc?.status === 'working';
  const addGap = (what: string, quote: string, where: string) => {
    const slots = c.slots ?? [];
    // After the last paragraph under the heading the gap names, else at the end.
    let after = slots[slots.length - 1]?.id ?? '';
    let inSection = false;
    for (const s of slots) {
      if (s.kind === 'heading') inSection = !!where && s.text.toLowerCase().includes(where.toLowerCase().replace(/^\d+\.\s*/, ''));
      else if (inSection) after = s.id;
    }
    const s: Slot = { id: newId('s'), kind: 'para', text: `From your sources: ${what} (“${quote}”)` };
    capi.save(doc, { slots: insertSlot(slots, after, s), current: s.id });
    onDictate();
  };
  return (
    <div className="fude-tools">
      <section className="panel fude-tool" aria-label="Quick checks">
        <ul className="flow-checks">
          {checks.map((k) => (
            <li key={k.key} className={k.ok ? 'ok' : 'no'}>
              <span aria-hidden="true">{k.ok ? '✓' : '○'}</span>
              <span>{k.label}{k.detail.length ? <ul className="cmp-detail">{k.detail.map((d) => <li key={d}>{d}</li>)}</ul> : null}</span>
            </li>
          ))}
        </ul>
        {notDictated ? <div className="fude-tool-actions"><button type="button" className="tool-chip" onClick={onDictate}>Back to dictation</button></div> : null}
      </section>
      <section className="panel fude-tool" aria-label="Requirements">
        <header className="fude-tool-head"><h3>Requirements</h3><p>Does the text do every part the assignment asks?</p></header>
        <div className="fude-tool-actions">
          {acBusy ? <span className="mut" role="status">Checking against the assignment…</span>
            : <button type="button" className="flow-primary" disabled={!text.trim()} onClick={() => capi.askAssignmentCheck(doc, text)}>{ac ? 'Check again' : 'Check against the assignment'}</button>}
        </div>
        {ac?.status === 'error' ? <p className="fude-tool-warn" role="alert">{ac.message}</p> : null}
        {ac?.status === 'ready' && ac.text !== text ? <p className="fude-tool-warn">The text changed after this check.</p> : null}
        {acItems.length ? (
          <ul className="fude-notes">{acItems.map((i, n) => (
            <li key={n} className={`sev-${i.status === 'met' ? 'info' : i.status === 'partial' ? 'warn' : 'error'}`}>
              <p><b>{STATUS_LABEL[i.status]}</b> {i.req}</p>{i.gap && i.status !== 'met' ? <p>{i.gap}</p> : null}
            </li>))}
          </ul>
        ) : null}
      </section>
      <section className="panel fude-tool" aria-label="Gaps">
        <header className="fude-tool-head"><h3>What your sources have that the text does not</h3><p>Found only from your notes, the transcript, the request and ME.md. Nothing is added to the text.</p></header>
        <div className="fude-tool-actions">
          {gcBusy ? <span className="mut" role="status">Comparing the text with your sources…</span>
            : <button type="button" className="flow-primary" disabled={!text.trim()} onClick={() => capi.askGaps(doc, text)}>{gc ? 'Look again' : 'Look for gaps'}</button>}
          {gc && !gcBusy ? <button type="button" className="tool-chip" onClick={() => capi.clearGaps(doc)}>Close</button> : null}
        </div>
        {gc?.status === 'error' ? <p className="fude-tool-warn" role="alert">{gc.message}</p> : null}
        {gc?.status === 'ready' && !(gc.items ?? []).length ? <p className="mut">Nothing missing.</p> : null}
        {(gc?.status === 'ready' ? gc.items ?? [] : []).length ? (
          <ul className="cmp-list cmp-gaps">{(gc?.items ?? []).map((g, i) => (
            <li key={i}>
              <p><b>{g.where || 'Missing'}</b> {g.what}</p>
              {g.why ? <small>{g.why}</small> : null}
              <q>{g.quote}</q>
              <button type="button" className="tool-chip" onClick={() => addGap(g.what, g.quote, g.where)}>Dictate a paragraph for this</button>
            </li>))}
          </ul>
        ) : null}
      </section>
      <SourcesBox doc={doc} api={api} text={text} />
    </div>
  );
}

// ---- Submit ------------------------------------------------------------------------------------------------------
function Submit({ doc, api, capi, text }: { doc: FudeDoc; api: FlowApi; capi: ComposeApi; text: string }) {
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const flow = doc.flow ?? {};
  const ja = flow.lectureLanguage === 'ja' ? (doc.translationDraft ?? '').trim() : '';
  const done = !!flow.submittedAt;
  const archive = (doc as FudeDoc & { archiveRequest?: { status: string; path?: string } }).archiveRequest;
  useEffect(() => setCopied(false), [text]);
  const submit = async () => {
    setBusy(true); setErr('');
    try { await api.submit(doc, { english: text.trim(), ...(ja ? { japanese: ja } : {}) }); } catch { setErr('Could not save. Check the connection and try again.'); }
    setBusy(false);
  };
  return (
    <div className="fude-tools">
      <section className="panel fude-tool" aria-label="Final text">
        <header className="fude-tool-head"><h3>Final text</h3><p>{enWords(text)} words. Paste it into KULMS.</p></header>
        <pre className="flow-pre cmp-final">{text}</pre>
        <div className="fude-tool-actions">
          <button type="button" className="flow-primary" disabled={!text.trim()} onClick={() => { void navigator.clipboard.writeText(text).then(() => setCopied(true), () => setCopied(false)); }}>{copied ? 'Copied' : 'Copy text'}</button>
        </div>
      </section>
      {flow.lectureLanguage === 'ja' ? (
        <section className="panel fude-tool" aria-label="Japanese">
          <header className="fude-tool-head"><h3>Japanese submission</h3><p>{ja ? `Japanese pasted (${ja.length} characters).` : 'The lecture was in Japanese, so the report goes in Japanese. The translation prompt and check are on the old screen, steps 8 and 9.'}</p></header>
          <div className="fude-tool-actions"><button type="button" className="tool-chip" onClick={() => { capi.save(doc, { off: true }); api.save(doc, { step: 8, v: 2 }); }}>Translate on the old screen</button></div>
        </section>
      ) : null}
      <section className="panel fude-tool" aria-label="Submit">
        <ul className="flow-checks">
          <li className={flow.aiRulesChecked ? 'ok' : 'no'}><span aria-hidden="true">{flow.aiRulesChecked ? '✓' : '○'}</span>Checked the course's generative-AI rules (disclosure, limits)</li>
        </ul>
        {!flow.aiRulesChecked && !done ? <div className="fude-tool-actions"><button type="button" className="tool-chip" onClick={() => api.save(doc, { aiRulesChecked: true })}>I checked them</button></div> : null}
        {done ? (<>
          <p className="fude-tool-warn">Submitted {new Date(flow.submittedAt as string).toLocaleString('en-GB', { timeZone: 'Asia/Tokyo', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}.
            {archive?.status === 'ready' ? ' Archived on the computer.' : archive?.status === 'error' ? ' The archive could not be written.' : ' Archiving…'}</p>
          <div className="fude-tool-actions"><ConfirmButton className="tool-chip" label="Undo: not submitted" onConfirm={() => api.reopen(doc)} /></div>
        </>) : (
          <div className="fude-tool-actions">
            <button type="button" className="flow-primary" disabled={busy || !text.trim()} onClick={() => { void submit(); }}>{busy ? 'Saving…' : doc.cardId && api.canCloseCard ? 'Mark submitted and close the card' : 'Mark submitted'}</button>
          </div>
        )}
        {err ? <p className="fude-tool-warn" role="alert">{err}</p> : null}
      </section>
    </div>
  );
}

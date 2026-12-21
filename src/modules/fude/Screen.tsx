import { RewriteBox } from './Rewrite';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Autosaver, type SaveState } from './autosave';
import { Camera } from './Camera';
import { applyFix, docMode, sortDocs, type DocMode, type FudeDoc, type Note } from './documents';
import { lintText, PROFILES, profileById } from './profiles';
import { SuggestBar } from './SuggestBar';
import { ChangesPanel } from './ChangesPanel';
import { acceptAll, readPaused, writePaused } from './bulk';
import { markAt, markRanges, segments } from './marks';
import { AutoReview } from './autoreview';
import { translationPrompt } from './translation';
import { STATUS_LABEL, tally } from './assignment';
import { ComposeView } from './Compose';
import { isCompose } from './compose';
import { clampStep, compileContext, firstOpenStep, headerFor, isFlow, jaBudgetOf, LAST_STEP, meJaRule, storedStep, SUBMIT_STEP } from './flow';
import { AnswerStep, CompareBox, ContextStep, EditsBox, HeaderBox, JaRequirementBox, SourcesBox, NaturalizeStep, PromptStep, RequestStep, SkipTranslation, StepBar, StepHead, StepNav, SubmitStep, FeedbackStep, type FlowApi } from './Flow';
import { lengthVerdict } from './lengths';
import { connectDrive, driveReady } from '../../drive';
import { cleanProposal, orderedItems, progress, sortSets, type ChatMsg, type ExportRec, type HomeworkItem, type HomeworkSet, type ItemKind, type Question } from './model';

interface Props {
  sets: HomeworkSet[];
  /** The set that is open, from the URL, or none for the list. */
  openId?: string | undefined;
  onCreate: (title: string, due?: string) => void;
  onAddItem: (set: HomeworkSet, n: string, prompt: string) => void;
  /** Called with his text for one question, after a quiet time or on blur, never while a kana conversion is open. */
  onAnswer: (set: HomeworkSet, item: HomeworkItem, text: string) => void;
  /** Small pictures of the open set's photos, by file id. */
  thumbs?: Record<string, string>;
  /** Upload the chosen or taken photos to Drive and attach them to the set. Rejects with a readable message. */
  onPhotos?: (set: HomeworkSet, files: File[]) => Promise<void>;
  /** Ask the reader to propose the questions from the photos. */
  onRead?: (set: HomeworkSet) => void;
  /** He confirmed the proposal (possibly edited). */
  onConfirm?: (set: HomeworkSet, questions: Question[]) => void;
  onDiscard?: (set: HomeworkSet) => void;
  /** Ask for a hint or an explanation of one answer. */
  onCheck?: (set: HomeworkSet, item: HomeworkItem, mode: 'hint' | 'explain') => void;
  /** The set's exports (newest first) and how to ask for one or revise one. */
  exports?: ExportRec[];
  onExport?: (set: HomeworkSet, format: 'pdf' | 'docx' | 'md', instructions: string, exportId?: string) => void;
  /** The set's chat (every message, with `n` set when it is about one question) and how to send one. */
  chat?: ChatMsg[];
  onChat?: (set: HomeworkSet, text: string, n: string | undefined, deep: boolean) => void;
  onContext?: (set: HomeworkSet, text: string) => void;
  /** Whole-text documents (reports, emails). */
  docs?: FudeDoc[];
  onCreateDoc?: (title: string, profile: string, due?: string, mode?: DocMode) => void;
  onSaveDoc?: (doc: FudeDoc, text: string) => void;
  /** Switch a document between Plain and Suggestions. */
  onModeDoc?: (doc: FudeDoc, mode: DocMode) => void;
  onFactsDoc?: (doc: FudeDoc, facts: string) => void;
  /** The assignment's instructions, and the check of the text against them. */
  onRequirements?: (doc: FudeDoc, requirements: string) => void;
  onAssignmentCheck?: (doc: FudeDoc, text: string) => void;
  onClearAssignmentCheck?: (doc: FudeDoc) => void;
  /** Ask for the translation prompt's glossary of what is easy to mistranslate, and clear it. */
  onTranslate?: (doc: FudeDoc, text: string) => void;
  onClearTranslate?: (doc: FudeDoc) => void;
  /** The pasted Japanese: saved as typed, compared with the English on Submit, and the comparison cleared. */
  onSaveTranslation?: (doc: FudeDoc, japanese: string) => void;
  onCheckTranslation?: (doc: FudeDoc, english: string, japanese: string) => void;
  onClearTranslationCheck?: (doc: FudeDoc) => void;
  notes?: Note[];
  /** The host's way to put a document's text back into the draft it came from. */
  onSendBackDraft?: (draftId: string, text: string) => void;
  onReviewDoc?: (doc: FudeDoc, profile: unknown, auto?: boolean) => void;
  onNoteStatus?: (doc: FudeDoc, note: Note, status: Note['status']) => void;
  onBase?: (doc: FudeDoc, base: string | null) => void;
  /** Rewrite or ask about a selected passage (Suggestions mode), and clear the answer. */
  onSelection?: (doc: FudeDoc, mode: 'rewrite' | 'ask', text: string, question: string, profile: unknown) => void;
  onClearSelection?: (doc: FudeDoc) => void;
  /** What the assignment flow needs from the host (Flow.tsx). A document with `flow` and no api falls back to the plain editor. */
  flowApi?: FlowApi;
}

const dueLabel = (due?: string) => (due ? new Date(due).toLocaleString('en-GB', { timeZone: 'Asia/Tokyo', weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : 'No deadline');

function Back() {
  return (
    <a className="icon-btn" aria-label="Back" href="#/homework">
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m15 5-7 7 7 7" /></svg>
    </a>
  );
}

/** Turn the answers into a document: say how it should look, read the preview, revise it, then download. */
function downloadExport(x: ExportRec) {
  const bin = atob(x.data);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const url = URL.createObjectURL(new Blob([bytes], { type: x.mime }));
  const a = document.createElement('a');
  a.href = url; a.download = x.name;
  document.body.appendChild(a); a.click(); a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

function ExportPanel({ set, exports, onExport }: { set: HomeworkSet; exports: ExportRec[]; onExport: NonNullable<Props['onExport']> }) {
  const latest = exports.find((x) => x.id === set.exportRequest?.exportId) ?? exports[0];
  const [fmt, setFmt] = useState<'pdf' | 'docx' | 'md'>(latest?.format ?? 'pdf');
  const [text, setText] = useState('');
  const req = set.exportRequest;
  const working = req?.status === 'requested' || req?.status === 'working';
  return (
    <details className="panel hw-context hw-export" open={!!latest || undefined}>
      <summary>Export the answers as a document</summary>
      <div className="hw-export-body">
        <div className="seg" role="group" aria-label="Format">
          {([['pdf', 'PDF'], ['docx', 'Word'], ['md', 'Markdown']] as const).map(([k, l]) => <button key={k} type="button" aria-pressed={fmt === k} onClick={() => setFmt(k)}>{l}</button>)}
        </div>
        <label className="sr" htmlFor="exp-ins">Instructions for the layout</label>
        <textarea id="exp-ins" className="hw-answer" rows={3} lang="ja" placeholder={latest ? 'What to change, for example: put the question numbers in bold, add my name at the top, one page' : 'How it should look, for example: my name and the date at the top, each question with my answer, English headings, one page'}
          value={text} onChange={(e) => setText(e.target.value)} />
        <div className="hw-photo-actions">
          <button type="button" className="send-wide hw-confirm" disabled={working} onClick={() => { onExport(set, fmt, text, latest?.id); setText(''); }}>{working ? 'Preparing…' : latest ? 'Revise' : 'Prepare the document'}</button>
          {latest && !working ? <button type="button" className="tool-chip" onClick={() => { onExport(set, fmt, text, undefined); setText(''); }}>Start over</button> : null}
        </div>
        {working ? <p className="mut" role="status">Laying it out. This takes about 15 seconds.</p> : null}
        {req?.status === 'error' ? <p className="hw-note" role="alert">{req.message}</p> : null}
        {latest ? (
          <div className="hw-exp-latest">
            <div className="hw-exp-head"><b>{latest.name}</b><span className="mut">version {latest.version} · {latest.format.toUpperCase()} · {Math.max(1, Math.round(latest.size / 1024))} KB</span></div>
            <div className="hw-exp-preview" lang="ja" aria-label="Preview">
              <h3>{latest.spec.title}</h3>
              {latest.spec.subtitle ? <p className="mut">{latest.spec.subtitle}</p> : null}
              {latest.spec.blocks.map((b, i) => b.type === 'heading' ? <h4 key={i}>{b.text}</h4>
                : b.type === 'qa' ? <div key={i} className="hw-exp-qa"><b>{(b.label ?? b.n) ? `${b.label ?? b.n}. ` : ''}{b.question}</b>{(b.options ?? []).map((o) => <span key={o} className="mut">{o}</span>)}<span>{b.answer?.trim() ? b.answer : <i className="mut">(no answer)</i>}</span></div>
                  : <p key={i} className={b.type === 'note' ? 'mut' : ''}>{b.text}</p>)}
            </div>
            {latest.instructions.length ? <p className="mut hw-exp-ins">Instructions so far: {latest.instructions.map((t, i) => `${i + 1}. ${t}`).join('  ')}</p> : null}
            <button type="button" className="send-wide" onClick={() => downloadExport(latest)}>Download {latest.format === 'docx' ? 'Word file' : latest.format === 'md' ? 'Markdown' : 'PDF'}</button>
          </div>
        ) : null}
      </div>
    </details>
  );
}

/** A small conversation with the tutor: bubbles, a box, and a switch for the slower, stronger model. */
function ChatThread({ set, msgs, n, onChat, compact }: { set: HomeworkSet; msgs: ChatMsg[]; n?: string; onChat: NonNullable<Props['onChat']>; compact?: boolean }) {
  const [text, setText] = useState('');
  const [deep, setDeep] = useState(false);
  const mine = msgs.filter((m) => (n ? m.n === n : !m.n));
  const req = set.chatRequest;
  const waiting = req?.status === 'requested' || req?.status === 'working';
  const endRef = useRef<HTMLDivElement>(null);
  useEffect(() => { endRef.current?.scrollIntoView?.({ block: 'nearest' }); }, [mine.length, waiting]);
  const send = () => { const t = text.trim(); if (!t || waiting) return; onChat(set, t, n, deep); setText(''); };
  return (
    <div className={`hw-chat${compact ? ' compact' : ''}`}>
      {mine.length ? (
        <div className="hw-msgs" role="log" aria-live="polite">
          {(compact ? mine.slice(-6) : mine).map((m) => <p key={m.id} className={`hw-msg ${m.by}`}>{m.text}</p>)}
          {waiting ? <p className="hw-msg tutor mut" role="status">Thinking…</p> : null}
          <div ref={endRef} />
        </div>
      ) : waiting ? <p className="hw-msg tutor mut" role="status">Thinking…</p> : <p className="mut hw-chat-hint">{n ? `Ask anything about question ${n}.` : 'Ask anything about this set or the lesson.'} I explain and guide; you write the answers.</p>}
      {req?.status === 'error' ? <p className="hw-note" role="alert">{req.message ?? 'The tutor could not answer.'}</p> : null}
      <form className="reply-form" onSubmit={(e) => { e.preventDefault(); send(); }}>
        <label className="sr" htmlFor={`chat-${n ?? 'set'}`}>Message the tutor</label>
        <input id={`chat-${n ?? 'set'}`} className="reply-input" lang="ja" placeholder={n ? `About question ${n}` : 'Message'} value={text} onChange={(e) => setText(e.target.value)} />
        <button type="submit" className="send small" aria-label="Send" disabled={!text.trim() || waiting}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
        </button>
      </form>
      <label className="hw-deep"><input type="checkbox" checked={deep} onChange={(e) => setDeep(e.target.checked)} /> Think harder (slower)</label>
    </div>
  );
}

/** One question: the prompt, then his field. Saving waits for any open kana conversion to finish (see autosave.ts). */
function Answer({ set, item, onAnswer, onCheck, chat, onChat }: { set: HomeworkSet; item: HomeworkItem; onAnswer: Props['onAnswer']; onCheck?: Props['onCheck']; chat?: ChatMsg[]; onChat?: Props['onChat'] }) {
  const [asking, setAsking] = useState(false);
  const req = set.checkRequest;
  const waiting = !!req && (req.status === 'requested' || req.status === 'working');
  const mine = waiting && req?.n === item.n;
  const [text, setText] = useState(item.answer);
  const [state, setState] = useState<SaveState>('idle');
  const latest = useRef({ set, item, onAnswer });
  latest.current = { set, item, onAnswer };
  const saver = useRef<Autosaver | null>(null);
  if (saver.current === null) saver.current = new Autosaver(item.answer, (t) => latest.current.onAnswer(latest.current.set, latest.current.item, t), setState);
  useEffect(() => () => saver.current?.dispose(), []);
  // Another device changed this answer: follow it, unless he is typing here right now.
  useEffect(() => {
    if (document.activeElement?.id !== `hw-${item.n}`) { setText(item.answer); saver.current?.adopt(item.answer); }
  }, [item.answer, item.n]);
  return (
    <li className={`hw-item hw-${item.status}`}>
      <label htmlFor={`hw-${item.n}`}><span className="hw-n">{item.n}</span><span className="hw-prompt" lang="ja">{item.prompt || 'No text for this question'}</span></label>
      {item.type === 'choice' && item.options ? (
        <div className="hw-options" role="radiogroup" aria-label={`Question ${item.n}`}>
          {item.options.map((o) => (
            <button key={o} type="button" role="radio" aria-checked={text === o} className={`hw-option${text === o ? ' on' : ''}`}
              onClick={() => { setText(o); saver.current?.adopt(o); setState('saved'); onAnswer(set, item, o); }}>{o}</button>
          ))}
        </div>
      ) : (
        <>
          {item.type === 'reorder' && item.options ? <p className="hw-bank" lang="ja" aria-label="Pieces to put in order">{item.options.map((o) => <span key={o}>{o}</span>)}</p> : null}
          <textarea id={`hw-${item.n}`} className="hw-answer" lang="ja" rows={2} inputMode="text" autoCapitalize="off" autoCorrect="off" spellCheck={false}
        placeholder="Your answer" value={text}
        onChange={(e) => { setText(e.target.value); saver.current?.change(e.target.value, (e.nativeEvent as InputEvent).isComposing === true); }}
        onCompositionStart={() => saver.current?.compositionStart()}
        onCompositionEnd={(e) => saver.current?.compositionEnd(e.currentTarget.value)}
        onBlur={() => saver.current?.blur()} />
        </>
      )}
      <span className={`hw-save ${state}`} aria-live="polite">{state === 'dirty' ? 'Typing…' : state === 'saved' ? 'Saved' : ''}</span>
      {onCheck ? (
        <div className="hw-check">
          {mine ? <span className="mut" role="status">Checking…</span> : (
            <>
              {item.status === 'ok' ? <span className="hw-right">✓ Looks right</span> : null}
              {!item.hint ? <button type="button" className="tool-chip" disabled={waiting || state === 'dirty'} onClick={() => onCheck(set, item, 'hint')}>Hint</button> : null}
              {item.hint && !item.explain ? <button type="button" className="tool-chip" disabled={waiting || state === 'dirty'} onClick={() => onCheck(set, item, 'explain')}>Explain</button> : null}
            </>
          )}
          {req?.status === 'error' && req.n === item.n ? <span className="mut">{req.message}</span> : null}
          {req?.status === 'stale' && req.n === item.n ? <span className="mut">You changed the answer, ask again.</span> : null}
        </div>
      ) : null}
      {item.hint ? <p className="hw-note"><b>Hint</b> {item.hint}</p> : null}
      {item.explain ? <p className="hw-note"><b>Why</b> {item.explain}</p> : null}
      {onChat ? (
        <div className="hw-ask">
          <button type="button" className="tool-chip" aria-expanded={asking} onClick={() => setAsking((a) => !a)}>{asking ? 'Close chat' : (chat ?? []).some((m) => m.n === item.n) ? 'Chat (open)' : 'Ask'}</button>
          {asking ? <ChatThread set={set} msgs={chat ?? []} n={item.n} onChat={onChat} compact /> : null}
        </div>
      ) : null}
    </li>
  );
}

/** The book pages: thumbnails that open the full picture in Drive, and the two ways to add more. */
function Photos({ set, thumbs, onPhotos }: { set: HomeworkSet; thumbs: Record<string, string>; onPhotos: Props['onPhotos'] }) {
  const [drive, setDrive] = useState(driveReady());
  const [busy, setBusy] = useState('');
  const [cam, setCam] = useState(false);
  const pickFiles = (files: File[]) => {
    if (files.length === 0 || !onPhotos) return;
    setBusy(`Uploading ${files.length} photo${files.length > 1 ? 's' : ''}`);
    onPhotos(set, files).then(() => setBusy('Added'), (e: unknown) => { setBusy(e instanceof Error ? e.message : 'Upload failed'); setDrive(driveReady()); });
  };
  const pick = (list: FileList | null) => pickFiles(Array.from(list ?? []));
  return (
    <section className="panel hw-photos" aria-label="Book pages">
      <b>Book pages</b>
      {set.photos.length === 0 ? <span className="mut">No photos yet.</span> : (
        <ul className="hw-thumbs">
          {set.photos.map((f) => (
            <li key={f.id}>
              <a href={f.viewUrl ?? '#'} target="_blank" rel="noopener noreferrer" aria-label={`Open ${f.name ?? 'photo'}`}>
                {thumbs[f.id] ? <img src={thumbs[f.id]} alt={f.name ?? 'Book page'} /> : <span className="hw-nothumb">{f.name ?? f.id}</span>}
              </a>
            </li>
          ))}
        </ul>
      )}
      {onPhotos ? (
        drive ? (
          <div className="hw-photo-actions">
            <button type="button" className="tool-chip" onClick={() => setCam(true)}>Take photos</button>
            <label className="tool-chip">Choose photos<input type="file" accept="image/*" multiple hidden onChange={(e) => { pick(e.target.files); e.target.value = ''; }} /></label>
          </div>
        ) : (
          <button type="button" className="tool-chip" onClick={() => { setBusy('Opening Google'); connectDrive().then(() => { setDrive(true); setBusy(''); }, (e: unknown) => setBusy(e instanceof Error ? e.message : 'Could not connect')); }}>Connect Google Drive</button>
        )
      ) : null}
      {cam ? <Camera onCancel={() => setCam(false)} onDone={(files) => { setCam(false); pickFiles(files); }} /> : null}
      {busy ? <p className="mut" role="status">{busy}</p> : onPhotos && drive ? <p className="mut">Photos go to your Nexo folder in Drive, only you can open them.</p> : null}
    </section>
  );
}

/** The reader's proposal: editable rows, and nothing becomes a question until he says so. */
function Proposal({ set, onConfirm, onDiscard }: { set: HomeworkSet; onConfirm: NonNullable<Props['onConfirm']>; onDiscard: NonNullable<Props['onDiscard']> }) {
  const [rows, setRows] = useState<Question[]>(() => (set.proposed ?? []).filter((q) => !set.items[q.n]).map((q) => ({ ...q })));
  const edit = (i: number, k: 'n' | 'prompt', v: string) => setRows((r) => r.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
  const ok = cleanProposal(rows);
  return (
    <section className="panel hw-proposal" aria-label="Questions read from the photos">
      <b>Check the questions</b>
      <p className="mut">Read from your photos. Fix any mistake, then confirm. Nothing is answered for you.</p>
      {set.transcribe?.notes ? <p className="mut">{set.transcribe.notes}</p> : null}
      <ul>
        {rows.map((q, i) => (
          <li key={i}>
            <input className="reply-input hw-add-n" aria-label={`Number ${i + 1}`} value={q.n} onChange={(e) => edit(i, 'n', e.target.value)} />
            <div className="hw-prop-main">
              <input className="reply-input" lang="ja" aria-label={`Question ${q.n}`} value={q.prompt} onChange={(e) => edit(i, 'prompt', e.target.value)} />
              <select className="reply-input hw-type" aria-label={`Kind of question ${q.n}`} value={q.type ?? 'text'} onChange={(e) => setRows((r) => r.map((x, j) => (j === i ? { ...x, type: e.target.value as ItemKind } : x)))}>
                <option value="text">Write</option><option value="choice">Choose</option><option value="reorder">Reorder</option>
              </select>
              {(q.type ?? 'text') !== 'text' ? <input className="reply-input" lang="ja" aria-label={`Options of ${q.n}`} placeholder="Options, separated by |" value={(q.options ?? []).join(' | ')} onChange={(e) => setRows((r) => r.map((x, j) => (j === i ? { ...x, options: e.target.value.split('|') } : x)))} /> : null}
            </div>
            <button type="button" className="tool-chip hw-x" aria-label={`Remove ${q.n}`} onClick={() => setRows((r) => r.filter((_, j) => j !== i))}>×</button>
          </li>
        ))}
      </ul>
      <div className="hw-photo-actions">
        <button type="button" className="send-wide hw-confirm" disabled={ok.length === 0} onClick={() => onConfirm(set, ok)}>Use these {ok.length} questions</button>
        <button type="button" className="tool-chip" onClick={() => onDiscard(set)}>Discard</button>
      </div>
    </section>
  );
}

function NewSet({ onCreate }: { onCreate: Props['onCreate'] }) {
  const [title, setTitle] = useState('');
  const [due, setDue] = useState('');
  return (
    <form className="panel hw-new" onSubmit={(e) => { e.preventDefault(); onCreate(title, due ? new Date(due).toISOString() : undefined); setTitle(''); setDue(''); }}>
      <label className="sr" htmlFor="hw-title">Title</label>
      <input id="hw-title" className="reply-input" placeholder="New set, for example L21 文型・練習" value={title} onChange={(e) => setTitle(e.target.value)} />
      <label className="mut" htmlFor="hw-due">Deadline (optional)</label>
      <input id="hw-due" className="reply-input" type="datetime-local" value={due} onChange={(e) => setDue(e.target.value)} />
      <button type="submit" className="send-wide" disabled={!title.trim()}>Create set</button>
    </form>
  );
}

function AddQuestion({ onAdd }: { onAdd: (n: string, prompt: string) => void }) {
  const [n, setN] = useState('');
  const [prompt, setPrompt] = useState('');
  return (
    <form className="hw-add" onSubmit={(e) => { e.preventDefault(); onAdd(n, prompt); setN(''); setPrompt(''); }}>
      <input className="reply-input hw-add-n" aria-label="Question number" placeholder="No." value={n} onChange={(e) => setN(e.target.value)} />
      <input className="reply-input" lang="ja" aria-label="Question text" placeholder="Question text" value={prompt} onChange={(e) => setPrompt(e.target.value)} />
      <button type="submit" className="tool-chip" disabled={!n.trim()}>Add</button>
    </form>
  );
}

/** One whole text: a big IME-safe field with live counters and the profile's rules underneath. */
function AssignmentPanel({ doc, text, onSaveReq, onCheck, onClear, hideRequest }: { hideRequest?: boolean | undefined; doc: FudeDoc; text: string; onSaveReq?: Props['onRequirements']; onCheck: () => void; onClear: () => void }) {
  const [req, setReq] = useState(doc.requirements ?? '');
  const chk = doc.assignmentCheck;
  const busy = chk?.status === 'requested' || chk?.status === 'working';
  const items = chk?.status === 'ready' ? (chk.items ?? []) : [];
  const t = tally(items);
  const outdated = chk?.status === 'ready' && chk.text !== text;
  return (
    <details className="panel hw-context" open={!!chk || hideRequest ? true : undefined}>
      <summary>{chk?.status === 'ready' ? `Assignment check: ${t.met} of ${t.total} done` : 'Assignment: check the text does what it asks'}</summary>
      {hideRequest ? null : <textarea className="hw-answer" rows={5} value={req} autoCorrect="off"
        placeholder="Paste the assignment instructions exactly as given (every part, length, language, what to relate it to)."
        onChange={(e) => setReq(e.target.value)} onBlur={() => { if (req !== (doc.requirements ?? '')) onSaveReq?.(doc, req); }} />}
      <div className="fude-tool-actions">
        {busy ? <span className="mut" role="status">Checking against the assignment…</span>
          : <button type="button" className="tool-chip" disabled={!text.trim() || !(req.trim() || doc.context || doc.requirements)} onClick={() => { if (req !== (doc.requirements ?? '')) onSaveReq?.(doc, req); onCheck(); }}>Check against the assignment</button>}
        {chk ? <button type="button" className="tool-chip" onClick={onClear}>Close results</button> : null}
      </div>
      {chk?.status === 'error' ? <p className="fude-tool-warn" role="alert">{chk.message}</p> : null}
      {outdated ? <p className="fude-tool-warn">You changed the text after this check. Check again before you submit.</p> : null}
      {items.length ? (
        <ul className="fude-notes" aria-label="Assignment requirements">
          {items.map((i, n) => (
            <li key={n} className={`sev-${i.status === 'met' || i.deferred ? 'info' : i.status === 'partial' ? 'warn' : 'error'}`}>
              <p><b>{i.deferred ? 'After translation' : STATUS_LABEL[i.status]}</b> {i.req}</p>
              {i.evidence ? <p className="mut">“{i.evidence}”</p> : null}
              {i.deferred ? <p className="mut">Judged on the Japanese at step 9.</p> : i.gap ? <p>{i.gap}</p> : null}
            </li>
          ))}
        </ul>
      ) : null}
    </details>
  );
}

/** The Japanese tools are a fold of their own outside the assignment flow, so an English-only document is not pushed down by them. */
function FoldOutsideFlow({ fold, label, children }: { fold: boolean; label: string; children: React.ReactNode }) {
  return fold ? <details className="panel hw-context"><summary>{label}</summary>{children}</details> : <>{children}</>;
}

function TranslateWrap({ on, doc, api, children }: { on: boolean; doc: FudeDoc; api: FlowApi | undefined; children: React.ReactNode }) {
  return on && api ? <SkipTranslation doc={doc} api={api}>{children}</SkipTranslation> : <>{children}</>;
}

function TranslatePanel({ doc, text, onAsk, onClear, onSaveJa, onCheck, onClearCheck, part = 'both', extra }: { extra?: { request?: string; jaRule?: string; context?: string; header?: string; jaBudget?: { min?: number; max?: number } | undefined } | undefined; part?: 'prompt' | 'check' | 'both'; doc: FudeDoc; text: string; onAsk: () => void; onClear: () => void; onSaveJa?: Props['onSaveTranslation']; onCheck?: Props['onCheckTranslation']; onClearCheck?: Props['onClearTranslationCheck'] }) {
  const req = doc.translationRequest;
  const [copied, setCopied] = useState(false);
  const busy = req?.status === 'requested' || req?.status === 'working';
  const prompt = req?.status === 'ready' && req.items ? translationPrompt(req.text, req.items, { budget: doc.budget, ...(extra ?? {}) }) : '';
  const outdated = !!req && req.status === 'ready' && req.text !== text;
  const [ja, setJa] = useState(doc.translationDraft ?? '');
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
            onChange={(e) => { setJa(e.target.value); setSkip([]); }} onBlur={() => { if (ja !== (doc.translationDraft ?? '')) onSaveJa?.(doc, ja); }} />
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
                        {n.fix && n.find && !jaChanged ? <button type="button" className="tool-chip" onClick={() => {
                          const next = applyFix(ja, n.find, n.fix);
                          if (next !== null) { setJa(next); onSaveJa?.(doc, next); setSkip((s) => [...s, i]); }
                        }}>Use this fix</button> : null}
                        <button type="button" className="tool-chip" onClick={() => setSkip((s) => [...s, i])}>{n.fix ? 'Keep mine' : 'Got it'}</button>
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

function DocView({ doc, notes, onSave, onMode, onFacts, onRequirements, onAssignmentCheck, onClearAssignmentCheck, onTranslate, onClearTranslate, onSaveTranslation, onCheckTranslation, onClearTranslationCheck, onSelection, onClearSelection, onReview, onNote, onBase, onSendBack, flowApi }: { flowApi?: FlowApi | undefined; doc: FudeDoc; notes: Note[]; onSave: (doc: FudeDoc, text: string) => void; onMode?: ((doc: FudeDoc, mode: DocMode) => void) | undefined; onFacts?: ((doc: FudeDoc, facts: string) => void) | undefined; onRequirements?: Props['onRequirements']; onAssignmentCheck?: Props['onAssignmentCheck']; onClearAssignmentCheck?: Props['onClearAssignmentCheck']; onTranslate?: ((doc: FudeDoc, text: string) => void) | undefined; onClearTranslate?: ((doc: FudeDoc) => void) | undefined; onSaveTranslation?: Props['onSaveTranslation']; onCheckTranslation?: Props['onCheckTranslation']; onClearTranslationCheck?: Props['onClearTranslationCheck']; onSelection?: Props['onSelection'] | undefined; onClearSelection?: Props['onClearSelection'] | undefined; onReview?: ((doc: FudeDoc, profile: unknown, auto?: boolean) => void) | undefined; onBase?: ((doc: FudeDoc, base: string | null) => void) | undefined; onNote?: ((doc: FudeDoc, note: Note, status: Note['status']) => void) | undefined; onSendBack?: ((draftId: string, text: string) => void) | undefined }) {
  const profile = profileById(doc.profile);
  const [text, setText] = useState(doc.text);
  const [state, setState] = useState<SaveState>('idle');
  const latest = useRef({ doc, onSave });
  latest.current = { doc, onSave };
  const saver = useRef<Autosaver | null>(null);
  if (saver.current === null) saver.current = new Autosaver(doc.text, (t) => latest.current.onSave(latest.current.doc, t), setState, 900);
  useEffect(() => () => saver.current?.dispose(), []);
  useEffect(() => { if (document.activeElement?.id !== 'fude-text') { setText(doc.text); saver.current?.adopt(doc.text); } }, [doc.text]);
  const lint = lintText(text, profile, doc.budget ?? profile.budget);
  const suggest = docMode(doc) === 'suggest';
  const area = useRef<HTMLTextAreaElement | null>(null);
  const reviewProfile = () => ({ name: profile.name, lang: profile.lang, ...(lint.budget ? { budget: lint.budget } : {}), rules: profile.rules.map((r) => ({ msg: r.msg })), ...(profile.strict ? { strict: true } : {}), ...(profile.reviewNotes ? { notes: profile.reviewNotes } : {}) });
  const reviewing = doc.review?.status === 'requested' || doc.review?.status === 'working';
  // Suggestions mode reviews by itself after he pauses, through the same request the Check button makes.
  const auto = useRef<AutoReview | null>(null);
  const fireRef = useRef<(t: string) => void>(() => {});
  const [paused, setPausedState] = useState(() => readPaused(doc.id));
  const pausedRef = useRef(paused);
  pausedRef.current = paused;
  const setPaused = (p: boolean) => { setPausedState(p); writePaused(doc.id, p); };
  fireRef.current = () => { if (suggest && onReview && !pausedRef.current) onReview(doc, reviewProfile(), true); };
  if (auto.current === null) auto.current = new AutoReview(doc.text, (t) => fireRef.current(t));
  useEffect(() => () => auto.current?.dispose(), []);
  useEffect(() => { auto.current?.setBusy(reviewing); }, [reviewing]);
  useEffect(() => { if (document.activeElement?.id !== 'fude-text') auto.current?.adopt(doc.text); }, [doc.text]);
  const live = suggest && !!onReview;
  const [sel, setSel] = useState<{ start: number; end: number } | null>(null);
  const [asking, setAsking] = useState(false);
  const [question, setQuestion] = useState('');
  const [gone, setGone] = useState<string[]>([]);
  const [focusId, setFocusId] = useState<string | null>(null);
  const marks = suggest ? markRanges(text, notes, lint.hits.filter((h) => !gone.includes(`${h.rule}-${h.index}`))) : [];
  const active = marks.find((m) => m.id === focusId);
  const activeNote = active?.kind === 'note' ? notes.find((n) => n.id === active.id) : undefined;
  const activeHit = active?.kind === 'rule' ? lint.hits.find((h) => `${h.rule}-${h.index}` === active.id) : undefined;
  const useFix = (n: Note) => { const next = applyFix(text, n.find, n.fix); if (next !== null) { setText(next); saver.current?.change(next); saver.current?.blur(); onNote?.(doc, n, 'accepted'); } setFocusId(null); };
  // The field grows with its text so the underlines behind it never scroll out of step with it.
  useLayoutEffect(() => { const a = area.current; if (suggest && a) { a.style.height = 'auto'; a.style.height = `${Math.max(a.scrollHeight, 240)}px`; } }, [text, suggest]);
  const unit = (doc.budget ?? profile.budget)?.unit === 'chars' ? lint.chars : lint.words;
  const b = lint.budget;
  const flowOn = isFlow(doc) && !!flowApi;
  const [step, setStep] = useState(() => (flowOn ? (doc.flow?.submittedAt ? LAST_STEP : doc.flow?.step ? clampStep(storedStep(doc.flow)) : firstOpenStep(doc)) : 6));
  const goStep = (n: number, pass?: boolean) => { setStep(n); window.scrollTo(0, 0); const passed = pass && step < n ? [...new Set([...(doc.flow?.passed ?? []), step])] : undefined; flowApi?.save(doc, { step: n, v: 2, ...(passed ? { passed } : {}) }); };
  const show6 = !flowOn || step === 6;
  // The rewrite box works on every document: inside the assignment flow it saves under `flow`, outside it on the document itself.
  const rwSaved = (flowOn ? doc.flow?.rewrite : doc.rewrite) ?? '';
  const rwBefore = flowOn ? doc.flow?.beforeRewrite : doc.beforeRewrite;
  const saveRw = (patch: { rewrite?: string; beforeRewrite?: string }) => { if (flowOn) flowApi?.save(doc, patch); else flowApi?.rewrite?.(doc, patch); };
  const rwOn = !!flowApi && (flowOn || !!flowApi.rewrite);
  const [twinOpen, setTwinOpen] = useState(() => !!rwSaved.trim());
  const twin = rwOn && show6 && twinOpen;
  const replaceAll = (t: string) => { setText(t); saver.current?.change(t); saver.current?.blur(); };
  return (
    <main className={`screen hw${flowOn ? ' flow' : ''}${twin ? ' twin-open' : ''}`}>
      <header className="thread-top"><Back /><span className="kicker">{profile.name} · {dueLabel(doc.due)}</span></header>
      <h1 className="thread-title">{doc.title}</h1>
      {flowOn && flowApi ? (<>
        {flowApi.compose ? <div className="fude-review"><button type="button" className="tool-chip" onClick={() => flowApi.compose?.save(doc, doc.compose ? { off: false } : { v: 3, stage: 'prepare', draft: doc.text })}>Use the new composer (dictate and clean)</button></div> : null}
        <StepBar doc={doc} step={step} onGo={goStep} />
        <StepHead step={step} />
        {step === 1 ? <RequestStep doc={doc} api={flowApi} /> : null}
        {step === 2 ? <ContextStep doc={doc} api={flowApi} /> : null}
        {step === 3 ? <PromptStep doc={doc} api={flowApi} kind="research" /> : null}
        {step === 4 ? <AnswerStep doc={doc} api={flowApi} /> : null}
        {step === 5 ? <PromptStep doc={doc} api={flowApi} kind="draft" /> : null}
        {step === 7 ? <NaturalizeStep doc={doc} api={flowApi} text={text} /> : null}
        {step === SUBMIT_STEP ? <SubmitStep doc={doc} api={flowApi} text={text} /> : null}
        {step === LAST_STEP ? <FeedbackStep doc={doc} api={flowApi} /> : null}
      </>) : null}
      {show6 && onMode ? <ModeSwitch mode={docMode(doc)} onChange={(m) => onMode(doc, m)} /> : null}
      {show6 ? <SuggestBar text={text} notes={notes} reviewing={reviewing} paused={paused} suggest={suggest} onPause={setPaused}
        onAcceptAll={() => { const r = acceptAll(text, notes); if (r.applied.length) { setText(r.text); saver.current?.change(r.text); saver.current?.blur(); r.applied.forEach((n) => onNote?.(doc, n, 'accepted')); } }}
        onRejectAll={() => notes.filter((n) => n.status === 'open').forEach((n) => onNote?.(doc, n, 'dismissed'))} /> : null}
      {show6 && onBase ? <ChangesPanel base={doc.base} text={text} onBase={(b) => onBase(doc, b)} onText={(t) => { setText(t); saver.current?.change(t); saver.current?.blur(); }} /> : null}
      {rwOn && show6 && !twinOpen ? <div className="fude-review"><button type="button" className="tool-chip" aria-expanded={false} onClick={() => setTwinOpen(true)}>Rewrite in my own words</button></div> : null}
      <div className={twin ? 'fude-twin open' : 'fude-twin'}>
      {show6 && suggest ? (
        <div className="fude-edit">
          <div className="fude-back" aria-hidden="true">
            {segments(text, marks).map((p, i) => p.mark
              ? <mark key={i} className={`fude-mark ${p.mark.kind} sev-${p.mark.sev}`}>{p.text}</mark>
              : <span key={i}>{p.text}</span>)}
            {'\n'}
          </div>
          <textarea id="fude-text" ref={area} className={`hw-answer fude-text${suggest ? ' on-back' : ''}`} lang={profile.lang === 'ja' ? 'ja' : undefined} rows={suggest ? 3 : 12} autoCorrect="off" spellCheck={profile.lang === 'en'}
        placeholder="Write here" value={text}
        onChange={(e) => { setText(e.target.value); saver.current?.change(e.target.value, (e.nativeEvent as InputEvent).isComposing === true); if (live) auto.current?.change(e.target.value, (e.nativeEvent as InputEvent).isComposing === true); }}
        onCompositionStart={() => { saver.current?.compositionStart(); if (live) auto.current?.compositionStart(); }}
        onCompositionEnd={(e) => { saver.current?.compositionEnd(e.currentTarget.value); if (live) auto.current?.compositionEnd(e.currentTarget.value); }}
        onBlur={() => saver.current?.blur()}
            onSelect={(e) => { const t = e.currentTarget; setSel(t.selectionStart === t.selectionEnd ? null : { start: t.selectionStart, end: t.selectionEnd }); setFocusId(t.selectionStart === t.selectionEnd ? markAt(marks, t.selectionStart)?.id ?? null : null); }} />
          {activeNote || activeHit ? (
            <div className="fude-pop panel" role="dialog" aria-label="Suggestion">
              {activeNote ? (<>
                <p><b>{activeNote.kind === 'fact' ? 'fact check' : activeNote.kind}</b>{activeNote.author === 'claude' ? ' · from Claude' : ''} {activeNote.msg}</p>
                {activeNote.fix ? <p className="fude-fix">→ {activeNote.fix}</p> : null}
                <div className="hw-photo-actions">
                  {activeNote.fix && onNote ? <button type="button" className="tool-chip" onClick={() => useFix(activeNote)}>Use this fix</button> : null}
                  {onNote ? <button type="button" className="tool-chip" onClick={() => { onNote(doc, activeNote, 'dismissed'); setFocusId(null); }}>{activeNote.fix ? 'Keep mine' : 'Got it'}</button> : null}
                </div>
              </>) : activeHit ? (<>
                <p><b>{activeHit.match}</b> {activeHit.msg}</p>
                <div className="hw-photo-actions"><button type="button" className="tool-chip" onClick={() => { setGone([...gone, `${activeHit.rule}-${activeHit.index}`]); setFocusId(null); }}>Keep mine</button></div>
              </>) : null}
            </div>
          ) : null}
        </div>
      ) : show6 ? (
      <textarea id="fude-text" ref={area} className={`hw-answer fude-text${suggest ? ' on-back' : ''}`} lang={profile.lang === 'ja' ? 'ja' : undefined} rows={suggest ? 3 : 12} autoCorrect="off" spellCheck={profile.lang === 'en'}
        placeholder="Write here" value={text}
        onChange={(e) => { setText(e.target.value); saver.current?.change(e.target.value, (e.nativeEvent as InputEvent).isComposing === true); if (live) auto.current?.change(e.target.value, (e.nativeEvent as InputEvent).isComposing === true); }}
        onCompositionStart={() => { saver.current?.compositionStart(); if (live) auto.current?.compositionStart(); }}
        onCompositionEnd={(e) => { saver.current?.compositionEnd(e.currentTarget.value); if (live) auto.current?.compositionEnd(e.currentTarget.value); }}
        onBlur={() => saver.current?.blur()} />
      ) : null}
      {twin ? <RewriteBox saved={rwSaved} before={rwBefore} text={text}
        count={(t) => { const c = lintText(t, profile, doc.budget ?? profile.budget); return `${(doc.budget ?? profile.budget)?.unit === 'chars' ? c.chars : c.words} ${c.budget?.unit ?? 'words'}`; }}
        onSave={(t) => saveRw({ rewrite: t })}
        onUse={(r) => { saveRw({ beforeRewrite: text, rewrite: r }); replaceAll(r); }}
        onRestore={(earlier) => replaceAll(earlier)} onClose={() => setTwinOpen(false)} /> : null}
      </div>
      {show6 && (doc.cardId || (doc.draftId && onSendBack) ? (
        <div className="fude-review">
          {doc.cardId ? <a className="tool-chip" href={`#/card/${encodeURIComponent(doc.cardId)}`}>Back to the card</a> : null}
          {doc.draftId && onSendBack ? <button type="button" className="tool-chip" disabled={!text.trim()} onClick={() => { saver.current?.change(text); saver.current?.blur(); onSendBack(doc.draftId as string, text.trim()); }}>Send text back to the draft</button> : null}
        </div>
      ) : null)}
      {show6 && suggest && onSelection ? <SelectionTools doc={doc} text={text} sel={sel} asking={asking} setAsking={setAsking} question={question} setQuestion={setQuestion} onAsk={(mode, passage, q) => { onSelection(doc, mode, passage, q, reviewProfile()); setAsking(false); setQuestion(''); }} onUse={(req) => { const next = applyFix(text, req.text, req.fix ?? ''); if (next !== null) { setText(next); saver.current?.change(next); saver.current?.blur(); } onClearSelection?.(doc); }} onClose={() => onClearSelection?.(doc)} /> : null}
      {show6 ? <div className="fude-counts">
        <span className={lint.over ? 'bad' : lint.under ? 'warn' : ''}>{unit} {b?.unit ?? 'words'}{b ? ` of ${b.min ?? 0}–${b.max ?? '∞'}` : ''}</span>
        <span className={`hw-save ${state}`} aria-live="polite">{state === 'dirty' ? 'Typing…' : state === 'saved' ? 'Saved' : ''}</span>
      </div> : null}
      {show6 && onReview ? (
        <div className="fude-review">
          {doc.review?.status === 'requested' || doc.review?.status === 'working'
            ? <span className="mut" role="status">Checking your writing…</span>
            : <button type="button" className="tool-chip" disabled={!text.trim()} onClick={() => onReview(doc, reviewProfile())}>Check my writing</button>}
          {doc.review?.status === 'error' ? <span className="hw-note" role="alert">{doc.review.message}</span> : null}
          {doc.review?.status === 'ready' && notes.filter((n) => n.status === 'open').length === 0 ? <span className="mut">{doc.review.message ?? 'No problems found.'}</span> : null}
        </div>
      ) : null}
      {onFacts && !flowOn ? (
        <details className="panel hw-context">
          <summary>{doc.facts?.trim() ? 'Facts: claims are checked against this' : 'Facts: add a fact sheet to check claims'}</summary>
          <textarea className="hw-answer" rows={6} autoCorrect="off" defaultValue={doc.facts ?? ''}
            placeholder="Paste what you may rely on: lecture notes, a paper's key points, the fact sheet from a search. The reviewer then flags any sentence that says more than this, or something different."
            onBlur={(e) => { if (e.target.value !== (doc.facts ?? '')) onFacts(doc, e.target.value); }} />
          <p className="mut">Saved when you leave the box. Changing it re-checks every sentence against the new facts.</p>
        </details>
      ) : null}
      {flowOn && flowApi && show6 ? <EditsBox doc={doc} api={flowApi} text={text} /> : null}
      {onAssignmentCheck && show6 ? <AssignmentPanel hideRequest={flowOn} doc={doc} text={text} onSaveReq={onRequirements} onCheck={() => onAssignmentCheck(doc, text)} onClear={() => onClearAssignmentCheck?.(doc)} /> : null}
      {flowOn && flowApi && show6 ? <SourcesBox doc={doc} api={flowApi} text={text} /> : null}
      {flowOn && flowApi && step === 8 && !doc.flow?.skipTranslation ? <HeaderBox doc={doc} api={flowApi} /> : null}
      {onTranslate && (!flowOn || step === 8 || step === 9) ? <FoldOutsideFlow fold={!flowOn} label="Translation into Japanese"><TranslateWrap on={flowOn && !!flowApi} doc={doc} api={flowApi}><TranslatePanel extra={flowOn && flowApi ? { request: doc.requirements ?? '', jaRule: meJaRule(flowApi.me), context: compileContext(doc.flow), header: headerFor(doc.flow), jaBudget: jaBudgetOf(doc) } : undefined} part={flowOn ? (step === 8 ? 'prompt' : 'check') : 'both'} doc={doc} text={text} onAsk={() => onTranslate(doc, text)} onClear={() => onClearTranslate?.(doc)} onSaveJa={onSaveTranslation} onCheck={onCheckTranslation} onClearCheck={onClearTranslationCheck} /></TranslateWrap></FoldOutsideFlow> : null}
      {flowOn && flowApi && step === 9 && !doc.flow?.skipTranslation ? <JaRequirementBox doc={doc} api={flowApi} ja={doc.translationDraft ?? ''} /> : null}
      {flowOn && flowApi && step === 9 && !doc.flow?.skipTranslation ? <CompareBox doc={doc} api={flowApi} text={text} ja={doc.translationDraft ?? ''} onUseMerged={(m) => onSaveTranslation?.(doc, m)} /> : null}
      {show6 && notes.filter((n) => n.status === 'open').length ? (
        <details className="panel hw-context fude-changes"><summary>Fixes ({notes.filter((n) => n.status === 'open').length})</summary>
        <ul className="fude-notes" aria-label="Reviewer notes">
          {notes.filter((n) => n.status === 'open').map((n) => (
            <li key={n.id}>
              <p><b>{n.kind === 'fact' ? 'fact check' : n.kind}</b> “{n.find}”</p>
              <p>{n.msg}</p>
              {n.fix ? <p className="fude-fix">→ {n.fix}</p> : null}
              <div className="hw-photo-actions">
                {n.fix && onNote ? <button type="button" className="tool-chip" onClick={() => {
                  const next = applyFix(text, n.find, n.fix);
                  if (next !== null) { setText(next); saver.current?.change(next); saver.current?.blur(); onNote(doc, n, 'accepted'); }
                }}>Use this fix</button> : null}
                {onNote ? <button type="button" className="tool-chip" onClick={() => onNote(doc, n, 'dismissed')}>{n.fix ? 'Keep mine' : 'Got it'}</button> : null}
              </div>
            </li>
          ))}
        </ul>
        </details>
      ) : null}
      {show6 && lint.hits.length ? (
        <ul className="panel fude-hits" aria-label="Rule notes">
          {lint.hits.map((h) => <li key={`${h.rule}-${h.index}`} className={`sev-${h.sev}`}><b>{h.match}</b> {h.msg}</li>)}
        </ul>
      ) : null}
      {flowOn ? <StepNav doc={doc} step={step} onGo={goStep} /> : null}
    </main>
  );
}

const MODE_LABEL: Record<DocMode, { name: string; hint: string }> = {
  plain: { name: 'Plain', hint: 'A text field with counters. Press Check my writing when you want a review.' },
  suggest: { name: 'Suggestions', hint: 'Suggestions appear in your text while you write, after you pause.' },
};

/** Two buttons, one per mode, so the choice is visible and one tap away. */
function ModeSwitch({ mode, onChange }: { mode: DocMode; onChange: (m: DocMode) => void }) {
  return (
    <div className="fude-review" role="group" aria-label="Editor mode">
      {(['plain', 'suggest'] as DocMode[]).map((m) => (
        <button key={m} type="button" className={`tool-chip${m === mode ? ' on' : ''}`} aria-pressed={m === mode} onClick={() => { if (m !== mode) onChange(m); }}>{MODE_LABEL[m].name}</button>
      ))}
      <span className="mut">{MODE_LABEL[mode].hint}</span>
    </div>
  );
}

/** What to do with the words he has selected: rewrite them (proposed, he decides) or ask about them. */
function SelectionTools({ doc, text, sel, asking, setAsking, question, setQuestion, onAsk, onUse, onClose }: { doc: FudeDoc; text: string; sel: { start: number; end: number } | null; asking: boolean; setAsking: (b: boolean) => void; question: string; setQuestion: (q: string) => void; onAsk: (mode: 'rewrite' | 'ask', passage: string, q: string) => void; onUse: (req: NonNullable<FudeDoc['selectionRequest']>) => void; onClose: () => void }) {
  const req = doc.selectionRequest;
  const passage = sel ? text.slice(sel.start, sel.end) : '';
  const busy = req?.status === 'requested' || req?.status === 'working';
  return (
    <div className="fude-sel" aria-label="Selected text">
      {passage.trim() && !busy ? (
        <div className="fude-review">
          <button type="button" className="tool-chip" onClick={() => onAsk('rewrite', passage, '')}>Rewrite</button>
          <button type="button" className="tool-chip" aria-expanded={asking} onClick={() => setAsking(!asking)}>Ask about this</button>
          <span className="mut">{Array.from(passage).length === 1 ? "1 character" : `${Array.from(passage).length} characters`} selected</span>
        </div>
      ) : null}
      {asking && passage.trim() && !busy ? (
        <form className="fude-review" onSubmit={(e) => { e.preventDefault(); onAsk('ask', passage, question.trim()); }}>
          <input className="reply-input" lang="ja" placeholder="For example: is this too casual?" value={question} onChange={(e) => setQuestion(e.target.value)} />
          <button type="submit" className="tool-chip">Ask</button>
        </form>
      ) : null}
      {busy ? <span className="mut" role="status">{req?.mode === 'rewrite' ? 'Rewriting' : 'Thinking'}…</span> : null}
      {req?.status === 'error' || req?.status === 'stale' ? (
        <p className="hw-note" role="alert">{req.status === 'stale' ? 'The text changed while that was running. Select it again.' : req.message} <button type="button" className="tool-chip" onClick={onClose}>OK</button></p>
      ) : null}
      {req?.status === 'ready' && text.includes(req.text) ? (
        <div className="panel fude-pop">
          {req.mode === 'rewrite' ? (<>
            <p className="mut">Your words</p><p>{req.text}</p>
            <p className="mut">Suggested</p><p className="fude-fix">{req.fix}</p>
            {req.msg ? <p className="mut">{req.msg}</p> : null}
            <div className="hw-photo-actions"><button type="button" className="tool-chip" onClick={() => onUse(req)}>Use this</button><button type="button" className="tool-chip" onClick={onClose}>Keep mine</button></div>
          </>) : (<>
            <p className="mut">About “{req.text.length > 60 ? `${req.text.slice(0, 60)}…` : req.text}”{req.question ? `: ${req.question}` : ''}</p>
            <p>{req.reply}</p>
            <div className="hw-photo-actions"><button type="button" className="tool-chip" onClick={onClose}>Done</button></div>
          </>)}
        </div>
      ) : null}
    </div>
  );
}

function NewDoc({ onCreate }: { onCreate: (title: string, profile: string, due?: string, mode?: DocMode) => void }) {
  const [mode, setMode] = useState<DocMode>('plain');
  const [title, setTitle] = useState('');
  const [profile, setProfile] = useState(PROFILES[0]?.id ?? 'free');
  const [due, setDue] = useState('');
  return (
    <form className="panel hw-new" onSubmit={(e) => { e.preventDefault(); onCreate(title, profile, due ? new Date(due).toISOString() : undefined, mode); setTitle(''); setDue(''); }}>
      <label className="sr" htmlFor="fd-title">Title</label>
      <input id="fd-title" className="reply-input" placeholder="New document, for example the Yamashita report" value={title} onChange={(e) => setTitle(e.target.value)} />
      <label className="mut" htmlFor="fd-profile">Kind of writing</label>
      <select id="fd-profile" className="reply-input" value={profile} onChange={(e) => setProfile(e.target.value)}>
        {PROFILES.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
      </select>
      <p className="mut">{profileById(profile).hint}</p>
      <label className="mut">Editor</label>
      <ModeSwitch mode={mode} onChange={setMode} />
      <label className="mut" htmlFor="fd-due">Deadline (optional)</label>
      <input id="fd-due" className="reply-input" type="datetime-local" value={due} onChange={(e) => setDue(e.target.value)} />
      <button type="submit" className="send-wide" disabled={!title.trim()}>Create document</button>
    </form>
  );
}

export function Homework({ sets, openId, onCreate, onAddItem, onAnswer, thumbs = {}, onPhotos, onRead, onConfirm, onDiscard, onCheck, onContext, chat = [], onChat, exports = [], onExport, docs = [], onCreateDoc, onSaveDoc, onModeDoc, onFactsDoc, onRequirements, onAssignmentCheck, onClearAssignmentCheck, onTranslate, onClearTranslate, onSaveTranslation, onCheckTranslation, onClearTranslationCheck, notes = [], onReviewDoc, onNoteStatus, onBase, onSelection, onClearSelection, onSendBackDraft, flowApi }: Props) {
  const list = sortSets(sets);
  const docList = sortDocs(docs);
  const openDoc = openId ? docs.find((d) => d.id === openId && !d.deleted) : undefined;
  if (openDoc && flowApi?.compose && isCompose(openDoc)) return <ComposeView key={openDoc.id} doc={openDoc} api={flowApi} capi={flowApi.compose} />;
  if (openDoc && onSaveDoc) return <DocView key={openDoc.id} doc={openDoc} notes={notes} onSave={onSaveDoc} onMode={onModeDoc} onFacts={onFactsDoc} onRequirements={onRequirements} onAssignmentCheck={onAssignmentCheck} onClearAssignmentCheck={onClearAssignmentCheck} onTranslate={onTranslate} onClearTranslate={onClearTranslate} onSaveTranslation={onSaveTranslation} onCheckTranslation={onCheckTranslation} onClearTranslationCheck={onClearTranslationCheck} onReview={onReviewDoc} onNote={onNoteStatus} onBase={onBase} onSelection={onSelection} onClearSelection={onClearSelection} onSendBack={onSendBackDraft} flowApi={flowApi} />;
  const open = openId ? sets.find((s) => s.id === openId && !s.deleted) : undefined;
  if (openId && !open && !openDoc) {
    return <main className="screen"><header className="thread-top"><Back /><span className="kicker">HOMEWORK</span></header><p className="empty">That set is not here (yet).</p></main>;
  }
  if (open) {
    const p = progress(open);
    return (
      <main className="screen hw">
        <header className="thread-top"><Back /><span className="kicker">{dueLabel(open.due)} · {p.answered} of {p.total} answered</span></header>
        <h1 className="thread-title">{open.title}</h1>
        <Photos set={open} thumbs={thumbs} onPhotos={onPhotos} />
        {onRead && onConfirm && onDiscard && open.photos.length > 0 ? (
          open.transcribe?.status === 'ready' && (open.proposed ?? []).some((q) => !open.items[q.n]) ? <Proposal key={open.transcribe.at} set={open} onConfirm={onConfirm} onDiscard={onDiscard} /> : (
            <section className="panel hw-read">
              {open.transcribe?.status === 'requested' || open.transcribe?.status === 'working'
                ? <p className="mut" role="status">Reading the pages. This takes about half a minute.</p>
                : orderedItems(open).length === 0
                  ? <button type="button" className="send-wide" onClick={() => onRead(open)}>Read the questions</button>
                  : <button type="button" className="tool-chip" onClick={() => onRead(open)}>Read the photos again for missing questions</button>}
              {open.transcribe?.status === 'ready' && (open.proposed ?? []).length > 0 && !(open.proposed ?? []).some((q) => !open.items[q.n]) ? <p className="mut">Nothing new: every question on the photos is already in the set.</p> : null}
              {open.transcribe?.status === 'error' ? <p className="hw-note" role="alert">{open.transcribe.message ?? 'The reader could not run.'} You can also add the questions by hand below.</p> : null}
            </section>
          )
        ) : null}
        <ul className="panel hw-items">
          {orderedItems(open).map((it) => <Answer key={it.n} set={open} item={it} onAnswer={onAnswer} onCheck={onCheck} chat={chat} onChat={onChat} />)}
          {orderedItems(open).length === 0 ? <li className="hw-empty mut">No questions yet. Add them below.</li> : null}
        </ul>
        <AddQuestion onAdd={(n, prompt) => onAddItem(open, n, prompt)} />
        {onExport && p.answered > 0 ? <ExportPanel set={open} exports={exports} onExport={onExport} /> : null}
        {onChat ? (
          <details className="panel hw-context hw-setchat">
            <summary>Chat about this set</summary>
            <ChatThread set={open} msgs={chat} onChat={onChat} />
          </details>
        ) : null}
        {onContext ? (
          <details className="panel hw-context">
            <summary>Lesson notes for the checker (optional)</summary>
            <textarea className="hw-answer" lang="ja" rows={3} defaultValue={open.context ?? ''} placeholder="For example: が marks the object of 好き; て-form for requests" onBlur={(e) => { if (e.target.value !== (open.context ?? '')) onContext(open, e.target.value); }} />
          </details>
        ) : null}
      </main>
    );
  }
  return (
    <main className="screen">
      <header className="top"><div><span className="kicker">NEXO SUITE</span><h1>Fude</h1></div></header>
      <p className="mut hw-how">Photograph a book page, read the questions from it, type your answers. Ask for a hint, then an explanation if you need one. Reports and emails get a word count, rule notes and a proofread. Nothing is answered or changed for you.</p>
      {docList.length > 0 ? (
        <>
          <h2 className="group-title">Documents</h2>
          <ul className="browse panel">
            {docList.map((d) => (
              <li key={d.id}>
                <a className="browse-row" href={`#/homework/${encodeURIComponent(d.id)}`}>
                  <span><b>{d.title}</b><small>{profileById(d.profile).name} · {dueLabel(d.due)}</small></span>
                </a>
              </li>
            ))}
          </ul>
        </>
      ) : null}
      <h2 className="group-title">Exercise sets</h2>
      {list.length === 0 ? <p className="empty">No exercise sets yet.</p> : (
        <ul className="browse panel">
          {list.map((s) => {
            const p = progress(s);
            return (
              <li key={s.id}>
                <a className="browse-row" href={`#/homework/${encodeURIComponent(s.id)}`}>
                  <span><b>{s.title}</b><small>{dueLabel(s.due)} · {p.answered} of {p.total} answered</small></span>
                </a>
              </li>
            );
          })}
        </ul>
      )}
      <h2 className="group-title">New exercise set</h2>
      <NewSet onCreate={onCreate} />
      {onCreateDoc ? (<><h2 className="group-title">New document</h2><NewDoc onCreate={onCreateDoc} /></>) : null}
    </main>
  );
}

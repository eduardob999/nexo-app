import { copyText } from './copy';
import { FindButton } from './find/FindButton';
import { mailLink, MAX_LINK } from './handoff';
import { ConfirmButton } from './ConfirmButton';
import { knownAddresses, Recipients, type Lists } from './Recipients';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import type { Hunk } from './modules/fude/diff';
import { driftWarnings, EDIT_LABEL, listItems, type EditRequest } from './modules/fude/edits';
import { driveReady, connectDrive } from './drive';
import { draftName } from './draftorder';
import { boxKey, dropReplaced, keepSaved, refusedEdit, replacedText, foldAt, forget, gist, hasUnsent, openDraft, draftDiff, groupDrafts, keepAsk, lastChange, loadAsks, quickAsks, sendAsked, sendBy, sendKey } from './draftview';
import { onEnterSend } from './enterkey';
import type { OutboxInfo } from './outbox';
import { storeDraft, storedDraft, usePersisted } from './persist';
import './drafts.css';
import { attachableFiles, attachmentLabel, isImage, mentionsAttachment } from './draftfiles';
import type { Card, CardFile, Draft, DraftAttachment, NexoStatus } from './types';

interface Props {
  /** The draft an address asks for: a link on a card, the search, a notification. A new object each time it is asked for. */
  asked?: { id?: string } | undefined;
  /** At a computer, when he chose two columns: the list on the left and the open one beside it. */
  two?: boolean | undefined;
  drafts: Draft[];
  /** Reads the sent ones from before the last month too. Not given once they are there. */
  onOlderSent?: (() => void) | undefined;
  /** `opened`: it went to his mail app or the share menu, nothing is on the clipboard. */
  onCopied: (id: string, opened?: boolean) => void;
  onSent: (id: string) => void;
  onDiscard: (id: string) => void;
  onSend: (draft: Draft) => void;
  /** `was`: the text the box was filled with. */
  onEdit: (draft: Draft, text: string, was: string) => void;
  /** What the PC says about changes that did not go through. */
  outbox?: { get: () => { outbox: OutboxInfo | null }; listen: (f: () => void) => () => void } | undefined;
  onRevise: (draft: Draft, instruction: string) => void;
  onAnswer: (draft: Draft, detail: string) => void;
  onMailCheck?: () => void;
  /** Open cards, for the linked card's file list. */
  cards?: Card[] | undefined;
  /** Live files of a card (thumbs live there). */
  watchPics?: ((cardId: string, on: (f: CardFile[]) => void) => () => void) | undefined;
  onAttachExisting?: ((draft: Draft, file: CardFile) => void) | undefined;
  onDetach?: ((draft: Draft, fileId: string) => void) | undefined;
  /** Uploads to Drive, puts the files on the linked card and attaches them to the draft. */
  onUpload?: ((draft: Draft, files: File[]) => Promise<void>) | undefined;
  nexo?: NexoStatus | null | undefined;
  onRecipients?: ((draft: Draft, lists: Lists) => void) | undefined;
  /** The Fude helper's live edits: ask with his list, watch the answer, drop it. */
  onAskEdits?: ((draft: Draft, list: string) => Promise<void>) | undefined;
  watchEdits?: ((draftId: string, on: (r: EditRequest | null) => void) => () => void) | undefined;
  onClearEdits?: ((draftId: string) => void) | undefined;
}

const COPY = 'M9 9h11v11H9zM5 15H4V4h11v1';
const TICK = 'm5 12.5 4.5 4.5L19 7.5';
function Glyph({ d }: { d: string }) {
  return <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>;
}

/** One line of the message head: what it is, its value, and a button that copies exactly that. */
function Field({ label, copyLabel, value, onEdit, big }: { label: string; copyLabel?: string; value: string; onEdit?: (() => void) | undefined; big?: boolean }) {
  const [done, setDone] = useState(false);
  useEffect(() => { if (!done) return undefined; const t = window.setTimeout(() => setDone(false), 2000); return () => window.clearTimeout(t); }, [done]);
  const text = big ? <h3 className="draft-title">{value}</h3> : <span className="d-val">{value}</span>;
  return (
    <div className="d-field">
      {big ? null : <span className="d-lbl">{label}</span>}
      {onEdit ? <button type="button" className="d-valbtn" aria-label={`${label} ${value}, change recipients`} onClick={onEdit}>{text}</button> : text}
      {copyLabel ? <button type="button" className={`d-copy${done ? ' ok' : ''}`} aria-label={done ? `${label} copied` : copyLabel} title={copyLabel} onClick={() => { void copyText(value).then(setDone); }}><Glyph d={done ? TICK : COPY} /></button> : null}
    </div>
  );
}

function hhmm(iso?: string): string {
  const d = iso ? new Date(iso) : null;
  return d && !Number.isNaN(d.getTime()) ? d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : '';
}

function dayHm(iso?: string): string {
  const d = iso ? new Date(iso) : null;
  if (!d || Number.isNaN(d.getTime())) return '';
  const today = d.toDateString() === new Date().toDateString();
  return today ? hhmm(iso) : `${d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })} ${hhmm(iso)}`;
}

const sentTo = (draft: Draft): string => (draft.to ?? []).join(', ') || draft.contact || '';
const sentLine = (draft: Draft): string => [dayHm(draft.sentAt), sentTo(draft), draft.sentVia === 'elsewhere' ? 'sent by you' : ''].filter(Boolean).join(' · ');
const SentHead = ({ draft }: { draft: Draft }) => <><span className="d-sent-t">{draftName(draft)}</span><span className="d-sent-s">{sentLine(draft)}</span></>;

/** What went out, to read and copy. */
function SentBody({ draft, head = false }: { draft: Draft; head?: boolean }) {
  const names = (draft.attachments ?? []).map((f) => f.name).join(', ');
  return (
    <>
      {head ? <p className="d-sends">Sent {sentLine(draft)}</p> : null}
      {draft.text ? <div className="draft-body">{draft.text}</div> : null}
      {names ? <p className="d-sends">Attached: {names}</p> : null}
      {draft.text ? <CopyText text={draft.text} /> : null}
    </>
  );
}

/** One sent message: when, what and to whom on a line; the text one tap away. */
function SentLine({ draft }: { draft: Draft }) {
  return (
    <li>
      <details className="d-sent" id={`draft-${draft.id}`}>
        <summary><SentHead draft={draft} /></summary>
        <SentBody draft={draft} />
      </details>
    </li>
  );
}

function CopyText({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  return <button type="button" className="chip-btn small" onClick={() => { void copyText(text).then(setDone); }}>{done ? 'Copied' : 'Copy text'}</button>;
}

function Attachments({ draft, card, pane, onPane, watchPics, onAttachExisting, onDetach, onUpload }: { draft: Draft; card?: Card | undefined; pane: boolean; onPane: (open: boolean) => void } & Pick<Props, 'watchPics' | 'onAttachExisting' | 'onDetach' | 'onUpload'>) {
  const [busy, setBusy] = useState('');
  const [drive, setDrive] = useState(driveReady());
  const [pics, setPics] = useState<CardFile[]>([]);
  const list = draft.attachments ?? [];
  const live = Boolean(draft.linkedNote) && (list.length > 0 || pane);
  useEffect(() => {
    if (!live || !watchPics || !draft.linkedNote) return undefined;
    return watchPics(draft.linkedNote, setPics);
  }, [live, watchPics, draft.linkedNote]);
  const thumbOf = (f: DraftAttachment) => pics.find((p) => p.id === f.id)?.thumb;
  const options = attachableFiles(card?.files, list);
  const pick = (fl: FileList | null) => {
    const files = Array.from(fl ?? []);
    if (files.length === 0 || !onUpload) return;
    setBusy(`Uploading ${files.length} file${files.length > 1 ? 's' : ''}`);
    onUpload(draft, files).then(() => { setBusy(''); onPane(false); }, (e: unknown) => { setBusy(e instanceof Error ? e.message : 'Upload failed'); setDrive(driveReady()); });
  };
  if (!list.length && !pane) return null;
  return (
    <div className="d-attach">
      {list.length > 0 ? (
        <ul className="d-files" aria-label="Attachments">
          {list.map((f) => {
            const t = thumbOf(f);
            const body = t && isImage(f) ? <img src={t} alt={f.name} /> : <span className="d-ico" aria-hidden="true">{(f.type ?? '').includes('pdf') ? 'PDF' : 'FILE'}</span>;
            return (
              <li key={f.id} className="d-file">
                {f.viewUrl ? <a className="d-thumb" aria-label={`Open ${f.name}`} href={f.viewUrl} target="_blank" rel="noreferrer">{body}</a> : <span className="d-thumb">{body}</span>}
                <span className="d-name">{f.name}</span>
                {onDetach ? <ConfirmButton label="x" armedLabel="Remove?" ariaLabel={`Remove ${f.name}`} className="chip-btn small d-x" onConfirm={() => onDetach(draft, f.id)} /> : null}
              </li>
            );
          })}
        </ul>
      ) : null}
      {pane ? (
        <section className="join-pane" aria-label="Attach to this draft">
          {options.length > 0 ? (
            <ul className="d-opts">
              {options.map((f) => (
                <li key={f.id}>
                  <button type="button" className="chip-btn small" onClick={() => onAttachExisting?.(draft, f)}>Attach {f.name ?? 'file'}</button>
                </li>
              ))}
            </ul>
          ) : <p className="mut">No other files on the linked card.</p>}
          {drive ? (
            <>
              <label className="chip-btn">Take a photo<input type="file" accept="image/*" capture="environment" hidden onChange={(e) => { pick(e.target.files); e.target.value = ''; }} /></label>
              <label className="chip-btn">Choose photos or files<input type="file" accept="image/*,application/pdf" multiple hidden onChange={(e) => { pick(e.target.files); e.target.value = ''; }} /></label>
            </>
          ) : (
            <button type="button" className="act-ink" onClick={() => { setBusy('Opening Google'); connectDrive().then(() => { setDrive(true); setBusy(''); }, (e: unknown) => setBusy(e instanceof Error ? e.message : 'Could not connect')); }}>Connect Google Drive</button>
          )}
          {busy ? <p className="mut" role="status">{busy}</p> : null}
        </section>
      ) : null}
    </div>
  );
}

/**
 * Card nmx6zjri8dzd, his words (2026-12-03): "when drafting a message in japanese include the translation to english (don't include
 * it as the copyable message)". It renders apart from the draft body, under its own label; Copy, Send and Edit read `draft.text` only.
 */
function Translation({ draft }: { draft: Draft }) {
  if (!draft.translation) return null;
  const old = Boolean(draft.translationOutdated);
  return (
    <section className={`d-tr${old ? ' old' : ''}`} aria-label="English translation">
      <span className="d-tr-lbl">{old ? 'English of the earlier text, not updated after your edit' : 'In English, for you to read. Not copied or sent'}</span>
      <p className="d-tr-text">{draft.translation}</p>
    </section>
  );
}

/**
 * The message, whole when it is short: he should read its last line before Send. A long one shows its first lines and a button for the
 * rest, and so does its English, each under its own text. Nothing scrolls inside.
 */
function Fold({ children, watch, lines, more }: { children: ReactNode; watch: string; lines: number; more: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [cap, setCap] = useState<number>();
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const check = () => setCap(foldAt(el.scrollHeight, lines, parseFloat(getComputedStyle(el).fontSize) * 1.5));
    check();
    window.addEventListener('resize', check);
    return () => window.removeEventListener('resize', check);
  }, [watch, lines]);
  const cut = cap !== undefined && !open;
  return (
    <div className="d-foldwrap">
      <div ref={ref} className={`d-fold${cut ? ' cut' : ''}`} style={cut ? { maxHeight: cap } : undefined}>{children}</div>
      {cap !== undefined ? <button type="button" className="chip-btn small d-foldbtn" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Show less' : more}</button> : null}
    </div>
  );
}

/** The revised text with what changed marked in place, so he reads the result and the changes together. */
function MarkedText({ text, hunks }: { text: string; hunks: Hunk[] }) {
  const out: React.ReactNode[] = [];
  let pos = 0;
  for (const h of [...hunks].sort((a, b) => a.curStart - b.curStart)) {
    if (h.curStart > pos) out.push(text.slice(pos, h.curStart));
    if (h.removed.trim()) out.push(<del key={`d${h.id}`} className="fude-del">{h.removed}</del>);
    if (h.curEnd > h.curStart) out.push(<ins key={`i${h.id}`} className="fude-ins">{text.slice(h.curStart, h.curEnd)}</ins>);
    pos = Math.max(pos, h.curEnd);
  }
  out.push(text.slice(pos));
  return <div className="draft-body">{out}</div>;
}

const STUCK_MS = 120_000;

/**
 * Card nmwx1kxvbox9, his words: "I need the drafts to be modifiable on real time just like fude with an input box where I can
 * type a list of modifications ... And the changes to be done inmediately upon pressing a button". Fude's helper applies the list
 * in seconds; the result is a proposal and the draft only changes when he presses "Use the revised text", through the same edit
 * path as typing it himself, so Copy and Send use it. "Ask Nexo to revise" stays for changes that need the loop's knowledge.
 */
function ModifyBox({ shown, draft, onAskEdits, watchEdits, onClearEdits, onEdit }: { /** More is open. Words he typed, a running request and its result show without it. */ shown: boolean; draft: Draft; onAskEdits: NonNullable<Props['onAskEdits']>; watchEdits: NonNullable<Props['watchEdits']>; onClearEdits: NonNullable<Props['onClearEdits']>; onEdit: Props['onEdit'] }) {
  const [list, setList] = usePersisted(boxKey.changes(draft.id));
  const [recent] = useState(loadAsks);
  const [req, setReq] = useState<EditRequest | null>(null);
  const [now, setNow] = useState(Date.now());
  // Keyed on the draft only: the host passes a fresh closure every render, and re-subscribing on each one is waste.
  useEffect(() => watchEdits(draft.id, setReq), [draft.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const text = draft.text ?? '';
  const busy = req?.status === 'requested' || req?.status === 'working';
  // A helper that is down leaves the request waiting; tick the clock only then, so the page says so.
  useEffect(() => {
    if (!busy) return undefined;
    const t = window.setInterval(() => setNow(Date.now()), 15_000);
    return () => window.clearInterval(t);
  }, [busy]);
  const stuck = busy && now - Date.parse(req?.at ?? '') > STUCK_MS;
  const ready = req?.status === 'ready' && req.text === text && typeof req.result === 'string';
  const result = ready ? (req?.result as string) : '';
  const hunks = useMemo(() => (ready ? draftDiff(text, result) : []), [ready, text, result]);
  const warns = ready ? driftWarnings(text, result).filter((w) => !w.startsWith('The length moved')) : [];
  const items = listItems(list);
  const ask = (l: string) => { setNow(Date.now()); keepAsk(l); void onAskEdits(draft, l); };
  const accept = () => { onEdit(draft, result.trim(), text); onClearEdits(draft.id); setList(''); };
  if (!shown && !list && !req) return null;
  return (
    <section className="d-modify" aria-label="Changes to this draft">
      {busy || ready ? null : <div className="qchips" role="group" aria-label="Change it in one tap">
        {quickAsks(recent).map((q) => <button key={q} type="button" className="qchip" disabled={!text.trim()} onClick={() => ask(q)}>{q}</button>)}
      </div>}
      <label className="sr" htmlFor={`md-${draft.id}`}>Changes to make</label>
      <textarea id={`md-${draft.id}`} className="relay-answer" rows={Math.min(8, list ? list.split('\n').length + 1 : 1)} value={list} autoCorrect="off"
        placeholder="Changes to make, one per line" onChange={(e) => setList(e.target.value)} />
      {busy ? (
        <div className="draft-more"><span className="mut" role="status">{stuck ? 'No answer yet. The helper may be off; discard and try again.' : `Applying: ${(req?.instructions ?? '').replace(/\s+/g, ' ').slice(0, 60)}`}</span>
          {stuck ? <button type="button" className="chip-btn small" onClick={() => onClearEdits(draft.id)}>Discard</button> : null}</div>
      ) : items.length ? <button type="button" className="copy-main alt" disabled={!text.trim()} onClick={() => ask(list.trim())}>{`Apply ${items.length} change${items.length === 1 ? '' : 's'}`}</button> : null}
      {req?.status === 'error' ? <p className="d-warn" role="alert">{req.message ?? 'That could not run. Try again.'} <button type="button" className="chip-btn small" onClick={() => onClearEdits(draft.id)}>Dismiss</button></p> : null}
      {req?.status === 'stale' || (req?.status === 'ready' && !ready) ? <p className="d-warn">The draft changed while it was working. Apply the list again. <button type="button" className="chip-btn small" onClick={() => onClearEdits(draft.id)}>Dismiss</button></p> : null}
      {ready ? (
        <div className="d-proposal">
          <span className="who">REVISED · not used yet</span>
          <ul className="flow-edit-items" aria-label="What happened to each change">
            {(req?.items ?? []).map((i) => <li key={i.n} className={`edit-${i.status}`}><b>{EDIT_LABEL[i.status]}</b> {i.instruction}{i.note ? <small> {i.note}</small> : null}</li>)}
          </ul>
          {warns.length ? <ul className="flow-warns" role="alert">{warns.map((w) => <li key={w} className="d-warn">{w}</li>)}</ul> : null}
          {hunks.length ? <MarkedText text={result} hunks={hunks} /> : <p className="mut">The text is unchanged.</p>}
          <div className="draft-actions">
            <button type="button" className="copy-main d-tint" disabled={!hunks.length} onClick={accept}>Use the revised text</button>
            <button type="button" className="chip-btn" onClick={() => onClearEdits(draft.id)}>Keep mine</button>
          </div>
        </div>
      ) : null}
    </section>
  );
}

type Mode = 'view' | 'edit' | 'revise';
/** Words he had typed for a box that is no longer there, because the draft moved on meanwhile. */
function Unsent({ title = 'The draft changed before you sent this', text, use, onUse, onDrop }: { title?: string; text: string; use?: string | undefined; onUse: () => void; onDrop: () => void }) {
  return (
    <div className="d-unsent" role="group" aria-label="Your words, not sent">
      <span className="d-tr-lbl">{title}</span>
      <p>{text}</p>
      <div className="draft-more">{use ? <button type="button" className="chip-btn small d-next" onClick={onUse}>{use}</button> : null}<CopyText text={text} /><ConfirmButton label="Delete" onConfirm={onDrop} /></div>
    </div>
  );
}

function DraftCard({ draft, onCopied, onSent, onDiscard, onSend, onEdit, onRevise, onAnswer, cards, watchPics, onAttachExisting, onDetach, onUpload, onAskEdits, watchEdits, onClearEdits, onRecipients, known, outbox }: CardProps) {
  const card = cards?.find((c) => c.id === draft.linkedNote);
  const [pane, setPane] = useState(false);
  const [editTo, setEditTo] = useState(() => storedDraft(boxKey.to(draft.id), '') !== '');
  const [more, setMore] = useState(false);
  const [diff, setDiff] = useState(false);
  const nAtt = (draft.attachments ?? []).length;
  const [flash, setFlash] = useState(false);
  const body = draft.text ?? '';
  const needs = draft.status === 'needs-info';
  const revising = Boolean(draft.revise?.at);
  const [answer, setAnswer] = usePersisted(boxKey.answer(draft.id));
  const [change, setChange] = usePersisted(boxKey.revise(draft.id));
  const [edit, setEdit] = usePersisted(boxKey.edit(draft.id));
  const [base, setBase] = usePersisted(boxKey.base(draft.id));
  // Until he types, the edit box shows the draft as it is, so a text that arrives meanwhile is simply there.
  const [touched, setTouched] = useState(edit !== '');
  const text = touched ? edit : body;
  const [mode, setMode] = useState<Mode>(edit ? 'edit' : change ? 'revise' : 'view');
  /** He pressed a button for the box, so it takes the cursor. One that is back from before does not open the keyboard. */
  const [focus, setFocus] = useState(false);
  const open = (m: Mode) => { setFocus(true); setMode(m); };
  const save = (t: string, was: string) => { keepSaved(draft.id, t); onEdit(draft, t, was); };
  const refusals = () => outbox?.get().outbox?.failed;
  const failed = useSyncExternalStore(outbox?.listen ?? never, refusals, refusals);
  const refused = refusedEdit(draft, failed);
  const newer = refused === null && mode === 'view' ? replacedText(draft) : null;
  const [, again] = useState(0);
  const dropRefused = () => { storeDraft(boxKey.saved(draft.id), ''); again((n) => n + 1); };
  const typeEdit = (v: string) => { if (!touched) { setBase(body); setTouched(true); } setEdit(v); };
  const dropEdit = () => { setEdit(''); setBase(''); setTouched(false); };
  const doneEdit = () => { dropEdit(); setMode('view'); };
  const doneChange = () => { setChange(''); setMode('view'); };
  const moved = touched && base !== body && edit !== body;
  /** What the first tap on Send was for. Anything that would go out differently since then asks again. */
  const sendAnswer = () => { if (!answer.trim()) return; storeDraft(boxKey.saved(draft.id), ''); onAnswer(draft, answer.trim()); setAnswer(''); };
  const sendChange = () => { if (!change.trim() || revising) return; keepAsk(change); storeDraft(boxKey.saved(draft.id), ''); onRevise(draft, change.trim()); doneChange(); };
  const mail = sendKey(draft);
  const [asked, setAsked] = useState<{ mail: string; at: number } | null>(null);
  const armed = asked?.mail === mail;
  const requested = sendAsked(draft);
  const arm = () => {
    if (!armed) {
      const ask = { mail, at: Date.now() };
      setAsked(ask);
      window.setTimeout(() => setAsked((a) => (a === ask ? null : a)), 6000);
      return;
    }
    if (Date.now() - asked.at < 500) return;      // a double tap is one tap: it must not send a mail
    setAsked(null);
    storeDraft(boxKey.saved(draft.id), '');
    onSend(draft);
  };
  const to = (draft.to ?? []).join(', ');
  const contact = draft.contact && draft.contact !== to ? draft.contact : '';
  const title = draft.subject?.trim() || draft.topic?.trim() || 'No subject';
  const copied = flash || Boolean(draft.copiedAt);
  const [just, setJust] = useState(false);
  useEffect(() => { if (!just) return undefined; const t = window.setTimeout(() => setJust(false), 2500); return () => window.clearTimeout(t); }, [just]);
  const copy = () => {
    void copyText(body).then((ok) => {
      if (!ok) return;
      setFlash(true); setJust(true);
      onCopied(draft.id);
    });
  };
  // Sending it himself: his mail app opens with everything in place, a message without an address goes to the share menu.
  const phone = window.matchMedia('(pointer: coarse)').matches;
  const mailTo = mailLink(draft, phone ? Infinity : MAX_LINK);
  const [pasted, setPasted] = useState(false);
  const openMail = () => { if (mailTo?.paste) { copy(); setPasted(true); } else onCopied(draft.id, true); setLeft(true); };
  const canShare = !mailTo && phone && typeof navigator.share === 'function';
  const share = () => { navigator.share({ text: body }).then(() => { onCopied(draft.id, true); setAsk(true); }, () => { /* closed without choosing */ }); };
  // Back from the other app, he is asked whether it went out, so a sent draft does not stay here as unsent.
  const [left, setLeft] = useState(false);
  const [ask, setAsk] = useState(Boolean(draft.copiedAt));
  useEffect(() => {
    if (!left && !flash) return undefined;
    let away = document.hidden;
    const see = () => { if (document.hidden) away = true; else if (away) setAsk(true); };
    const blur = () => { away = true; };
    document.addEventListener('visibilitychange', see); window.addEventListener('blur', blur); window.addEventListener('focus', see);
    return () => { document.removeEventListener('visibilitychange', see); window.removeEventListener('blur', blur); window.removeEventListener('focus', see); };
  }, [left, flash]);
  const last = needs || revising ? null : lastChange(draft);
  const hunks = useMemo(() => (diff && last ? draftDiff(last.before, body) : []), [diff, last?.before, body]); // eslint-disable-line react-hooks/exhaustive-deps
  const state = draft.editedAt && !(Date.parse(draft.revisedAt ?? '') > Date.parse(draft.editedAt)) ? `Edited by you ${dayHm(draft.editedAt)}`
    : draft.revisedAt && !revising ? `Revised ${dayHm(draft.revisedAt)}` : draft.ts ? `Written ${dayHm(draft.ts)}` : '';
  const attach = <Attachments draft={draft} card={card} pane={pane} onPane={setPane} watchPics={watchPics} onAttachExisting={onAttachExisting} onDetach={onDetach} onUpload={onUpload} />;
  const attachBtn = draft.linkedNote && onUpload ? <button type="button" className="chip-btn small" aria-expanded={pane} onClick={() => setPane(!pane)}>{pane ? 'Close files' : 'Attach'}</button> : null;
  const discard = <ConfirmButton label="Discard" onConfirm={() => { forget(draft.id); onDiscard(draft.id); }} />;
  const copyBtn = (cls: string) => <button type="button" className={cls} onClick={copy}>{just ? 'Copied' : 'Copy'}</button>;
  const sendBtn = (cls: string) => <button type="button" className={`${cls}${armed ? ' armed' : ''}`} onClick={arm}>{armed ? 'Tap again' : 'Send'}</button>;
  const moreBtn = <button type="button" className="copy-main alt" aria-expanded={more} onClick={() => { setMore(!more); if (more) setPane(false); }}>{more ? 'Less' : 'More'}</button>;
  return (
    <div className="d-open">
      {card || copied || state ? <div className="d-meta">
        {card ? <a className="draft-card-link" href={`#/card/${card.id}`}>Card: {card.title ?? card.id}</a> : null}
        {copied ? <span className="pill-ok">{flash ? 'COPIED' : 'COPIED OR OPENED'}</span> : <span className="d-when">{state}</span>}
      </div> : null}
      <div className="d-head">
        {contact ? <Field label="Reply to" value={contact} copyLabel="Copy reply-to" /> : null}
        {to || onRecipients ? <Field label="To" value={to || 'Add an address'} {...(to ? { copyLabel: 'Copy address' } : {})} onEdit={onRecipients ? () => setEditTo(!editTo) : undefined} /> : null}
        {draft.cc?.length ? <Field label="Cc" value={draft.cc.join(', ')} copyLabel="Copy Cc" /> : null}
        {draft.bcc?.length ? <Field label="Bcc" value={draft.bcc.join(', ')} copyLabel="Copy Bcc" /> : null}
        {editTo && onRecipients ? <Recipients draft={draft} known={known} onSave={(l) => onRecipients(draft, l)} onClose={() => setEditTo(false)} /> : null}
        <Field label="Subject" big value={title} {...(draft.subject && !needs ? { copyLabel: 'Copy subject' } : {})} />
      </div>
      {refused !== null && mode !== 'edit' ? <Unsent title="Your edit was not saved. Nexo was changing this draft." text={refused} use={needs ? undefined : 'Put it in the box'}
        onUse={() => { setBase(body); setTouched(true); setEdit(refused); dropRefused(); open('edit'); }} onDrop={dropRefused} /> : null}
      {newer !== null ? (
        <div className="d-moved" role="group" aria-label="The text your edit replaced">
          <b>Your edit replaced a newer text from Nexo.</b>
          <details><summary>Read it</summary><div className="draft-body">{newer}</div></details>
          <div className="draft-actions">
            <button type="button" className="copy-main alt" onClick={() => { dropReplaced(draft); again((n) => n + 1); }}>Keep mine</button>
            {revising || requested ? <CopyText text={newer} /> : <ConfirmButton label="Use Nexo’s text" armedLabel="Drop your edit?" className="chip-btn" onConfirm={() => save(newer, body)} />}
          </div>
        </div>
      ) : null}
      {needs && draft.answeredAt ? <p className="revise-wait">You answered {dayHm(draft.answeredAt)}, Nexo redrafts it next</p> : null}
      {revising ? <p className="revise-wait">Waiting for Nexo to revise since {hhmm(draft.revise?.at)}: “{draft.revise?.text}”</p> : null}
      {requested && !needs ? <p className="send-wait">Send requested {hhmm(draft.sendRequestedAt)}. Nexo sends it on its next run; press Call Nexo to hurry it.</p> : null}
      {needs ? (
        <div className="editor">
          <p className="need" id={`nd-${draft.id}`}><b>Needs from you</b> {draft.need ?? 'more information'}</p>
          <label className="sr" htmlFor={`ed-${draft.id}`}>{draft.linkedNote ? 'Your answer, or the whole reply' : 'The reply'}</label>
          <textarea id={`ed-${draft.id}`} className="relay-answer" aria-describedby={`nd-${draft.id}`} rows={Math.min(14, answer ? answer.split('\n').length + 1 : 1)} value={answer} enterKeyHint="enter"
            onKeyDown={draft.linkedNote ? (e) => onEnterSend(e, sendAnswer) : undefined}
            placeholder={draft.linkedNote ? 'Your answer, or the whole reply' : 'Write the reply'} onChange={(e) => setAnswer(e.target.value)} />
          <div className="draft-actions">
            {draft.linkedNote ? <button className="copy-main" disabled={!answer.trim()} onClick={sendAnswer}>Answer Nexo</button> : null}
            <button className={draft.linkedNote ? 'chip-btn' : 'copy-main'} disabled={!answer.trim()} onClick={() => { save(answer.trim(), body); setAnswer(''); }}>Use as reply</button>
          </div>
          {edit || change ? <Unsent text={edit || change} use="Put it in the box" onUse={() => { setAnswer([answer.trim(), edit || change].filter(Boolean).join('\n\n')); if (edit) dropEdit(); else setChange(''); setMode('view'); }} onDrop={() => { if (edit) dropEdit(); else setChange(''); setMode('view'); }} /> : null}
          {attach}
          <div className="draft-more"><button type="button" className="chip-btn small" aria-expanded={more} onClick={() => { setMore(!more); if (more) setPane(false); }}>{more ? 'Less' : 'More'}</button>{more ? <>{attachBtn}{discard}</> : null}</div>
        </div>
      ) : mode === 'edit' ? (
        <div className="editor">
          <label className="sr" htmlFor={`ed-${draft.id}`}>Draft text</label>
          <textarea id={`ed-${draft.id}`} className="relay-answer d-edit" rows={Math.max(5, text.split('\n').length + 1)} value={text} autoFocus={focus}
            placeholder="The text Copy and Send will use" onChange={(e) => typeEdit(e.target.value)} />
          {moved ? (
            <div className="d-moved" role="alert">
              <b>{Date.parse(draft.revisedAt ?? '') >= Date.parse(draft.editedAt ?? '') || !draft.editedAt ? 'Nexo’s new text arrived' : 'The draft was changed'} while you were editing.</b>
              <details><summary>Read the new text</summary><div className="draft-body">{body}</div></details>
              <div className="draft-actions">
                <button type="button" className="copy-main" onClick={() => setBase(body)}>Keep mine</button>
                <ConfirmButton label="Use the new text" armedLabel="Drop your edit?" className="chip-btn" onConfirm={dropEdit} />
              </div>
            </div>
          ) : null}
          <div className="draft-actions">
            <button className={`copy-main${moved ? ' alt' : ''}`} disabled={!text.trim() || moved || revising} onClick={() => { save(text.trim(), touched ? base : body); doneEdit(); }}>Save</button>
            <button className="chip-btn" onClick={doneEdit}>Cancel</button>
          </div>
          {revising ? <p className="d-sends">You can save once Nexo’s text is here. What you typed is kept.</p> : null}
        </div>
      ) : (
        <>
          {answer ? <Unsent text={answer} use={revising || requested ? undefined : 'Ask for it as a change'} onUse={() => { setChange([change.trim(), answer].filter(Boolean).join('\n')); setAnswer(''); open('revise'); }} onDrop={() => setAnswer('')} /> : null}
          {last ? (
            <div className={`d-changed${diff ? ' open' : ''}`}>
              <span>{last.asked ? <>You asked: “{last.asked}”</> : 'Nexo rewrote this one'}</span>
              <button type="button" className="chip-btn small" aria-pressed={diff} onClick={() => setDiff(!diff)}>{diff ? 'Hide changes' : 'Show changes'}</button>
            </div>
          ) : null}
          {diff && last ? <MarkedText text={body} hunks={hunks} /> : (
            <div className="d-folds">
              <Fold watch={body} lines={18} more="Show the whole mail"><div className="draft-body">{body}</div></Fold>
              {draft.translation ? <Fold watch={draft.translation} lines={9} more="Show all the English"><Translation draft={draft} /></Fold> : null}
            </div>
          )}
          {mode === 'revise' ? (
            <div className="editor">
              <label className="sr" htmlFor={`rv-${draft.id}`}>What to change</label>
              <textarea id={`rv-${draft.id}`} className="relay-answer" rows={3} value={change} autoFocus={focus} enterKeyHint="enter" onKeyDown={(e) => onEnterSend(e, sendChange)}
                placeholder="What to change. For example: shorter, mention Thursday, drop the apology" onChange={(e) => setChange(e.target.value)} />
              <div className="draft-actions">
                <button className="copy-main" disabled={!change.trim() || revising} onClick={sendChange}>Ask Nexo to revise</button>
                <button className="chip-btn" onClick={doneChange}>Cancel</button>
              </div>
            </div>
          ) : (
            <>
              {attach}
              {nAtt > 0 ? <p className="d-sends">{attachmentLabel(nAtt)}</p> : mentionsAttachment(body) ? <p className="d-warn">The text mentions an attachment but none is attached.</p> : null}
              {/* Send leads when there is an address to send to; a message for a chat or a form is copied, so there Copy leads. */}
              {requested || revising ? <div className="d-go two">{copyBtn('copy-main alt')}{moreBtn}</div>
                : to ? <div className="d-go">{sendBtn('copy-main')}{copyBtn('copy-main alt')}{moreBtn}</div>
                  : <div className="d-go">{copyBtn('copy-main')}{sendBtn('copy-main alt')}{moreBtn}</div>}
              {armed ? <p className="send-confirm">{to ? `To ${to}` : 'No address on this draft'}{draft.cc?.length ? ` · Cc ${draft.cc.join(', ')}` : ''}{draft.bcc?.length ? ` · Bcc ${draft.bcc.join(', ')}` : ''}{draft.subject ? ` · ${draft.subject}` : ''}</p> : null}
              {pasted ? <p className="d-sends">The text is copied. Paste it into the mail.</p> : null}
              {ask && !revising && !requested ? (
                <div className="d-asksent" role="group" aria-label="Did you send it?">
                  <b>Did you send it?</b>
                  <button type="button" className="chip-btn small d-next" onClick={() => { forget(draft.id); onSent(draft.id); }}>I sent it</button>
                  <button type="button" className="chip-btn small" onClick={() => setAsk(false)}>Not yet</button>
                </div>
              ) : null}
              {revising || requested || !onAskEdits || !watchEdits || !onClearEdits ? null : <ModifyBox shown={more} draft={draft} onAskEdits={onAskEdits} watchEdits={watchEdits} onClearEdits={onClearEdits} onEdit={(_d, t, was) => save(t, was)} />}
              {more ? <>
                {revising || requested ? null : mailTo ? <a className="d-hand" href={mailTo.href} onClick={openMail}>Open in my mail app</a>
                  : canShare ? <button type="button" className="d-hand" onClick={share}>Share to LINE or another app</button> : null}
                {!revising && !requested && nAtt > 0 && (mailTo || canShare) ? <p className="d-sends">{nAtt === 1 ? 'The attached file does' : 'The attached files do'} not go along to the other app. Add {nAtt === 1 ? 'it' : 'them'} there.</p> : null}
                <div className="draft-more">
                  {revising ? null : <button type="button" className="chip-btn small" onClick={() => open('edit')}>Edit</button>}
                  {revising ? null : <button type="button" className="chip-btn small" onClick={() => open('revise')}>Ask Nexo to revise</button>}
                  {attachBtn}
                  {ask && !revising && !requested ? null : <button type="button" className="chip-btn small" onClick={() => { forget(draft.id); onSent(draft.id); }}>I sent it</button>}
                  {discard}
                </div>
              </> : null}
            </>
          )}
        </>
      )}
    </div>
  );
}

const never = (): (() => void) => () => {};
type CardProps = { draft: Draft; known: string[] } & Omit<Props, 'drafts' | 'asked' | 'two'>;

/** One draft in the list: who, what about, how it begins and by when. Open, only who and by when stay, since the message itself follows. */
function DraftRow({ draft, card, open, two, onPick }: { draft: Draft; card: Card | undefined; open: boolean; two: boolean; onPick: (row: HTMLElement) => void }) {
  const due = sendBy(card?.status === 'done' ? null : card?.due);
  const who = draft.to?.length ? `${draft.to[0]}${draft.to.length > 1 ? ` and ${draft.to.length - 1} more` : ''}` : draft.contact ?? 'No address yet';
  const says = draft.status === 'needs-info' ? (draft.answeredAt ? 'Answered, Nexo writes it next' : `Needs ${draft.need ?? 'more information'}`)
    : draft.revise?.at ? 'Nexo is revising it' : sendAsked(draft) ? 'Send requested' : gist(draft.text);
  return (
    <button type="button" className="d-row" data-pick={draft.id} {...(two ? { 'aria-current': open } : { 'aria-expanded': open })} onClick={(e) => onPick(e.currentTarget)}>
      <span className="d-row-who"><b>{who}</b>{due ? <span className={`d-due${due.late ? ' late' : ''}`}>{due.text}{due.late ? ', past' : ''}</span> : null}</span>
      {open && !two ? null : <>
        <span className="d-row-sub">{draft.subject?.trim() || draft.topic?.trim() || 'No subject'}</span>
        <span className="d-row-text">{says}</span>
        {hasUnsent(draft.id) ? <span className="d-row-kept">You started writing here</span> : null}
      </>}
    </button>
  );
}

export function Drafts({ drafts, two = false, asked: link, onMailCheck, onOlderSent, nexo, ...on }: Props) {
  const [asked, setAsked] = useState(0);
  // The button comes back a minute after the press.
  useEffect(() => { if (!asked) return undefined; const t = window.setTimeout(() => setAsked(0), 60_000); return () => window.clearTimeout(t); }, [asked]);
  const pending = Boolean(nexo?.mailCheckSince) || Date.now() - asked < 60_000;
  const known = knownAddresses(drafts);
  const cardOf = (d: Draft) => on.cards?.find((x) => x.id === d.linkedNote);
  const dueOf = (d: Draft) => { const c = cardOf(d); return sendBy(c?.status === 'done' ? null : c?.due); };
  const { ready, needs, waiting, sent } = groupDrafts(drafts, Date.now(), (d) => dueOf(d)?.at);
  const kinds = [ready, needs, waiting].filter((g) => g.length).length;
  const last = sent[0];
  /** Which one is open: an id, null when he closed it, undefined until he has chosen. */
  const [picked, setPicked] = useState<string | null | undefined>(link?.id);
  const heard = useRef(link);
  if (heard.current !== link) { heard.current = link; setPicked(link?.id); }
  const list = [...ready, ...needs, ...waiting];
  // Beside the list a sent one can be read as well; it is never the one that opens by itself.
  const past = two && typeof picked === 'string' ? sent.find((d) => d.id === picked) : undefined;
  const shown = past ? past.id : openDraft(list, picked, two);
  // The address follows, so Back from a card and a reload open the same one. It adds no step to go back through.
  const pick = (id: string | null) => {
    setPicked(id);
    if (window.location.hash.startsWith('#/drafts')) window.history.replaceState(window.history.state, '', id ? `#/drafts/${encodeURIComponent(id)}` : '#/drafts');
  };
  // One that opened by itself stays the open one when another arrives.
  useEffect(() => { if (shown && (picked === undefined || (two && picked !== shown))) pick(shown); });
  // The one above closes at the same moment, and the row he pressed stays under his finger.
  const at = useRef<{ row: HTMLElement; top: number } | null>(null);
  useLayoutEffect(() => {
    const a = at.current;
    at.current = null;
    if (a && two) window.scrollTo({ top: 0, behavior: 'instant' });
    else if (a) window.scrollBy({ top: a.row.getBoundingClientRect().top - a.top, behavior: 'instant' });
  }, [shown]); // eslint-disable-line react-hooks/exhaustive-deps
  // One list, so a draft that changes group while he writes in it is moved and not built anew.
  const group = (title: string, list: Draft[]) => (list.length ? [
    ...(kinds > 1 ? [<li key={`group ${title}`} className="d-grouprow"><h2 className="d-group">{title} <span className="mut">{list.length}</span></h2></li>] : []),
    ...list.map((d) => (
      <li key={d.id} className={`draft${d.id === shown ? ' is-open' : ''}`} id={`draft-${d.id}`}>
        <DraftRow draft={d} card={cardOf(d)} open={d.id === shown} two={two} onPick={(row) => { if (two && d.id === shown) return; at.current = { row, top: row.getBoundingClientRect().top }; pick(d.id === shown ? null : d.id); }} />
        {d.id === shown && !two ? <DraftCard draft={d} known={known} {...on} /> : null}
      </li>
    )),
  ] : []);
  const page = (
    <main className="screen drafts-screen">
      <header className="top">
        <div>
          <span className="kicker">{[ready.length ? `${ready.length} READY` : '', needs.length ? `${needs.length} ${needs.length === 1 ? 'NEEDS' : 'NEED'} YOU` : '', waiting.length ? `${waiting.length} WITH NEXO` : ''].filter(Boolean).join(' · ') || 'NOTHING WAITING'}</span>
          <h1>Drafts</h1>
        </div>
        <FindButton />
      </header>
      {onMailCheck ? (
        <div className="mailbar">
          <button className="chip-btn" disabled={pending} onClick={() => { setAsked(Date.now()); onMailCheck(); }}>
            {pending ? 'Mail check requested' : 'Check my mail now'}
          </button>
          <span className="mut">{pending ? `since ${hhmm(nexo?.mailCheckSince ?? new Date(asked).toISOString())}, waiting for Nexo` : 'Drafts replies; sends nothing'}</span>
        </div>
      ) : null}
      {kinds === 0 ? <p className="empty">No drafts waiting.</p> : null}
      {kinds ? <ul className="drafts">{[...group('Ready', ready), ...group('Needs you', needs), ...group('With Nexo', waiting)]}</ul> : null}
      {last ? (
        <details className="shelf-fold d-sentfold"><summary>Sent <span className="mut">{sent.length} · last {dayHm(last.sentAt)}, {draftName(last)}</span></summary>
          <ul className="d-sentlist">{sent.slice(0, onOlderSent ? 80 : undefined).map((d) => (two
            ? <li key={d.id} id={`draft-${d.id}`}><button type="button" className="d-sentrow" data-pick={d.id} aria-current={d.id === shown} onClick={(e) => { if (d.id !== shown) at.current = { row: e.currentTarget, top: 0 }; pick(d.id); }}><SentHead draft={d} /></button></li>
            : <SentLine key={d.id} draft={d} />))}</ul>
          {onOlderSent ? <button type="button" className="chip-btn" onClick={onOlderSent}>Get all older ones</button> : null}
        </details>
      ) : null}
    </main>
  );
  if (!two) return page;
  const one = past ?? list.find((d) => d.id === shown);
  const due = one && !past ? dueOf(one) : null;
  return (
    <>
      <div className="desk-list">{page}</div>
      {one ? (
        <main className="screen drafts-screen d-pane" aria-label={draftName(one)}>
          <article className="draft is-open" key={one.id}>
            {due ? <p className={`d-due${due.late ? ' late' : ''}`}>{due.text}{due.late ? ', past' : ''}</p> : null}
            {past ? <div className="d-open"><h2 className="draft-title">{draftName(past)}</h2><SentBody draft={past} head /></div> : <DraftCard draft={one} known={known} {...on} />}
          </article>
        </main>
      ) : <main className="desk-empty"><p><b>No drafts waiting</b></p></main>}
    </>
  );
}

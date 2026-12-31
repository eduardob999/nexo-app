import { draftName } from './draftorder';
import { onEnterSend } from './enterkey';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { storedDraft, usePersisted } from './persist';
import { markSeen } from './seen';
import { whenHere } from './here';
import type { Card, CardCall, CardFile, Draft, Entry } from './types';
import { stamp } from './stamp';
import { calendarLabel, cardTags, holidayLine, keyFacts, onMap, placeLabel, placeUrl, priorityLabel } from './cardmeta';
import { Checklists } from './Checklists';
import { Linkified } from './Linkified';
import { TagRow } from './TagRow';
import { Depart } from './Depart';
import { TripTicket } from './TripTicket';
import { TripWalk } from './TripWalk';
import { cardContacts } from './contacts';
import { ContactChips } from './ContactChips';
import { FactRows, KeyFactRows } from './KeyFacts';
import { draftChangedAt, liveDrafts } from './livedraft';
import { dueText, isEasyToMiss } from './urgency';
import { ConfirmButton } from './ConfirmButton';
import { connectDrive, driveReady } from './drive';
import { readClipboard } from './clipboard';
import { callReopens, callWouldAnswer, hasResponse, liveView, waitView } from './callfor';
import { suggestedReplies } from './suggest';
import { askChoices } from './askoptions';
import { AskOptions } from './AskOptions';
import { factsFromLast } from './messagefacts';
import { foldCount, latestEntry } from './threadview';
import { nearEnd } from './chatlogic';
import { pasteOnto, withChip } from './typed';
import { useChangedAt } from './useAlive';
import { offText, Writing } from './Writing';

interface Props {
  card: Card;
  entries: Entry[];
  /** Picture data for the card's attachments (the card document holds only names). */
  pics?: CardFile[];
  drafts: Draft[];
  now: Date;
  onBack: () => void;
  /** A module's own piece for this card (Fude on an assignment), placed under the title. */
  widget?: ReactNode;
  /** What waits for him in the Web tab, over the reply box so it is in sight beside the newest message. */
  waiting?: ReactNode;
  onReply: (text: string) => void;
  onPriority?: () => void;
  /** Give the card another tag. */
  onTag?: ((tag: string) => void) | undefined;
  /** Easy-to-miss flag: true, false, or null for Auto. */
  onIncoming?: (value: boolean | null) => void;
  onBring?: (index: number, got: boolean) => void;
  /** The open cards, so a trip can see an errand on its way. */
  board?: Card[] | undefined;
  onTripSelect?: (side: 'out' | 'back', id: string | null) => void;
  onItem?: (itemId: string, done: boolean) => void;
  onAddItem?: (text: string) => void;
  onRemoveItem?: (itemId: string) => void;
  /** Delete the card (kept in the records, hidden everywhere). Asked twice before it runs. */
  onDelete?: () => void;
  /** Put a finished card back on his list. */
  onReopen?: () => void;
  /** Close an open card from inside it: the same action as the list's done dot (App's `done`, with its unsent-draft confirmation). */
  onDone?: () => void;
  /** The next card in his queue, and how to go to it. */
  next?: { title: string; go: () => void } | undefined;
  /** Choose another day for the card (the same sheet as Later in the list). */
  onMove?: () => void;
  /** Upload picked files to Drive and record them on the card. Resolves when all are done. */
  onAttach?: (files: File[]) => Promise<{ name: string; url: string }[] | void>;
  /** Call Nexo from inside the card, answered live (nmxo90hic4u9). `text` is what he typed, sent with the press, or ''. */
  onCallNexo?: (text: string, reopen: boolean) => void;
  /** Record a reply. */
  onVoice?: () => void;
  /** This card's in-card calls, for the typing bubble, the answer and a failure. */
  calls?: CardCall[];
}

function Icon({ d }: { d: string }) {
  return <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>;
}

function incomingState(card: Card): string {
  if (card.incoming === true) return 'On';
  if (card.incoming === false) return 'Off';
  return `Auto: ${isEasyToMiss(card) ? 'on' : 'off'}`;
}

/** Whether the rarely used card details (priority, alert, status, tags) are open. One choice for every card. */
const DETAILS_KEY = 'nexo-thread-details';
function readDetails(): boolean {
  try { return window.localStorage.getItem(DETAILS_KEY) === '1'; } catch { return false; }
}

/** The attach buttons may open below the fold of the reply area when a question is there too. */
const intoView = (el: HTMLElement | null) => { el?.scrollIntoView({ block: 'nearest' }); };

const GENERIC_REPLIES = ['Done', 'Not yet', 'Yes', 'No', "I'll do it"];

export function Thread({ next, card, entries, pics = [], drafts, now, onBack, widget, waiting, onReply, onPriority = () => {}, onTag, onIncoming = () => {}, onBring = () => {}, onTripSelect, board, onItem = () => {}, onAddItem = () => {}, onRemoveItem, onDelete, onReopen, onDone, onMove, onVoice, onAttach, onCallNexo, calls = [] }: Props) {
  const [attaching, setAttaching] = useState(false);
  const barRef = useRef<HTMLDivElement>(null);
  const pageRef = useRef<HTMLElement>(null);
  // The reply bar is fixed and changes height (ask block, attach pane, chips), so the page keeps clear of its real height.
  useEffect(() => {
    const bar = barRef.current; const page = pageRef.current;
    if (!bar || !page || typeof ResizeObserver === 'undefined') return;
    const set = () => page.style.setProperty('--reply-h', `${bar.offsetHeight}px`);
    set();
    const ro = new ResizeObserver(set);
    ro.observe(bar);
    return () => ro.disconnect();
  }, []);
  // Progressive disclosure: the date, place and contacts stay in view; the settings he rarely changes sit behind one tap.
  const [details, setDetailsState] = useState(readDetails);
  const setDetails = (v: boolean) => { setDetailsState(v); try { window.localStorage.setItem(DETAILS_KEY, v ? '1' : '0'); } catch { /* storage blocked */ } };
  const bubblesRef = useRef<HTMLOListElement>(null);
  // Which message the thread starts at is settled when the card opens, so nothing folds away while he reads or writes.
  const [unfolded, setUnfolded] = useState(false);
  const firstShown = useRef<string | null>(null);
  if (firstShown.current === null && entries.length > 0) firstShown.current = entries[foldCount(card, entries)]!.id;
  const older = unfolded ? 0 : Math.max(0, Math.min(foldCount(card, entries), entries.findIndex((e) => e.id === firstShown.current)));
  const [drive, setDrive] = useState(driveReady());
  const [busy, setBusy] = useState('');
  const [text, setText] = usePersisted(`reply-${card.id}`);
  const latest = useRef(text);
  latest.current = text;
  // Call Nexo is a plain button, never a toggle (nmxo90hic4u9: "it seems to be a toggle but in fact I just want a
  // button"). One press sends what he typed and Nexo answers in this thread like the live chat; the thread itself
  // shows the progress, so the button never changes its label or look.
  const [clock, setClock] = useState(() => Date.now());
  const pendingCall = calls.some((c) => c.status === 'new' || c.status === 'working');
  useEffect(() => {
    const id = window.setInterval(() => setClock(Date.now()), pendingCall ? 5000 : 30_000);
    return () => window.clearInterval(id);
  }, [pendingCall]);
  const live = liveView(calls, entries, Math.max(clock, now.getTime()), useChangedAt(calls.map((c) => `${c.id}${c.status}${c.note}${c.partial}`).join()));
  const answering = live?.kind === 'thinking';
  const partial = live?.kind === 'thinking' || live?.kind === 'stopped' ? live.partial : undefined;
  const [hint, setHint] = useState('');
  const wait = onCallNexo ? waitView(card, entries, live, clock) : null;
  // Closed cards keep the button (nmxqz4rbsv50): an in-card answer that closes the card must not take away the way
  // to ask it the next question. The press reopens the card when it has something to answer.
  const canCall = !!onCallNexo && (hasResponse(card, entries) || !!text.trim() || !!live);
  const callNexo = () => {
    const t = text.trim();
    if (t) { onCallNexo?.(t, callReopens(card, entries, t)); setText(''); setHint(''); return; }
    if (answering) return;
    if (callWouldAnswer(entries)) { onCallNexo?.('', callReopens(card, entries, '')); setHint(''); return; }
    setHint('Write what you need, then press Call Nexo.');
  };
  // Newest at the bottom while a call is live, as in the chat: his message, the typing bubble, the answer. A press brings
  // him there; after that it is followed only from the end, so nothing moves where he has scrolled up to read.
  const atEnd = useRef(true);
  useEffect(() => {
    const on = () => { atEnd.current = nearEnd(window.scrollY, window.innerHeight, document.documentElement.scrollHeight); };
    window.addEventListener('scroll', on, { passive: true });
    return () => window.removeEventListener('scroll', on);
  }, []);
  const asked = live ? `${calls.length}:${entries.filter((e) => e.by === 'eduardo').length}` : '';
  const askedBefore = useRef('');
  const liveKey = live ? `${live.kind}:${live.kind === 'thinking' ? live.note : ''}:${partial ?? ''}` : '';
  useEffect(() => {
    const pressed = asked !== askedBefore.current;
    askedBefore.current = asked;
    if (!liveKey || (!pressed && !atEnd.current)) return undefined;
    const id = requestAnimationFrame(() => requestAnimationFrame(() => window.scrollTo({ top: document.documentElement.scrollHeight })));
    return () => cancelAnimationFrame(id);
  }, [liveKey, asked, entries.length]);
  useEffect(() => whenHere(() => markSeen(card.id)), [card.id, entries.length]);
  const newest = latestEntry(card, entries);
  // A single message is whole under the title, so the thread below would only repeat it.
  const onlyOne = !!newest && entries.length === 1 && !live;
  const toThread = () => {
    const el = bubblesRef.current;
    if (el) window.scrollTo({ top: Math.max(0, el.getBoundingClientRect().top + window.scrollY - 72), behavior: 'smooth' });
  };
  const mine = drafts.filter((d) => d.linkedNote === card.id);
  const pick = (list: FileList | File[] | null) => {
    const files = Array.from(list ?? []);
    if (files.length === 0 || !onAttach) return;
    setBusy(`Uploading ${files.length} file${files.length > 1 ? 's' : ''}`);
    onAttach(files).then((done) => {
      setBusy('Attached');
      // Each file announces itself on the card once it has arrived (it may be minutes later if Google needs a tap).
      // What he typed goes now, together with the links of any file that has already arrived.
      const links = (done ?? []).map((d) => `${d.name}: ${d.url}`).join('\n');
      // If he went on typing meanwhile, the message is not finished: it stays in the box, and he sends it.
      const same = storedDraft(`reply-${card.id}`, latest.current).trim() === text.trim();
      const typed = same ? text.trim() : '';
      const msg = [typed, links ? `Attached:\n${links}` : ''].filter(Boolean).join('\n\n');
      if (msg) onReply(msg);
      if (typed) setText('');
    }, (e: unknown) => { setBusy(e instanceof Error ? e.message : 'Upload failed'); setDrive(driveReady()); });
  };
  const pasteButton = () => {
    void pasteOnto(readClipboard(), () => latest.current).then(({ files, text: t }) => {
      if (files.length > 0 && onAttach) {
        if (!drive) { setAttaching(true); setBusy('Connect Google Drive, then paste again'); return; }
        pick(files);
      } else if (t !== null) setText(t);
      else setHint('The clipboard is empty or not readable. Long press the box to paste.');
    });
  };
  const onPaste = (e: React.ClipboardEvent) => {
    const files = Array.from(e.clipboardData.files);
    if (files.length === 0 || !onAttach) return;
    e.preventDefault();
    if (!drive) { setAttaching(true); setBusy('Connect Google Drive, then paste again'); return; }
    pick(e.clipboardData.files);
  };
  // Pictures sent from the app are shown under the message that carried their Drive links; any others stay in the block at the top.
  const withThumbs = (card.files ?? []).map((f) => ({ ...f, thumb: pics.find((p) => p.id === f.id)?.thumb ?? f.thumb }));
  const filesIn = (text: string) => withThumbs.filter((f) => f.thumb && f.driveId && text.includes(f.driveId));
  const inChat = new Set(entries.flatMap((e) => filesIn(e.text).map((f) => f.id)));
  // Options under the question: a tap goes through onReply, the same path as a typed reply, and typing stays possible.
  const choices = askChoices(card);
  const said = keyFacts(card).length > 0 ? [] : factsFromLast(card, entries);
  const send = () => {
    const t = text.trim();
    if (!t) return;
    onReply(t);
    setText('');
  };
  return (
    <main className="screen thread" ref={pageRef}>
      <header className="thread-top">
        <button className="icon-btn" aria-label="Back" onClick={onBack}>
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m15 5-7 7 7 7" /></svg>
        </button>
        <span className="kicker">{dueText(card, now)}{cardTags(card).length ? ` · ${cardTags(card).join(' · ')}` : ''}</span>
        {card.status !== 'done' && onDone ? <button type="button" className="done-btn" aria-label={`Mark done: ${card.title ?? card.id}`} onClick={onDone}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5" /></svg>Mark done</button> : null}
      </header>
      <h1 className="thread-title">{card.title ?? card.id}</h1>
      {holidayLine(card, now) ? <p className="row-hol thread-hol">{holidayLine(card, now)}</p> : null}
      {newest ? <Latest key={newest.id} entry={newest} count={entries.length} short={!!card.plan} onThread={toThread} /> : null}
      {widget}
      {card.status === 'done' ? (
        <div className="done-note"><span>Done{card.doneAt ? ` ${stamp(card.doneAt)}` : ''}.</span>{onReopen ? <button className="chip-btn small" onClick={onReopen}>Reopen</button> : null}</div>
      ) : null}
      <ul className="props">
        <KeyFactRows card={card} />
        {said.length > 0 ? <><li className="said-head">From the message</li><FactRows facts={said} /></> : null}
        {onMove && card.status !== 'done' ? (
          <li className="props-more"><button type="button" className="props-toggle" onClick={onMove} aria-label={`${dueText(card, now)}, move to another day`}><Icon d="M4 5h16v15H4zM4 10h16M9 3v4M15 3v4" /><span className="props-sum">{dueText(card, now)}</span><span className="mut props-caret">Move</span></button></li>
        ) : <li><Icon d="M4 5h16v15H4zM4 10h16M9 3v4M15 3v4" /><span>{dueText(card, now)}</span></li>}
        {card.place && !/^anywhere$/i.test(card.place.trim()) ? <li><Icon d="M12 21s7-6 7-11a7 7 0 1 0-14 0c0 5 7 11 7 11zM12 7.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z" />{placeLabel(card) && onMap(card.place) ? <a href={placeUrl(card.place)} target="_blank" rel="noreferrer">{card.place} <span className="mut">open in Maps</span></a> : <span>{card.place}</span>}</li> : null}
        {(() => { const cs = cardContacts(card, entries).filter((c) => !said.some((f) => f.value === c.text)); return cs.length ? <li className="props-contacts"><Icon d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" /><ContactChips items={cs} files={card.files} /></li> : null; })()}
        {calendarLabel(card) ? <li><Icon d="M4 5h16v15H4zM4 10h16M9 3v4M15 3v4M9 15l2 2 4-4" /><span>{calendarLabel(card)}</span></li> : null}
        <li className="props-more">
          <button type="button" className="props-toggle" aria-expanded={details} aria-controls="props-details" onClick={() => setDetails(!details)}>
            <Icon d="M5 3v18M5 4h12l-2 4 2 4H5" />
            <span className="props-sum">{card.status === 'done' ? 'Closed' : `${card.for === 'you' ? 'Waiting on you' : 'With Nexo'} · ${priorityLabel(card)}`}{mine.length > 0 ? ` · ${mine.length} draft${mine.length > 1 ? 's' : ''}` : ''}</span>
            <span className="mut props-caret">{details ? 'Less' : 'More'}</span>
          </button>
        </li>
        {details ? <>
          {cardTags(card).length ? <li id="props-details"><Icon d="M4 4h8l8 8-8 8-8-8zM8.5 8.5h.01" /><TagRow card={card} onTag={onTag} /></li> : null}
          <li {...(cardTags(card).length ? {} : { id: 'props-details' })}><Icon d="M5 3v18M5 4h12l-2 4 2 4H5" /><button className="prio-btn" onClick={onPriority} aria-label={`Priority ${priorityLabel(card)}, tap to change`}>{priorityLabel(card)} <span className="mut">tap to change</span></button></li>
          <li><Icon d="M18 8a6 6 0 0 0-12 0c0 7-3 8-3 8h18s-3-1-3-8M10.3 20a2 2 0 0 0 3.4 0" /><button className="prio-btn" onClick={() => onIncoming(card.incoming === undefined ? true : card.incoming ? false : null)} aria-label={`Alert 15 min before: ${incomingState(card)}, tap to change`}>Alert 15 min before <span className="mut">{incomingState(card)}</span></button></li>
          <li><Icon d="M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z" /><span>{card.for === 'you' ? 'Waiting on you' : 'With Nexo'}</span></li>
          {card.status !== 'done' ? <li><Icon d="M5 5h6v6H5zM5 15h6v4H5zM14 7h6M14 17h6" /><a href={`#/plans/add/${encodeURIComponent(card.id)}`}>Add to a plan</a></li> : null}
          {mine.length > 0 ? <li><Icon d="M3 6h18v12H3zM4 8l8 6 8-6" /><span>{mine.length} draft{mine.length > 1 ? 's' : ''}</span></li> : null}
        </> : null}
      </ul>

      {(() => {
        const shown = withThumbs.filter((f) => f.thumb && !inChat.has(f.id));
        return shown.length > 0 ? (
          <section className="pics" aria-label="Attachments">
            {shown.map((f) => (
              <figure key={f.id}>
                <a href={f.thumb} target="_blank" rel="noreferrer"><img src={f.thumb} alt={f.name ?? 'Attachment'} /></a>
                <figcaption>{f.name ?? 'Attachment'}</figcaption>
              </figure>
            ))}
          </section>
        ) : null;
      })()}
      {(() => {
        const plain = withThumbs.filter((f) => !f.thumb);
        return plain.length > 0 ? (
          <div className="att-chips" aria-label="Files">
            {plain.map((f) => {
              const size = f.size ? (f.size >= 1048576 ? `${(f.size / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(f.size / 1024))} KB`) : '';
              const sub = [size, f.viewUrl ? 'Drive' : ''].filter(Boolean).join(' · ');
              const body = <><b>{f.name ?? 'File'}</b>{sub ? <small>{sub}</small> : null}</>;
              return f.viewUrl ? <a key={f.id} className="att-chip" href={f.viewUrl} target="_blank" rel="noreferrer">{body}</a> : <span key={f.id} className="att-chip">{body}</span>;
            })}
          </div>
        ) : null;
      })()}
      {card.plan ? <Depart card={card} now={now} /> : null}
      {card.plan ? <TripTicket plan={card.plan} due={card.due} id={card.id} cards={card.status === 'done' ? [] : board} {...(onTripSelect ? { onSelect: onTripSelect } : {})} /> : null}
      <div className="cl-wrap"><Checklists card={card} onBring={onBring} onItem={onItem} onAdd={onAddItem} onRemove={onRemoveItem} /></div>
      <TripWalk card={card} now={now} />

      <ol className="bubbles" ref={bubblesRef}>
        {older > 0 ? <li className="older"><button type="button" className="chip-btn" onClick={() => setUnfolded(true)}>{older} earlier messages</button></li> : null}
        {(onlyOne && filesIn(entries[0]!.text).length === 0 ? [] : entries.slice(older)).map((e) => {
          const you = e.by === 'eduardo';
          return (
            <li key={e.id} className={`bubble-wrap ${you ? 'you' : 'nexo'}`}>
              <span className="who">{you ? 'YOU' : 'NEXO'} · <span className="mono">{stamp(e.ts)}</span></span>
              <div className="bubble"><Linkified text={e.text} /></div>
              {/* "add tags to messages ... so I know more about what tools you're using" (nmxqzrxapat7, 2026-12-17). */}
              {!you && Array.isArray(e.tools) && e.tools.length ? <span className="tool-tags" aria-label="Tools used">{e.tools.map((t) => <span key={t} className="tool-tag">{t}</span>)}</span> : null}
              {filesIn(e.text).map((f) => (
                <a key={f.id} className="chat-pic" href={f.viewUrl ?? f.thumb} target="_blank" rel="noreferrer"><img src={f.thumb} alt={f.name ?? 'Attachment'} /></a>
              ))}
            </li>
          );
        })}
        {wait ? (
          <li className="wait-line" role="status">
            <span>{wait.late ? 'Not answered yet' : `Usually answered by ${wait.at}`}</span>
            {hasResponse(card, entries) ? <button type="button" className="chip-btn small" onClick={() => onCallNexo?.('', false)}>Answer now</button> : null}
          </li>
        ) : null}
        {partial ? <Writing text={partial} stopped={live?.kind === 'stopped'} /> : null}
        {live?.kind === 'thinking' ? (
          <li className="bubble-wrap nexo" role="status" aria-label="Nexo is answering">
            {partial ? null : <div className="bubble typing" aria-hidden="true"><i /><i /><i /></div>}
            <span className="who">{live.note}</span>
          </li>
        ) : null}
        {live?.kind === 'reply' ? (
          <li className="bubble-wrap nexo">
            <span className="who">NEXO · <span className="mono">now</span></span>
            <div className="bubble"><Linkified text={live.text} /></div>
          </li>
        ) : null}
        {live?.kind === 'unreached' ? <li className="chat-error" role="status">{offText('unreached')}</li> : null}
        {live?.kind === 'stopped' ? (
          <li className="chat-error" role="status">{offText('stopped')} <button type="button" className="chip-btn small" onClick={() => onCallNexo?.('', callReopens(card, entries, ''))}>Try again</button></li>
        ) : null}
        {live?.kind === 'error' ? (
          <li className="chat-error" role="status">{live.text} <button type="button" className="chip-btn small" onClick={() => onCallNexo?.('', callReopens(card, entries, ''))}>Try again</button></li>
        ) : null}
      </ol>
      {/* nmxwrxndo7mg: the open drafts' current text inside the thread, so each revision shows here as it lands. */}
      {liveDrafts(drafts, card.id).map((d) => (
        <section key={`live-${d.id}`} className="live-draft" aria-label={`Current draft: ${d.subject ?? d.topic ?? 'reply'}`}>
          <span className="who">DRAFT{d.to?.length ? ` TO ${d.to.join(', ')}` : d.contact ? ` · ${d.contact}` : ''} · <span className="mono">{draftChangedAt(d) ? `updated ${stamp(draftChangedAt(d))}` : 'current'}</span></span>
          {d.subject ? <b className="live-draft-subject">{d.subject}</b> : null}
          {d.status === 'needs-info' && d.need ? <p className="live-draft-need">Needs: {d.need}</p> : null}
          {d.text ? <div className="live-draft-text"><Linkified text={d.text} /></div> : null}
          {d.revise ? <p className="mut live-draft-need">Rewrite asked, the new text appears here when it lands.</p> : null}
        </section>
      ))}
      {/* nmwx0050fst8: one clickable link per draft, opening the Drafts tab scrolled to that draft. */}
      {mine.map((d) => (
        <a key={d.id} className="draft-link" href="#/drafts"
          onClick={() => { window.setTimeout(() => document.getElementById(`draft-${d.id}`)?.scrollIntoView({ block: 'start' }), 120); }}>
          Open draft: {draftName(d)}{d.status === 'sent' ? ' (sent)' : d.status === 'needs-info' ? ' (needs info)' : ''}
        </a>
      ))}

      {next ? <button type="button" className="next-card" onClick={next.go}><small>Next</small><span>{next.title}</span><i aria-hidden="true">›</i></button> : null}
      {onDelete ? <div className="thread-foot"><ConfirmButton label="Delete card" armedLabel="Tap again to delete" className="chip-btn small" onConfirm={onDelete} /></div> : null}

      <div className="reply-bar" ref={barRef}>
        <div className="reply-upper">
        {card.ask && card.status !== 'done' ? (
          <aside className="ask-block" aria-label="What Nexo needs from you">
            <AskText text={card.ask} />
            <AskOptions card={card} onSend={onReply} />
          </aside>
        ) : null}
        {hint ? <p className="call-hint" role="status">{hint}</p> : null}
        {attaching && onAttach ? (
          <section className="join-pane" aria-label="Attach a photo or file" ref={intoView}>
            {drive ? (
              <>
                <label className="chip-btn">Take a photo<input type="file" accept="image/*" capture="environment" hidden onChange={(e) => { pick(e.target.files); e.target.value = ''; }} /></label>
                <label className="chip-btn">Choose photos or files<input type="file" accept="image/*,application/pdf" multiple hidden onChange={(e) => { pick(e.target.files); e.target.value = ''; }} /></label>
              </>
            ) : (
              <button className="act-ink" onClick={() => { setBusy('Opening Google'); connectDrive().then(() => { setDrive(true); setBusy(''); }, (e: unknown) => setBusy(e instanceof Error ? e.message : 'Could not connect')); }}>Connect Google Drive</button>
            )}
            {busy ? <p className="mut" role="status">{busy}</p> : <p className="mut">Files go to the Nexo attachments folder in your Drive.</p>}
          </section>
        ) : null}
        {choices || card.status === 'done' ? null : <div className="qchips" role="group" aria-label="Quick replies">
          {/* The same context-based options as the list row (suggest.ts); the generic five only when there are none. */}
          {(() => { const qs = suggestedReplies(card); return qs.length > 0 ? qs : GENERIC_REPLIES; })().map((q, _i, qs) => (
            <button key={q} type="button" className="qchip" onClick={() => setText(withChip(text, q, qs))}>{q}</button>
          ))}
        </div>}
        </div>
        {waiting}
        <form className="reply-form compact" onSubmit={(e) => { e.preventDefault(); send(); }}>
          <label className="sr" htmlFor="reply">Reply to this card</label>
          <div className="reply-field">
            <textarea id="reply" className="reply-input chat-ta" rows={1} enterKeyHint="enter" autoComplete="off" placeholder="Reply" onPaste={onPaste} value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => onEnterSend(e, send)} />
            {/* Paste leaves once he types: the field takes a long-press paste, and the text needs the width. */}
            {text ? null : <button type="button" className="field-btn" aria-label="Paste" title="Paste" onClick={pasteButton}>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="8" y="3" width="8" height="4" rx="1" /><path d="M16 5h2a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h2" /></svg></button>}
            {text || !onVoice ? null : <button type="button" className="field-btn" aria-label="Reply by voice" title="Reply by voice" onClick={onVoice}>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3" /></svg></button>}
            {onAttach ? <button type="button" className="field-btn" aria-label="Attach a photo or file" title="Attach" aria-expanded={attaching} onClick={() => setAttaching((a) => !a)}>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m21 11.5-8.6 8.6a5 5 0 0 1-7.1-7.1l8.6-8.6a3.4 3.4 0 0 1 4.8 4.8l-8.6 8.6a1.7 1.7 0 0 1-2.4-2.4l7.9-7.9" /></svg></button> : null}
          </div>
          {/* nmxo8jcx7ri5 put Call Nexo here, once he has answered on the card; nmxo90hic4u9 made it a live answer.
              With nothing typed it takes the place of Send, which would do nothing; with text both are there. */}
          {canCall ? <button className={`call-nexo${text.trim() ? ' icon' : ''}`} type="button" aria-label="Call Nexo" title="Call Nexo" disabled={answering && !text.trim()} onClick={callNexo}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 8-3 8h18s-3-1-3-8M10.3 20a2 2 0 0 0 3.4 0" /></svg>{text.trim() ? null : <span className="call-word">Call Nexo</span>}</button> : null}
          {canCall && !text.trim() ? null : <button type="submit" className="send small" aria-label="Send reply" disabled={!text.trim()}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
          </button>}
        </form>
      </div>
    </main>
  );
}

/** Whether a text cut by CSS has more to show, and whether he opened it. */
function useClamp<T extends HTMLElement>(text: string) {
  const ref = useRef<T | null>(null);
  const [open, setOpen] = useState(false);
  const [long, setLong] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || open) return undefined;
    const check = () => setLong(el.scrollHeight > el.clientHeight + 2);
    check();
    window.addEventListener('resize', check);
    return () => window.removeEventListener('resize', check);
  }, [text, open]);
  return { ref, open, setOpen, long };
}

/** What Nexo asks, in two lines; the rest one tap away when it is longer. */
function AskText({ text }: { text: string }) {
  const { ref, open, setOpen, long } = useClamp<HTMLParagraphElement>(text);
  return (
    <div className={`ask-text${open ? ' open' : ''}`}>
      <p ref={ref}><b>Nexo asks</b> <Linkified text={text} /></p>
      {long || open ? <button type="button" className="ask-more" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Less' : 'More'}</button> : null}
    </div>
  );
}

/** The newest message under the title, cut to a few lines with the rest one tap away, so a card opens on what was said last. */
function Latest({ entry, count, short, onThread }: { entry: Entry; count: number; short: boolean; onThread: () => void }) {
  const you = entry.by === 'eduardo';
  const { ref, open, setOpen, long } = useClamp<HTMLDivElement>(entry.text);
  return (
    <section className={`latest${you ? ' you' : ''}${short ? ' short' : ''}`} aria-label="Latest message">
      <span className="who">{you ? 'YOU' : 'NEXO'} · <span className="mono">{stamp(entry.ts)}</span></span>
      <div ref={ref} className={`latest-text${open ? ' open' : ''}`}><Linkified text={entry.text} /></div>
      {!you && count === 1 && Array.isArray(entry.tools) && entry.tools.length ? <span className="tool-tags" aria-label="Tools used">{entry.tools.map((t) => <span key={t} className="tool-tag">{t}</span>)}</span> : null}
      {long || open || count > 1 ? (
        <div className="latest-foot">
          {long || open ? <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Less' : 'More'}</button> : null}
          {count > 1 ? <button type="button" className="mut" onClick={onThread}>All {count} messages</button> : null}
        </div>
      ) : null}
    </section>
  );
}

import type React from 'react';
import { onEnterSend } from './enterkey';
import { Sheet } from './ui/Sheet';
import { useEffect, useMemo, useRef, useState } from 'react';
import { connectDrive, driveReady, warmDrive } from './drive';
import { addPicked, removePicked } from './addfiles';
import { usePersisted } from './persist';
import { AddChips } from './AddChips';
import { clashes, compose, knownPlaces, turnOff, type Hand, type NewCard } from './addmodel';
import type { Token } from './parse';
import type { Card } from './types';
import { checklistLines } from './checklistlines';
import { readClipboard } from './clipboard';
import { pasteOnto } from './typed';
import { MicButton } from './voice/MicButton';
import type { Take } from './voice/recorder';
import type { VoiceSet } from './voice/store';
import { takeOut, useVoice } from './voice/useVoice';
import { VoiceBox } from './voice/VoiceBox';

interface Props {
  onAdd: (card: NewCard, files: File[], lines: string[], callNow: boolean) => void;
  /** His open cards, for the places on them and to say when the new card would clash. */
  cards?: Card[];
  /** Preview only: files already chosen. */
  initialFiles?: File[];
  /** Text shared in from another app, put in the box when nothing is half-typed. */
  initialText?: string;
  /** The day it was opened on, in Upcoming. A day typed in the text wins over it. */
  day?: string | undefined;
  onClose: () => void;
  /** A voice note from the round button, with what was already set here. */
  onVoice?: (take: Take, set: VoiceSet) => void;
  /** Correcting what was heard in a voice note, in place of a new card. */
  fix?: { text: string; hand?: Hand } | undefined;
}

/** The typed text with every recognised piece marked, drawn behind a transparent textarea. */
function Mirror({ text, tokens }: { text: string; tokens: Token[] }) {
  const out: (string | React.JSX.Element)[] = [];
  let at = 0;
  tokens.forEach((k, i) => {
    out.push(text.slice(at, k.start));
    out.push(<mark key={i} className={`m-${k.kind}`}>{text.slice(k.start, k.end)}</mark>);
    at = k.end;
  });
  out.push(text.slice(at) + '​');
  return <div className="mirror" aria-hidden="true">{out}</div>;
}

const NONE: Card[] = [];

export function AddSheet({ onAdd, onClose, initialFiles = [], initialText = '', day, cards = NONE, onVoice, fix }: Props) {
  const [text, setText] = usePersisted(fix ? 'voice-fix' : 'add');
  const latest = useRef(text);
  latest.current = text;
  const { rec, state: voice } = useVoice();
  const [held, setHeld] = useState({ held: false, letGo: false });
  useEffect(() => { if (fix) setText(fix.text); else if (initialText && text.trim() !== initialText.trim()) setText(text.trim() ? `${text.trimEnd()}\n${initialText}` : initialText); // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // A card he types or shares in is usually something to know or do later, so it starts at Soon: 'high' put every
  // shared file in the Urgent band (his words, 2026-11-19, nmwmutysss6t).
  const [hand, setHand] = useState<Hand>(fix?.hand ?? {});
  /** Pieces he turned off, so they stay words. */
  const [off, setOff] = useState<string[]>([]);
  const [files, setFiles] = useState<File[]>(initialFiles);
  const [drive, setDrive] = useState(driveReady());
  const [msg, setMsg] = useState('');
  const [list, setList] = usePersisted('add-list');
  const [listOn, setListOn] = useState(!!list);
  const urls = useMemo(() => files.map((f) => (f.type.startsWith('image/') ? URL.createObjectURL(f) : '')), [files]);
  useEffect(() => () => urls.forEach((u) => { if (u) URL.revokeObjectURL(u); }), [urls]);
  const pick = (list: FileList | File[] | null) => {
    const more = Array.from(list ?? []);
    if (more.length > 0) setFiles((cur) => addPicked(cur, more));
  };
  const onPaste = (e: React.ClipboardEvent) => {
    const pasted = Array.from(e.clipboardData.files);
    if (pasted.length === 0) return;
    e.preventDefault();
    pick(pasted);
    if (!drive) setMsg('Connect Google Drive to upload these');
  };
  const type = (v: string) => { setText(v); if (!v.trim()) setOff([]); };
  const now = new Date();
  const places = useMemo(() => knownPlaces(cards), [cards]);
  const { card, parsed } = compose({ text, now, hand, off, places, day });
  const clash = useMemo(() => clashes(card, cards, new Date()), [card.due, card.dueEnd, card.place, cards]); // eslint-disable-line react-hooks/exhaustive-deps
  const submit = (callNow = false) => {
    // A photo alone is a card: Nexo retitles it after reading the picture.
    const title = card.title || (files.length > 0 ? 'Photo' : '');
    if (!title) return;
    // A stale Drive token is renewed here, inside the tap, because a popup opened later would be blocked.
    if (files.length > 0) warmDrive();
    // The text is spent once the card exists, so it must not come back the next time the sheet opens.
    setText('');
    setList('');
    onAdd({ ...card, title, text: card.text || title }, files, listOn ? checklistLines(list) : [], callNow && card.who === 'nexo');
    onClose();
  };
  const talking = voice.at !== 'idle';
  const sendVoice = () => { void takeOut(rec).then((t) => { if (t && onVoice) { onVoice(t, { day, hand, places }); onClose(); } }); };
  return (
    <Sheet label={fix ? 'Correct the voice note' : 'Add a task'} onClose={onClose}>
      <form className="sheet qa-sheet"
        onSubmit={(e) => { e.preventDefault(); submit(); }}>
        {talking ? <VoiceBox rec={rec} state={voice} {...held} onDone={() => {}} /> : <>
        <div className="field">
          <Mirror text={text} tokens={parsed.tokens} />
          <label className="sr" htmlFor="add-text">New task</label>
          <textarea id="add-text" className="add-input" autoFocus rows={1} placeholder="What needs doing? Try “call the office tomorrow 3 to 4pm”"
            value={text} onChange={(e) => type(e.target.value)} onPaste={onPaste} enterKeyHint="enter" onKeyDown={(e) => onEnterSend(e, () => submit())} />
        </div>
        <AddChips text={text} parsed={parsed} card={card} hand={hand} off={off} now={now} day={day} places={places} onHand={setHand} onOff={setOff} />
        {clash.length > 0 ? <ul className="qa-clash" role="status">{clash.slice(0, 3).map((c) => <li key={c}>{c}</li>)}</ul> : null}
        {listOn && !fix ? (
          <div className="add-list">
            <label className="sr" htmlFor="add-list">Checklist, one item per line</label>
            <textarea id="add-list" className="relay-answer" rows={3} placeholder="Checklist, one item per line" value={list} onChange={(e) => setList(e.target.value)} />
          </div>
        ) : null}
        {files.length > 0 ? (
          <ul className="add-files" aria-label="Chosen files">
            {files.map((f, i) => (
              <li key={`${f.name}-${f.size}-${i}`}>
                {urls[i] ? <img src={urls[i]} alt={f.name} /> : <span className="rc-file">{f.name}</span>}
                <button type="button" className="rm" aria-label={`Remove ${f.name}`} onClick={() => setFiles((cur) => removePicked(cur, i))}>×</button>
              </li>
            ))}
          </ul>
        ) : null}
        {fix ? null : <div className="draft-more">
          <button type="button" className="chip-btn small" onClick={() => { void pasteOnto(readClipboard(), () => latest.current, ' ').then(({ files: fs, text: t }) => { if (fs.length) { pick(fs); if (!drive) setMsg('Connect Google Drive to upload these'); } else if (t !== null) setText(t); else setMsg('The clipboard is empty or not readable'); }); }}>Paste</button>
          <button type="button" className="chip-btn small" aria-pressed={listOn} onClick={() => setListOn(!listOn)}>Checklist</button>
          {drive ? (
            <>
              <label className="chip-btn small">Take a photo<input type="file" accept="image/*" capture="environment" hidden onChange={(e) => { pick(e.target.files); e.target.value = ''; }} /></label>
              <label className="chip-btn small">Choose photos or files<input type="file" accept="image/*,application/pdf" multiple hidden onChange={(e) => { pick(e.target.files); e.target.value = ''; }} /></label>
            </>
          ) : (
            <button type="button" className="chip-btn small" onClick={() => { setMsg('Opening Google'); connectDrive().then(() => { setDrive(true); setMsg(''); }, (err: unknown) => setMsg(err instanceof Error ? err.message : 'Could not connect')); }}>Connect Google Drive</button>
          )}
        </div>}
        {msg ? <p className="mut" role="status">{msg}</p> : null}
        </>}
        <div className={`sheet-foot ${talking ? 'vx-foot' : ''}`}>
          {talking ? null : <>
          <button type="button" className="chip-btn" onClick={() => { setHand({ ...hand, who: card.who === 'you' ? 'nexo' : 'you' }); if (parsed.who) setOff(turnOff(['who'], text, parsed, off)); }}>
            For {card.who === 'you' ? 'me' : 'Nexo'}
          </button>
          {card.who === 'nexo' && !fix && (text.trim() || files.length > 0) ? <button type="button" className="chip-btn call-now" disabled={!card.title && files.length === 0} onClick={() => submit(true)}>Add and call Nexo</button> : null}
          </>}
          {/* Nothing typed yet: the round button is the microphone, and it stays while he speaks. */}
          {onVoice && !fix && (talking || (!text.trim() && files.length === 0)) ? (voice.at === 'problem' ? null : <MicButton rec={rec} state={voice} onSend={sendVoice} onHold={(h, letGo) => setHeld({ held: h, letGo })} />) : <button type="submit" className="send" aria-label={fix ? 'Save the correction' : 'Add task'} disabled={!card.title && files.length === 0}>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 19V5M5 12l7-7 7 7" /></svg>
          </button>}
        </div>
      </form>
    </Sheet>
  );
}

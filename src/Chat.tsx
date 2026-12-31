import { useEffect, useRef, useState, type ReactNode } from 'react';
import { CHAT_SUGGESTIONS, chatNote, chatPartial, chatState, filesFit, incomingFiles, nearEnd, outgoing, type ChatFile, type ChatMsg } from './chatlogic';
import { readClipboard } from './clipboard';
import { makeThumb } from './drive';
import { isDesktop, onEnterSend } from './enterkey';
import { Linkified } from './Linkified';
import { usePersisted } from './persist';
import { stamp } from './stamp';
import { pasteOnto } from './typed';
import { useChangedAt, useClock } from './useAlive';
import { offText, Writing } from './Writing';

interface Props {
  /** What waits for him in the Web tab, shown over the message box. */
  waiting?: ReactNode;
  msgs: ChatMsg[];
  /** In a window of its own: the cursor is ready, and Back closes the window. */
  quick?: boolean;
  onBack: () => void;
  onSend: (text: string, files: ChatFile[]) => void;
}

const dataUrl = (f: File) => new Promise<string>((done, fail) => {
  const r = new FileReader();
  r.onload = () => done(String(r.result));
  r.onerror = () => fail(r.error);
  r.readAsDataURL(f);
});

/** Photos are shrunk to fit in the message; anything else goes as it is. */
async function toChatFile(f: File): Promise<ChatFile> {
  const small = await makeThumb(f, 1600);
  return small
    ? { name: f.name.replace(/\.\w+$/, '') + '.jpg', type: 'image/jpeg', data: small }
    : { name: f.name, type: f.type || 'application/octet-stream', data: await dataUrl(f) };
}

export function Chat({ msgs, waiting, quick = false, onBack, onSend }: Props) {
  const [text, setText] = usePersisted('chat-draft');
  const barRef = useRef<HTMLDivElement>(null);
  const pageRef = useRef<HTMLElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const note = chatNote(msgs);
  const partial = chatPartial(msgs);
  const last = msgs[msgs.length - 1];
  const state = chatState(msgs, useClock(last?.by === 'you' && last.status !== 'done'), useChangedAt(last ? `${last.id}|${note}|${partial}` : ''));
  const [files, setFiles] = useState<ChatFile[]>([]);
  const [fileError, setFileError] = useState('');

  // The reply bar is fixed, so the page keeps clear of its real height. Whatever then changes the room (the bar growing
  // as he types, the keyboard, a late picture, the sign-in strip) keeps the end in view, unless he has scrolled up.
  const pinned = useRef(true);
  useEffect(() => {
    const bar = barRef.current; const page = pageRef.current;
    if (!bar || !page) return undefined;
    const toEnd = () => window.scrollTo({ top: document.documentElement.scrollHeight });
    const keep = () => { if (pinned.current) toEnd(); };
    const onScroll = () => { pinned.current = nearEnd(window.scrollY, window.innerHeight, document.documentElement.scrollHeight); };
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', keep);
    window.visualViewport?.addEventListener('resize', keep);
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => { page.style.setProperty('--reply-h', `${bar.offsetHeight}px`); keep(); });
    ro?.observe(bar);
    ro?.observe(page);
    return () => {
      ro?.disconnect();
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', keep);
      window.visualViewport?.removeEventListener('resize', keep);
    };
  }, []);

  // Newest at the bottom: on open, and on a message of his. What Nexo writes is followed from the end, and leaves the
  // page alone where he has scrolled up to read. The newest id, not the count: only the last 80 messages are kept, so in
  // a long chat the count stays the same when one arrives.
  const lastId = last?.id;
  const mine = last?.by === 'you';
  useEffect(() => {
    if (mine) pinned.current = true;
    if (!pinned.current) return undefined;
    const id = requestAnimationFrame(() => requestAnimationFrame(() => window.scrollTo({ top: document.documentElement.scrollHeight })));
    return () => cancelAnimationFrame(id);
  }, [lastId, mine]);

  useEffect(() => { if (quick) inputRef.current?.focus(); }, [quick]);

  // Read through refs: two pastes in a row must both stay, and the first may still be shrinking.
  const filesRef = useRef(files);
  filesRef.current = files;
  const textRef = useRef(text);
  textRef.current = text;
  /** Files being read and shrunk. Send pressed meanwhile waits for them, or the message would leave without its photo. */
  const reading = useRef(0);
  const [toSend, setToSend] = useState(false);
  const send = () => {
    if (reading.current > 0) { setToSend(true); return; }
    const t = outgoing(textRef.current);
    if (!t && filesRef.current.length === 0) return;
    onSend(t ?? '', filesRef.current);
    filesRef.current = [];
    setText('');
    setFiles([]);
    setFileError('');
  };
  const sendRef = useRef(send);
  sendRef.current = send;
  const goes = useRef(toSend);
  goes.current = toSend;

  const pick = async (chosen: File[]) => {
    if (chosen.length === 0) return;
    reading.current += 1;
    let ok = false;
    try {
      const added = await Promise.all(chosen.map(toChatFile));
      const next = [...filesRef.current, ...added];
      if (filesFit(next)) {
        filesRef.current = next;
        setFiles(next);
        setFileError('');
        ok = true;
      } else setFileError('Too large for the chat. Attach it to a card instead.');
    } catch { setFileError('That file could not be read.'); }
    reading.current -= 1;
    // A file that failed keeps the message in the box, so he sees why before it goes.
    if (!ok) { goes.current = false; setToSend(false); } else if (goes.current && reading.current === 0) { setToSend(false); sendRef.current(); }
  };

  const onPaste = (e: React.ClipboardEvent) => {
    const got = incomingFiles(e.clipboardData);
    if (got.length === 0) return;
    e.preventDefault();
    void pick(got);
  };

  // A phone keyboard gives a plain text box no paste for pictures, so a touch screen gets a button that reads the clipboard.
  const canRead = !isDesktop() && typeof navigator !== 'undefined' && !!navigator.clipboard?.read;
  const pasteButton = () => {
    void pasteOnto(readClipboard(), () => textRef.current).then(({ files: got, text: t }) => {
      if (got.length > 0) void pick(got);
      else if (t !== null) setText(t);
      else setFileError('The clipboard is empty or could not be read.');
    });
  };

  // A file dropped anywhere in the window is attached; without this the browser would leave the app to open it.
  const pickRef = useRef(pick);
  pickRef.current = pick;
  useEffect(() => {
    const hasFiles = (e: DragEvent) => !!e.dataTransfer && Array.from(e.dataTransfer.types).includes('Files');
    const over = (e: DragEvent) => { if (hasFiles(e)) e.preventDefault(); };
    const drop = (e: DragEvent) => { if (!hasFiles(e)) return; e.preventDefault(); void pickRef.current(incomingFiles(e.dataTransfer)); };
    window.addEventListener('dragover', over);
    window.addEventListener('drop', drop);
    return () => { window.removeEventListener('dragover', over); window.removeEventListener('drop', drop); };
  }, []);

  return (
    <main className="screen chat" ref={pageRef}>
      <header className="thread-top">
        <button className="icon-btn" aria-label={quick ? 'Close' : 'Back'} onClick={onBack}>
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={quick ? 'M6 6l12 12M18 6 6 18' : 'm15 5-7 7 7 7'} /></svg>
        </button>
        <h1 className="chat-title">{quick ? 'Ask Nexo' : 'Live chat'}</h1>
        {quick ? <span className="chat-keys">Enter sends, Esc closes</span> : null}
      </header>

      {msgs.length === 0 ? (
        <p className="chat-empty">Ask about your day, or tell Nexo to add or change a card.</p>
      ) : (
        <ol className="bubbles chat-list">
          {msgs.map((m) => {
            const you = m.by === 'you';
            return (
              <li key={m.id} className={`bubble-wrap ${you ? 'you' : 'nexo'}`}>
                <span className="who">{you ? 'YOU' : 'NEXO'} · <span className="mono">{stamp(m.ts)}</span></span>
                {m.text ? <div className="bubble"><Linkified text={m.text} /></div> : null}
                {m.files?.map((f, i) => (f.type.startsWith('image/')
                  ? <span key={i} className="chat-pic"><img src={f.data} alt={f.name} /></span>
                  : <span key={i} className="did-chip">{f.name}</span>))}
                {!you && m.did && m.did.length > 0 ? (
                  <ul className="did" aria-label="What Nexo did">
                    {m.did.map((d, i) => <li key={i} className="did-chip">{d}</li>)}
                  </ul>
                ) : null}
              </li>
            );
          })}
          {partial ? <Writing text={partial} stopped={state === 'stopped'} /> : null}
          {state === 'thinking' ? (
            <li className="bubble-wrap nexo" role="status" aria-label="Nexo is thinking">
              {partial ? null : <div className="bubble typing" aria-hidden="true"><i /><i /><i /></div>}
              {note ? <span className="who">{note}</span> : null}
            </li>
          ) : null}
          {state === 'unreached' || state === 'stopped' ? <li className="chat-error" role="status">{offText(state)}</li> : null}
          {state === 'error' ? <li className="chat-error" role="status">Nexo did not answer, try again</li> : null}
        </ol>
      )}

      <div className="reply-bar" ref={barRef}>
        {msgs.length === 0 ? (
          <div className="qchips" role="group" aria-label="Suggestions">
            {CHAT_SUGGESTIONS.map((q) => (
              <button key={q} type="button" className="qchip" onClick={() => { setText(q); inputRef.current?.focus(); }}>{q.trim()}</button>
            ))}
          </div>
        ) : null}
        {files.length > 0 ? (
          <div className="qchips" role="group" aria-label="Attached files">
            {files.map((f, i) => (
              <button key={i} type="button" className="qchip" aria-label={`Remove ${f.name}`} onClick={() => setFiles(files.filter((_, j) => j !== i))}>{f.name} ✕</button>
            ))}
          </div>
        ) : null}
        {toSend ? <p className="mut" role="status">Adding the file, then it is sent</p> : null}
        {fileError ? <p className="chat-error" role="alert">{fileError}</p> : null}
        {waiting}
        <form className="reply-form" onSubmit={(e) => { e.preventDefault(); send(); }}>
          <label className="icon-btn chat-attach" aria-label="Attach photos or files">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m21 11-8.5 8.5a5 5 0 0 1-7-7L14 4a3.3 3.3 0 0 1 4.700 4.700l-8.500 8.500a1.700 1.700 0 0 1-2.400-2.400L15.500 7" /></svg>
            <input type="file" multiple hidden onChange={(e) => { void pick(Array.from(e.target.files ?? [])); e.target.value = ''; }} />
          </label>
          {canRead ? (
            <button type="button" className="icon-btn chat-attach" aria-label="Paste" title="Paste" onClick={pasteButton}>
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="8" y="3" width="8" height="4" rx="1" /><path d="M16 5h2a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h2" /></svg>
            </button>
          ) : null}
          <label className="sr" htmlFor="chat-input">Message to Nexo</label>
          <textarea id="chat-input" ref={inputRef} className="reply-input chat-ta" rows={1} placeholder="Message" enterKeyHint="enter" autoComplete="off" value={text} onPaste={onPaste} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => onEnterSend(e, send)} />
          <button type="submit" className="send small" aria-label="Send message" disabled={!text.trim() && files.length === 0}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
          </button>
        </form>
      </div>
    </main>
  );
}

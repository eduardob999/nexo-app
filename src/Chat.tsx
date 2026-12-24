import { onEnterSend } from './enterkey';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { CHAT_SUGGESTIONS, chatNote, chatState, filesFit, outgoing, type ChatFile, type ChatMsg } from './chatlogic';
import { makeThumb } from './drive';
import { Linkified } from './Linkified';
import { usePersisted } from './persist';
import { stamp } from './Thread';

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
  const state = chatState(msgs);
  const note = chatNote(msgs);
  const [files, setFiles] = useState<ChatFile[]>([]);
  const [fileError, setFileError] = useState('');

  // The reply bar is fixed, so the page keeps clear of its real height and the last message is never hidden.
  useEffect(() => {
    const bar = barRef.current; const page = pageRef.current;
    if (!bar || !page || typeof ResizeObserver === 'undefined') return;
    const set = () => page.style.setProperty('--reply-h', `${bar.offsetHeight}px`);
    set();
    const ro = new ResizeObserver(set);
    ro.observe(bar);
    return () => ro.disconnect();
  }, []);


  // Newest at the bottom: on open, on a new message or progress line, and when an attachment makes the bar taller.
  useEffect(() => {
    const id = requestAnimationFrame(() => requestAnimationFrame(() => window.scrollTo({ top: document.documentElement.scrollHeight })));
    return () => cancelAnimationFrame(id);
  }, [msgs.length, state, note, files.length, fileError]);

  useEffect(() => { if (quick) inputRef.current?.focus(); }, [quick]);

  const send = () => {
    const t = outgoing(text);
    if (!t && files.length === 0) return;
    onSend(t ?? '', files);
    setText('');
    setFiles([]);
    setFileError('');
  };

  const pick = async (list: FileList | null) => {
    const chosen = Array.from(list ?? []);
    try {
      const next = [...files, ...await Promise.all(chosen.map(toChatFile))];
      if (!filesFit(next)) { setFileError('Too large for the chat. Attach it to a card instead.'); return; }
      setFiles(next);
      setFileError('');
    } catch { setFileError('That file could not be read.'); }
  };

  return (
    <main className="screen chat" ref={pageRef}>
      <header className="thread-top">
        <button className="icon-btn" aria-label={quick ? 'Close' : 'Back'} onClick={onBack}>
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={quick ? 'M6 6l12 12M18 6 6 18' : 'm15 5-7 7 7 7'} /></svg>
        </button>
        <h1 className="chat-title">{quick ? 'Ask Nexo' : 'Chat with Nexo'}</h1>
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
          {state === 'thinking' ? (
            <li className="bubble-wrap nexo" role="status" aria-label="Nexo is thinking">
              <div className="bubble typing" aria-hidden="true"><i /><i /><i /></div>
              {note ? <span className="who">{note}</span> : null}
            </li>
          ) : null}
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
        {fileError ? <p className="chat-error" role="alert">{fileError}</p> : null}
        {waiting}
        <form className="reply-form" onSubmit={(e) => { e.preventDefault(); send(); }}>
          <label className="icon-btn chat-attach" aria-label="Attach photos or files">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m21 11-8.5 8.5a5 5 0 0 1-7-7L14 4a3.3 3.3 0 0 1 4.700 4.700l-8.500 8.500a1.700 1.700 0 0 1-2.400-2.400L15.500 7" /></svg>
            <input type="file" multiple hidden onChange={(e) => { void pick(e.target.files); e.target.value = ''; }} />
          </label>
          <label className="sr" htmlFor="chat-input">Message to Nexo</label>
          <textarea id="chat-input" ref={inputRef} className="reply-input chat-ta" rows={1} placeholder="Message" enterKeyHint="enter" autoComplete="off" value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => onEnterSend(e, send)} />
          <button type="submit" className="send small" aria-label="Send message" disabled={!text.trim() && files.length === 0}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg>
          </button>
        </form>
      </div>
    </main>
  );
}

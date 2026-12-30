import { useState } from 'react';
import { ASK_SUGGESTIONS, MODES, citationParts, exportText, isRunning, splitAnswer, tookText, waitingNote, type Ask as AskItem, type AskMode, type AskSource } from './asklogic';
import { onEnterSend } from './enterkey';
import { usePersisted } from './persist';
import { withChip } from './typed';

interface Props {
  asks: AskItem[];
  openId?: string;
  onAsk: (question: string, mode: AskMode, parent?: AskItem) => void;
  onOpen: (id: string | undefined) => void;
  onDelete: (id: string) => void;
  flash: (text: string) => void;
}

function Cited({ text, sources }: { text: string; sources: AskSource[] }) {
  return (
    <>
      {citationParts(text).map((p, i) => ('cite' in p
        ? (() => {
            const s = sources.find((x) => x.n === p.cite);
            return s
              ? <a key={i} className="cite" href={s.url} target="_blank" rel="noreferrer" title={s.title || s.site}>{p.cite}</a>
              : <span key={i}>[{p.cite}]</span>;
          })()
        : <span key={i}>{p.text}</span>))}
    </>
  );
}

function Answer({ a, onFollow, onDelete, flash }: { a: AskItem; onFollow: (q: string) => void; onDelete: () => void; flash: (t: string) => void }) {
  const sources = a.sources ?? [];
  const { body, warning } = splitAnswer(a.answer ?? '');
  return (
    <article className="ask-answer">
      <h2 className="ask-q">{a.question}</h2>
      <p className="ask-meta">
        <span className="tagchip">{a.mode}</span>
        {a.papers ? <span className="tagchip">papers</span> : null}
        {sources.length ? <span>{sources.length} sources</span> : null}
        {a.seconds ? <span>{tookText(a.seconds)}</span> : null}
      </p>
      {body.split('\n').map((line, i) => (line.trim()
        ? <p key={i} className={line.startsWith('|') ? 'ask-row mono' : 'ask-p'}><Cited text={line} sources={sources} /></p>
        : null))}
      {warning ? <aside className="ask-warn">{warning}</aside> : null}
      {sources.length ? (
        <details className="ask-sources" open>
          <summary>Sources</summary>
          <ol className="ask-source-list">
            {sources.map((s) => (
              <li key={s.n}>
                <a href={s.url} target="_blank" rel="noreferrer">
                  <span className="ask-source-n">{s.n}</span>
                  <span className="ask-source-title">{s.title || s.site || s.url}</span>
                  <span className="ask-source-site">{s.site}</span>
                </a>
              </li>
            ))}
          </ol>
        </details>
      ) : null}
      {a.followups?.length ? (
        <div className="qchips" role="group" aria-label="Ask next">
          {a.followups.map((q) => <button key={q} type="button" className="qchip" onClick={() => onFollow(q)}>{q}</button>)}
        </div>
      ) : null}
      <div className="row-actions">
        <button type="button" className="chip-btn" onClick={() => { void navigator.clipboard.writeText(exportText(a)).then(() => flash('Copied')).catch(() => flash('Copy failed')); }}>Copy</button>
        <button type="button" className="chip-btn" onClick={onDelete}>Delete</button>
      </div>
    </article>
  );
}

export function Ask({ asks, openId, onAsk, onOpen, onDelete, flash }: Props) {
  const [text, setText] = usePersisted('ask-draft');
  const [mode, setMode] = usePersisted('ask-mode');
  const chosen: AskMode = (MODES.find((m) => m.id === mode)?.id) ?? 'pro';
  const [followOf, setFollowOf] = useState<AskItem | undefined>();
  const current = openId ? asks.find((a) => a.id === openId) : asks[0];
  const running = asks.filter(isRunning);

  const send = () => {
    const q = text.trim();
    if (!q) return;
    onAsk(q, chosen, followOf);
    setText('');
    setFollowOf(undefined);
  };

  return (
    <main className="screen ask">
      <header className="top"><div><span className="kicker">RESEARCH</span><h1>Ask</h1></div></header>

      <div className="ask-box">
        {followOf ? (
          <p className="ask-follow">Following up on: {followOf.question}
            <button type="button" className="chip-btn" onClick={() => setFollowOf(undefined)}>Clear</button>
          </p>
        ) : null}
        <label className="sr" htmlFor="askq">Your question</label>
        <textarea id="askq" className="ask-input" rows={3} placeholder="Ask anything. Nexo searches the web, and papers when the question needs them."
          value={text} onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); send(); } else onEnterSend(e, send); }} />
        <div className="ask-controls">
          <div className="seg" role="group" aria-label="How deep">
            {MODES.map((m) => (
              <button key={m.id} type="button" className={`seg-btn${m.id === chosen ? ' on' : ''}`}
                aria-pressed={m.id === chosen} title={m.hint} onClick={() => setMode(m.id)}>{m.label}</button>
            ))}
          </div>
          <button type="button" className="chip-btn primary" disabled={!text.trim()} onClick={send}>Search</button>
        </div>
        <p className="ask-hint">{MODES.find((m) => m.id === chosen)?.hint}</p>
      </div>

      {running.map((a) => (
        <p key={a.id} className="ask-working" role="status">
          <span className="spinner" aria-hidden="true" /> {a.question} <span className="mut">{waitingNote(a)}</span>
        </p>
      ))}

      {asks.length === 0 ? (
        <div className="qchips" role="group" aria-label="Suggestions">
          {ASK_SUGGESTIONS.map((q) => <button key={q} type="button" className="qchip" onClick={() => setText(q)}>{q}</button>)}
        </div>
      ) : null}

      {current?.status === 'error' ? <p className="ask-warn" role="status">That search failed: {current.error ?? 'unknown error'}</p> : null}
      {current && current.status === 'done'
        ? <Answer a={current} flash={flash} onDelete={() => { onDelete(current.id); onOpen(undefined); }}
            onFollow={(q) => { setText(withChip(text, q, current.followups)); setFollowOf(current); window.scrollTo({ top: 0, behavior: 'smooth' }); }} />
        : null}

      {asks.length > 1 ? (
        <section className="panel ask-history">
          <h2 className="ask-earlier">Earlier</h2>
          <ul className="rows">
            {asks.filter((a) => a.id !== current?.id && a.status === 'done').map((a) => (
              <li key={a.id} className="row band-later">
                <button type="button" className="row-main link" onClick={() => { onOpen(a.id); window.scrollTo({ top: 0 }); }}>
                  <span className="row-title">{a.question}</span>
                  <span className="mut">{a.sources?.length ?? 0} sources · {tookText(a.seconds)}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </main>
  );
}

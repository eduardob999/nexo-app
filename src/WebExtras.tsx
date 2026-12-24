import { useEffect, useRef, useState } from 'react';
import type { WebEvent, WebMeta, WebPlace, WebUnder } from './websession';
import { canKeep, keep } from './webkept';

type Send = (ev: WebEvent) => void;

/** What a long press found: a link, a picture, the words of a paragraph, which he can mark with his phone's own handles. */
export function Under({ under, send }: { under: WebUnder; send: Send }) {
  const [said, setSaid] = useState('');
  const close = () => send({ t: 'unhold' });
  const open = (url: string) => { close(); send({ t: 'new' }); send({ t: 'open', url }); };
  const copy = (text: string) => { void navigator.clipboard.writeText(text).then(close, () => setSaid('This phone did not allow the copy.')); };
  return (
    <section className="web-panel web-under" aria-label="Link and text">
      {under.link ? <p><strong>{under.label || 'Link'}</strong><small>{under.link}</small></p> : null}
      <div className="web-row web-wrap">
        {under.link ? <><button type="button" className="chip-btn primary" onClick={() => open(under.link)}>Open in new tab</button><button type="button" className="chip-btn" onClick={() => copy(under.link)}>Copy link</button></> : null}
        {under.image ? <button type="button" className="chip-btn" onClick={() => open(under.image)}>Open picture</button> : null}
        {under.text ? <button type="button" className="chip-btn" onClick={() => copy(under.text)}>Copy text</button> : null}
        <button type="button" className="chip-btn web-end" onClick={close}>Close</button>
      </div>
      {said ? <p role="status">{said}</p> : null}
      {under.text ? <p className="web-words">{under.text}</p> : null}
    </section>
  );
}

const norm = (s: string) => s.toLowerCase();
/** The pages that fit what he has typed so far, each once, the ones that begin with it first. */
export function matches(places: WebPlace[], text: string, max = 6): WebPlace[] {
  const t = norm(text.trim());
  const seen = new Set<string>();
  const bare = (p: WebPlace) => norm(p.url).replace(/^https?:\/\/(www\.)?/, '');
  const rank = (p: WebPlace) => (bare(p).startsWith(t) || norm(p.name).startsWith(t) ? 0 : bare(p).includes(t) || norm(p.name).includes(t) ? 1 : 9);
  return places.filter((p) => { const k = bare(p); if (seen.has(k)) return false; seen.add(k); return !t || rank(p) < 9; })
    .sort((a, b) => (t ? rank(a) - rank(b) : 0)).slice(0, max);
}

/** Under the address bar while he types in it. */
export function Suggest({ places, text, onPick }: { places: WebPlace[]; text: string; onPick: (url: string) => void }) {
  const found = matches(places, text);
  if (found.length === 0) return null;
  return (
    <ul className="web-suggest" aria-label="Pages you have been to">
      {found.map((p) => <li key={p.url}><button type="button" onPointerDown={(e) => e.preventDefault()} onClick={() => onPick(p.url)}><span>{p.name || p.url}</span><small>{p.url.replace(/^https?:\/\/(www\.)?/, '')}</small></button></li>)}
    </ul>
  );
}

export interface Typed { site: string; user: string; password: string; at: number }
const KEEP_MS = 180_000;

/**
 * Once a page has let him in: his phone's own password manager can keep what he typed. The words are in this page's memory from
 * the moment he typed them until he answers here, at most three minutes, and go nowhere but to that manager.
 */
export function KeepLogin({ entered, typed, send }: { entered: NonNullable<WebMeta['entered']>; typed: { current: Typed | null }; send: Send }) {
  const [t] = useState(() => (typed.current && typed.current.site === entered.site && Date.now() - typed.current.at < KEEP_MS ? typed.current : null));
  const [user, setUser] = useState(t?.user ?? '');
  const [state, setState] = useState<'ask' | 'no'>('ask');
  const out = useRef(send);
  out.current = send;
  const done = () => { typed.current = null; out.current({ t: 'keptlogin' }); };
  const show = !!t && canKeep();
  useEffect(() => {
    if (!show) { done(); return undefined; }
    const id = window.setTimeout(done, KEEP_MS);
    return () => window.clearTimeout(id);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  if (!t || !show) return null;
  return (
    <section className="web-ask web-keep" aria-label="Save the password">
      <p><strong>Save this password?</strong> {state === 'no' ? 'This phone did not save it.' : `Google Password Manager keeps it for ${entered.site}, listed under Nexo.`}</p>
      <label className="web-row">User name<input className="reply-input" autoComplete="off" autoCapitalize="off" spellCheck={false} value={user} onChange={(e) => setUser(e.target.value)} /></label>
      <div className="web-row">
        <button type="button" className="chip-btn" onClick={done}>Not now</button>
        <button type="button" className="chip-btn primary" disabled={!user.trim()} onClick={() => { void keep(entered.site, user.trim(), t.password).then(done, () => setState('no')); }}>Save</button>
      </div>
    </section>
  );
}

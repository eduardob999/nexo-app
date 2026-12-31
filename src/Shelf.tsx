import { useEffect, useState } from 'react';
import './shelf.css';
import { ConfirmButton, useOneTap } from './ConfirmButton';
import { FindButton } from './find/FindButton';
import { doneByDay, groupResources, isWebLink, KIND_LABEL, recentDone, shortTarget } from './shelf';
import { useKept } from './useKept';
import type { Card, Relay, Resource } from './types';

interface Props {
  /** One saved thing or thread to show, from the search. */
  asked?: string | undefined;
  done: Card[];
  closed: Relay[];
  resources: Resource[];
  onAdd: (r: { title: string; url: string; note: string; kind: string }) => void;
  onArchive: (r: Resource, archived: boolean) => void;
  /** Delete the finished cards with these ids (kept in the records, hidden everywhere). */
  onClearDone?: (ids: string[]) => void;
  /** Put a finished card back on his list. */
  onReopen?: (card: Card) => void;
  /** Set while only the last 30 days are loaded; tapping it loads every finished card. */
  onShowOlder?: (() => void) | undefined;
  now?: Date;
}

const KINDS = ['link', 'file', 'deck', 'paper', 'repo', 'doc'];
const GLYPH: Record<string, string> = {
  link: 'M10 14a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-1 1M14 10a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l1-1', file: 'M7 3h7l4 4v14H7zM14 3v4h4',
  deck: 'M4 5h16v11H4zM12 16v4M8 20h8', paper: 'M6 3h12v18H6zM9 8h6M9 12h6M9 16h4', repo: 'M8 8l-4 4 4 4M16 8l4 4-4 4', doc: 'M6 3h12v18H6zM9 8h6M9 12h6',
};

function Glyph({ d, size = 20 }: { d: string; size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>;
}

/** One saved thing. A press opens a link, and copies anything a browser cannot open. */
function Saved({ r, onArchive }: { r: Resource; onArchive: Props['onArchive'] }) {
  const [copied, setCopied] = useState(false);
  const target = (r.url ?? '').trim();
  const web = isWebLink(target);
  const inside = (
    <><i className="sh-glyph" aria-hidden="true"><Glyph d={GLYPH[r.kind] ?? GLYPH.link!} /></i>
      <span><b>{r.title}</b>{r.note ? <small>{r.note}</small> : null}{target ? <small>{copied ? 'Path copied' : web ? shortTarget(target) : `${shortTarget(target)}, press to copy the path`}</small> : null}</span></>
  );
  return (
    <li id={`shelf-${r.id}`}>
      {web ? <a className="sh-main" href={target} target="_blank" rel="noopener noreferrer">{inside}</a>
        : target ? <button type="button" className="sh-main" onClick={() => { void navigator.clipboard.writeText(target).then(() => setCopied(true), () => setCopied(false)); }}>{inside}</button>
        : <div className="sh-main">{inside}</div>}
      <button type="button" className="icon-btn sh-act" aria-label={`${r.archived ? 'Restore' : 'Archive'} ${r.title}`} onClick={() => onArchive(r, !r.archived)}>
        <Glyph d={r.archived ? 'M4 12a8 8 0 1 0 3-6M4 4v5h5' : 'M4 5h16v4H4zM5 9v11h14V9M10 13h4'} />
      </button>
    </li>
  );
}

function AddForm({ onAdd, onClose }: { onAdd: Props['onAdd']; onClose: () => void }) {
  const [title, setTitle] = useState('');
  const [url, setUrl] = useState('');
  const [note, setNote] = useState('');
  const [kind, setKind] = useState('link');
  return (
    <form className="res-add sh-add" onSubmit={(e) => { e.preventDefault(); if (!title.trim()) return; onAdd({ title: title.trim(), url: url.trim(), note: note.trim(), kind }); onClose(); }}>
      <input className="search-input" aria-label="Title" placeholder="Title" value={title} onChange={(e) => setTitle(e.target.value)} />
      <input className="search-input" aria-label="Link or path" placeholder="Link or path" value={url} onChange={(e) => setUrl(e.target.value)} />
      <input className="search-input" aria-label="Note" placeholder="Note" value={note} onChange={(e) => setNote(e.target.value)} />
      <div className="sh-tabs" role="group" aria-label="Kind">
        {KINDS.map((k) => <button type="button" key={k} aria-pressed={kind === k} onClick={() => setKind(k)}>{(KIND_LABEL[k] ?? k).replace(/s$/, '')}</button>)}
      </div>
      <button type="submit" className="copy-main" disabled={!title.trim()}>Save</button>
    </form>
  );
}

export function Shelf({ asked, done, closed, resources, onAdd, onArchive, onClearDone, onReopen, onShowOlder, now = new Date() }: Props) {
  const [tab, setTab] = useKept<'saved' | 'done' | 'threads'>('shelf.tab', 'saved');
  const [adding, setAdding] = useState(false);
  const [old, setOld] = useKept<boolean>('shelf.old', false);
  const [more, setMore] = useKept<boolean>('shelf.more', false);
  const one = useOneTap();
  const archive = (r: Resource, on: boolean) => one(() => onArchive(r, on));
  const groups = groupResources(resources);
  const archived = resources.filter((r) => r.archived);
  const finished = recentDone(done);
  const link = asked ? resources.find((r) => r.id === asked) : undefined;
  const where = link ? (link.archived ? 'archived' : 'saved') : asked && closed.some((r) => r.id === asked) ? 'threads' : '';
  useEffect(() => {
    if (!where) return;
    setTab(where === 'threads' ? 'threads' : 'saved');
    if (where === 'archived') setOld(true);
  }, [asked, where]); // eslint-disable-line react-hooks/exhaustive-deps
  const tabs = [['saved', 'Saved', resources.length - archived.length], ['done', 'Done', finished.length], ['threads', 'Threads', closed.length]] as const;
  const none = (what: string) => <p className="sh-empty">{what}</p>;
  return (
    <main className="screen">
      <header className="top sh-top"><div><span className="kicker">NOTHING OWED</span><h1>Shelf</h1></div><FindButton shelf />
        <button type="button" className="chip-btn" aria-expanded={adding} onClick={() => { setAdding(!adding); setTab('saved'); }}>{adding ? 'Close' : 'Add'}</button></header>
      {adding ? <AddForm onAdd={onAdd} onClose={() => setAdding(false)} /> : null}
      <div className="sh-tabs" role="group" aria-label="What to show">
        {tabs.map(([k, name, n]) => <button key={k} type="button" aria-pressed={tab === k} onClick={() => setTab(k)}>{name}<span>{n}</span></button>)}
      </div>

      {tab === 'saved' ? (
        <>
          {groups.length === 0 ? none('Links and files you save show here.') : null}
          {groups.map((g) => <section key={g.kind} aria-label={g.label}><h2 className="sh-group">{g.label}</h2><ul className="sh-list">{g.items.map((r) => <Saved key={r.id} r={r} onArchive={archive} />)}</ul></section>)}
          {archived.length > 0 ? <div className="sh-foot"><button type="button" className="chip-btn" aria-expanded={old} onClick={() => setOld(!old)}>{old ? 'Hide archived' : `Archived ${archived.length}`}</button></div> : null}
          {old && archived.length > 0 ? <><h2 className="sh-group">Archived</h2><ul className="sh-list">{archived.map((r) => <Saved key={r.id} r={r} onArchive={archive} />)}</ul></> : null}
        </>
      ) : tab === 'done' ? (
        <>
          {finished.length === 0 ? none('Nothing finished in the last 30 days.') : null}
          {doneByDay(more ? finished : finished.slice(0, 40), now).map((g) => (
            <section key={g.day} aria-label={g.day}><h2 className="sh-group">{g.day}</h2>
              <ul className="sh-list">{g.cards.map((c) => (
                <li key={c.id}><a className="sh-main sh-done" href={`#/card/${c.id}`}><span><b>{c.title ?? c.id}</b></span></a>
                  {onReopen ? <button type="button" className="icon-btn sh-act" aria-label={`Reopen ${c.title ?? c.id}`} onClick={() => one(() => onReopen(c))}><Glyph d="M4 12a8 8 0 1 0 3-6M4 4v5h5" /></button> : null}</li>
              ))}</ul></section>
          ))}
          <div className="sh-foot">
            {finished.length > 40 && !more ? <button type="button" className="chip-btn" onClick={() => setMore(true)}>Show all {finished.length}</button> : null}
            {onShowOlder ? <button type="button" className="chip-btn" onClick={onShowOlder}>Show older than 30 days</button> : null}
            {onClearDone && finished.length > 0 ? <ConfirmButton label="Clear done" armedLabel={`Tap again to clear ${finished.length}`} className="chip-btn" onConfirm={() => onClearDone(finished.map((c) => c.id))} /> : null}
          </div>
        </>
      ) : (
        <>
          {closed.length === 0 ? none('No closed threads.') : <ul className="sh-list" style={{ marginTop: 14, marginInline: 8 }}>{closed.map((r) => <li key={r.id} id={`shelf-${r.id}`}><div className="sh-main sh-done"><span><b>{r.topic}</b><small>{r.id}</small></span></div></li>)}</ul>}
        </>
      )}
    </main>
  );
}

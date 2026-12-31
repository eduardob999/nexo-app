import { onEnterSend } from './enterkey';
import { CardsComing } from './CardsComing';
import { useKept } from './useKept';
import { useLayoutEffect, useRef, useState, useEffect } from 'react';
import { usePersisted } from './persist';
import { pickMemos, splitNote, tagCounts } from './notes';
import { ConfirmButton } from './ConfirmButton';
import { readClipboard } from './clipboard';
import { pasteOnto } from './typed';
import { flash } from './toast';
import { Linkified } from './Linkified';
import { Sheet } from './ui/Sheet';
import type { Memo } from './types';
import './notes.css';

const day = (ts: string) => new Date(ts).toLocaleDateString('en-GB', { timeZone: 'Asia/Tokyo', day: 'numeric', month: 'short' });
/** The search box is only worth its place once the list is longer than a screen. */
const SEARCH_FROM = 9;

/** What he can do with one note. */
function NoteActs({ m, onCard, onDelete, then }: { m: Memo; onCard?: ((text: string) => void) | undefined; onDelete?: ((m: Memo) => void) | undefined; then?: () => void }) {
  return (
    <div className="nt-acts">
      <button type="button" onClick={() => { then?.(); void navigator.clipboard.writeText(m.text).then(() => flash('Copied'), () => flash('Copy failed', 'warn')); }}>Copy</button>
      {onCard ? <button type="button" onClick={() => { then?.(); onCard(m.text); }}>Make a card</button> : null}
      {onDelete ? <ConfirmButton className="nt-del" label="Delete" ariaLabel="Delete this note" onConfirm={() => { then?.(); onDelete(m); }} /> : null}
    </div>
  );
}

export function Notes({ two = false, asked, unread = false, memos, onKeep, onDelete, onCard }: { /** At a computer, when he chose two columns: the open note beside the list. */ two?: boolean | undefined; /** One note to open, from the search. */ asked?: { id?: string } | undefined; unread?: boolean | undefined; memos: Memo[]; onKeep: (text: string, tags: string[]) => void; onDelete?: (m: Memo) => void; onCard?: (text: string) => void }) {
  const [text, setText] = usePersisted('memo');
  const [tag, setTag] = useKept<string>('notes.tag', '');
  const [q, setQ] = useKept<string>('notes.q', '');
  const [open, setOpen] = useState<Memo | null>(null);
  const took = useRef<object | null>(null);
  useEffect(() => {
    const m = asked?.id && took.current !== asked ? memos.find((x) => x.id === asked.id) : undefined;
    if (!m || !asked) return;
    took.current = asked;
    setOpen(m);
    // So closing it and coming back later does not open it again.
    window.history.replaceState(window.history.state, '', '#/notes');
  }, [asked, memos]);
  const box = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => { const a = box.current; if (a) { a.style.height = 'auto'; if (text) a.style.height = `${a.scrollHeight}px`; } }, [text]);
  const tags = tagCounts(memos);
  const on = tags.some((t) => t.tag === tag) ? tag : '';
  const list = pickMemos(memos, on, q);
  const keep = () => { const n = splitNote(text); if (!n.text) return; onKeep(n.text, n.tags.length || !on ? n.tags : [on]); setText(''); };
  const beside = two ? memos.find((m) => m.id === open?.id) ?? list[0] : undefined;
  const page = (
    <main className="screen notes">
      <header className="top"><h1>What Nexo knows about you</h1></header>
      <form className="nt-new" onSubmit={(e) => { e.preventDefault(); keep(); }}>
        <label className="sr" htmlFor="memo-text">A new note</label>
        <textarea id="memo-text" ref={box} rows={1} placeholder={on ? `New note in #${on}` : 'New note'} value={text} onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !e.nativeEvent.isComposing) { e.preventDefault(); keep(); } else if (!text.includes('\n')) onEnterSend(e, keep); }} />
        {text.trim() ? <button type="submit" className="nt-keep">Keep</button>
          : <button type="button" className="nt-paste" onClick={() => { void pasteOnto(readClipboard(), () => box.current?.value ?? '').then(({ text: t }) => { if (t !== null) setText(t); }); }}>Paste</button>}
      </form>
      {tags.length > 0 ? (
        <div className="nt-tags" role="group" aria-label="Tags">
          <button type="button" aria-pressed={on === ''} onClick={() => setTag('')}>All <span>{memos.length}</span></button>
          {tags.map((t) => <button key={t.tag} type="button" aria-pressed={on === t.tag} onClick={() => setTag(on === t.tag ? '' : t.tag)}>{t.tag} <span>{t.n}</span></button>)}
        </div>
      ) : null}
      {memos.length >= SEARCH_FROM ? <><label className="sr" htmlFor="memo-q">Search notes</label><input id="memo-q" className="search-input" type="search" placeholder="Search notes" value={q} onChange={(e) => setQ(e.target.value)} /></> : null}
      {memos.length === 0 && unread ? <CardsComing what="notes" /> : memos.length === 0 ? <p className="nt-none">Ideas, names, links: anything that is not a task. Nothing is kept yet.</p> : list.length === 0 ? <p className="nt-none">No note matches.</p> : (
        <ul className="nt-list panel">
          {list.map((m) => (
            <li key={m.id}><button type="button" data-pick={m.id} {...(two ? { 'aria-current': m.id === beside?.id } : {})} onClick={() => setOpen(m)}>
              <span className="nt-text">{m.text}</span>
              <small>{day(m.ts)}{m.tags.map((t) => <span key={t}>#{t}</span>)}</small>
            </button></li>
          ))}
        </ul>
      )}
      {open && !two ? (
        <Sheet label="Note" onClose={() => setOpen(null)}>
          <div className="nt-sheet">
            <p className="nt-full"><Linkified text={open.text} /></p>
            <small>{day(open.ts)}{open.tags.map((t) => <span key={t}>#{t}</span>)}</small>
            <NoteActs m={open} onCard={onCard} onDelete={onDelete} then={() => setOpen(null)} />
          </div>
        </Sheet>
      ) : null}
    </main>
  );
  if (!two) return page;
  return (
    <>
      <div className="desk-list">{page}</div>
      {beside ? (
        <main className="screen nt-pane" aria-label="Note">
          <article className="panel" key={beside.id}>
            <p className="nt-full"><Linkified text={beside.text} /></p>
            <small>{day(beside.ts)}{beside.tags.map((t) => <span key={t}>#{t}</span>)}</small>
            <NoteActs m={beside} onCard={onCard} onDelete={onDelete} />
          </article>
        </main>
      ) : <main className="desk-empty"><p><b>No note open</b></p></main>}
    </>
  );
}

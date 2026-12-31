import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { Sheet } from '../ui/Sheet';
import { noteRecent, recents } from '../recent';
import { oneLine } from '../linkify';
import { sortQueue, onTodayBoard } from '../urgency';
import type { Card, Draft } from '../types';
import { loadHistory } from './history';
import { loadSaved, withLive, type Live, type Saved } from './saved';
import { actionItems, buildItems, bestMatch, GROUP_LABEL, isShelf, search, type Doers, type Group, type HistoryRow, type Item, type Section } from './items';
import { Glyph } from './Glyph';
import { marks, snippet, tokens } from './rank';
import './find.css';

interface Props {
  uid: string;
  cards: Card[];
  drafts: Draft[];
  /** Finished cards the app already holds: the newest are not in the server's index yet. */
  done?: readonly Card[];
  live?: Live;
  /** Opened from the Shelf: it starts on what is there. */
  shelf?: boolean;
  now: Date;
  doers: Doers;
  /** Go to an address: a screen or card inside Nexo, or one of the other apps. */
  onGo: (href: string) => void;
  onClose: () => void;
  /** Preview only: finished cards and the text already typed. With `history` set, nothing reads Firestore. */
  history?: HistoryRow[];
  saved?: Saved;
  initial?: string;
}

function Marked({ text, ts }: { text: string; ts: string[] }) {
  return <>{marks(text, ts).map((p, i) => (p.on ? <mark key={i}>{p.t}</mark> : p.t))}</>;
}

/** What shows before anything is typed: the last things he opened, or his queue on a phone that has no history yet. */
function firstSections(uid: string, items: Item[], cards: Card[], now: Date): { label: string; items: Item[] }[] {
  const by = new Map(items.map((i) => [i.key, i]));
  const last = recents(uid).map((r): Item => {
    const live = by.get(r.key);
    if (live) return live;
    return { key: r.key, group: r.key.startsWith('card:') ? 'done' : 'screen', icon: r.key.startsWith('card:') ? 'done' : 'screen', title: r.title, sub: r.key.startsWith('card:') ? 'Finished card' : '', href: r.href };
  }).slice(0, 7);
  const have = new Set(last.map((i) => i.key));
  const next = sortQueue(cards.filter((c) => onTodayBoard(c, now)), now).map((c) => by.get(`card:${c.id}`)).filter((i): i is Item => !!i && !have.has(i.key)).slice(0, last.length >= 5 ? 3 : 6);
  return [{ label: 'Recent', items: last }, { label: 'Next in your queue', items: next }].filter((s) => s.items.length > 0);
}

const NONE: readonly Card[] = [];
const EMPTY: Saved = { memos: [], resources: [], reports: [], lines: [], threads: [] };

/**
 * One search for everything: open and finished cards, drafts, notes, reports, links, lists, screens and actions, on one full-height sheet with the field
 * already focused. Enter opens the marked result, the arrow keys move the mark.
 */
export function FindSheet({ uid, cards, drafts, done = NONE, live, shelf = false, now, doers, onGo, onClose, history: fixture, saved: savedFixture, initial = '' }: Props) {
  const [q, setQ] = useState(initial);
  const [history, setHistory] = useState<HistoryRow[]>(fixture ?? []);
  const [saved, setSaved] = useState<Saved | undefined>(savedFixture);
  const [ready, setReady] = useState(!!fixture);
  const [only, setOnly] = useState(shelf);
  const [full, setFull] = useState<ReadonlySet<Group>>(new Set());
  /** The marked result. Before anything is typed none is, so Enter does nothing by surprise. */
  const [at, setAt] = useState(-1);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (fixture) return undefined;
    let on = true;
    void loadHistory(uid, (rows) => { if (on) setHistory(rows); }).finally(() => { if (on) setReady(true); });
    void loadSaved(uid, (v) => { if (on) setSaved(v); }).catch((e: unknown) => console.warn('[find]', e));
    return () => { on = false; };
  }, [uid, fixture]);

  // The list is built once per opening and when the cards or the history change, never on a keystroke.
  const stamp = useRef(now).current;
  const doRef = useRef(doers); doRef.current = doers;
  const { memos: lm, resources: lr, threads: lt } = live ?? {};
  const all = useMemo(() => {
    const open = new Set(cards.map((c) => c.id));
    const v = withLive(saved ?? EMPTY, { ...(lm ? { memos: lm } : {}), ...(lr ? { resources: lr } : {}), ...(lt ? { threads: lt } : {}) });
    return buildItems([...cards, ...done.filter((c) => !open.has(c.id) && open.add(c.id))], drafts, history, doRef.current, stamp, v);
  }, [cards, done, drafts, history, stamp, saved, lm, lr, lt]);
  const items = useMemo(() => (only ? all.filter(isShelf) : all), [all, only]);
  // The field itself always updates first; the results follow in the same frame unless the phone is busy.
  const query = useDeferredValue(q);
  const ts = useMemo(() => tokens(query), [query]);
  const sections: Section[] = useMemo(() => search(items, query, full), [items, query, full]);
  const first = useMemo(() => {
    if (!only) return firstSections(uid, items, cards, stamp);
    const last = items.filter((i) => i.group === 'done').sort((a, b) => (b.boost ?? 0) - (a.boost ?? 0)).slice(0, 8);
    return last.length ? [{ label: 'Finished lately', items: last }] : [];
  }, [uid, items, cards, stamp, only]);
  const typed = ts.length > 0;
  const quick = useMemo(() => actionItems(doRef.current).filter((i) => i.key !== 'do:theme'), []);
  const addThis = (t: string): Item => ({ key: 'do:add-this', group: 'action', icon: 'plus', title: `Add a card: ${t.trim()}`, sub: '', run: () => doRef.current.newCard(t.trim()) });
  const add: Item | null = typed && !only ? addThis(q) : null;
  const flat = typed ? [...sections.flatMap((s) => s.items), ...(add ? [add] : [])] : first.flatMap((s) => s.items);
  const active = Math.min(typed ? Math.max(0, at) : at, flat.length - 1);

  const open = (i: Item) => {
    onClose();
    if (i.run) { i.run(); return; }
    if (!i.href) return;
    if (i.group !== 'action') noteRecent(uid, { key: i.key, title: i.title, href: i.href });
    onGo(i.href);
  };

  const type = (v: string) => { setQ(v); setAt(v.trim() ? 0 : -1); setFull(new Set()); listRef.current?.scrollTo({ top: 0 }); };
  const move = (d: number) => {
    const n = Math.max(0, Math.min(flat.length - 1, active + d));
    setAt(n);
    listRef.current?.querySelector(`[data-n="${n}"]`)?.scrollIntoView({ block: 'nearest' });
  };
  const onKey = (e: React.KeyboardEvent) => {
    // While an input method is composing (kana to kanji), Enter and the arrows belong to it.
    if (e.nativeEvent.isComposing || e.keyCode === 229) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); move(1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); move(-1); }
    else if (e.key === 'Enter') {
      e.preventDefault();
      // The list may still be the one for the letters before the last few: then Enter means the best match of what the field says.
      const i = query === q ? flat[active] : q.trim() ? bestMatch(items, q) ?? (only ? undefined : addThis(q)) : undefined;
      if (i) open(i);
    }
  };

  const label = (g: Group) => (only && g === 'saved' ? 'Links, files and threads' : GROUP_LABEL[g]);
  let n = -1;
  const row = (i: Item) => {
    n += 1;
    const k = n;
    const more = typed && i.text ? snippet(oneLine(i.text), `${i.title} ${i.sub}`, ts) : '';
    return (
      <button key={i.key} type="button" role="option" id={`find-${k}`} data-n={k} aria-selected={k === active} className={`find-row g-${i.group}`} tabIndex={-1}
        onClick={() => open(i)} onPointerMove={(e) => { if (e.pointerType === 'mouse' && k !== active) setAt(k); }}>
        <span className="find-icon"><Glyph name={i.icon} /></span>
        <span className="find-text">
          <span className="find-title"><Marked text={i.title} ts={ts} /></span>
          {i.sub ? <span className="find-sub"><Marked text={i.sub} ts={ts} /></span> : null}
          {more ? <span className="find-more"><Marked text={more} ts={ts} /></span> : null}
        </span>
      </button>
    );
  };

  return (
    <Sheet label="Search everything" onClose={onClose} className="find-sheet">
      <div className="find">
        <div className="find-bar">
          <label className="find-field">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="6.5" /><path d="m16 16 4.5 4.5" /></svg>
            <input data-autofocus="" type="text" inputMode="search" enterKeyHint="go" autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false}
              role="combobox" aria-expanded="true" aria-controls="find-list" aria-activedescendant={active >= 0 ? `find-${active}` : undefined} aria-label="Search everything"
              placeholder={only ? 'Finished cards, links, threads' : 'Cards, drafts, screens, actions'} value={q} onChange={(e) => type(e.target.value)} onKeyDown={onKey} />
            {q ? <button type="button" className="find-clear" aria-label="Clear" onPointerDown={(e) => e.preventDefault()} onClick={() => type('')}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><path d="M7 7l10 10M17 7 7 17" /></svg></button> : null}
          </label>
          <button type="button" className="find-close" onClick={onClose}>Close</button>
        </div>
        <div className="find-scroll" ref={listRef}>
          {shelf ? (
            <div className="find-quick" role="group" aria-label="Where to look">
              {([[true, 'On the Shelf'], [false, 'Everything']] as const).map(([k, name]) => (
                <button key={name} type="button" className="find-chip" aria-pressed={only === k} onPointerDown={(e) => e.preventDefault()} onClick={() => { setOnly(k); type(q); }}>{name}</button>
              ))}
            </div>
          ) : null}
          {!typed && !only ? (
            <div className="find-quick" role="group" aria-label="Actions">
              {quick.map((i) => <button key={i.key} type="button" className="find-chip" onClick={() => open(i)}><Glyph name={i.icon} />{i.title}</button>)}
            </div>
          ) : null}
          <div id="find-list" role="listbox" aria-label="Results">
            {typed ? sections.map((s) => (
              <div key={s.group} role="group" aria-label={label(s.group)}>
                <p className="find-head" aria-hidden="true">{label(s.group)} <span>{s.total}</span></p>
                {s.items.map(row)}
                {s.total > s.items.length ? <button type="button" className="find-all" onClick={() => setFull(new Set([...full, s.group]))}>Show all {s.total}</button> : null}
              </div>
            )) : first.map((s) => (
              <div key={s.label} role="group" aria-label={s.label}>
                <p className="find-head" aria-hidden="true">{s.label}</p>
                {s.items.map(row)}
              </div>
            ))}
            {typed && sections.length === 0 ? <p className="find-none">{only ? 'Nothing on the Shelf matches.' : 'Nothing matches.'}</p> : null}
            {add ? <div className="find-add">{row(add)}</div> : null}
          </div>
          {typed && !ready ? <p className="find-wait" role="status">Loading finished cards</p> : null}
        </div>
        <p className="sr" role="status">{typed ? `${sections.reduce((t, s) => t + s.total, 0)} results` : ''}</p>
      </div>
    </Sheet>
  );
}

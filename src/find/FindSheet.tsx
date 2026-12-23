import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { Sheet } from '../ui/Sheet';
import { noteRecent, recents } from '../recent';
import { sortQueue, onTodayBoard } from '../urgency';
import type { Card, Draft } from '../types';
import { loadHistory } from './history';
import { actionItems, buildItems, GROUP_LABEL, search, type Doers, type Group, type HistoryRow, type IconName, type Item, type Section } from './items';
import { marks, snippet, tokens } from './rank';
import './find.css';

interface Props {
  uid: string;
  cards: Card[];
  drafts: Draft[];
  now: Date;
  doers: Doers;
  /** Go to an address: a screen or card inside Nexo, or one of the other apps. */
  onGo: (href: string) => void;
  onClose: () => void;
  /** Preview only: finished cards and the text already typed. With `history` set, nothing reads Firestore. */
  history?: HistoryRow[];
  initial?: string;
}

const ICONS: Record<IconName, string> = {
  card: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16z',
  done: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM8.5 12.2l2.4 2.4 4.6-4.8',
  mail: 'M3 6h18v12H3zM4 8l8 6 8-6',
  plus: 'M12 5v14M5 12h14',
  bell: 'M18 8a6 6 0 0 0-12 0c0 7-3 8-3 8h18s-3-1-3-8M10.3 20a2 2 0 0 0 3.4 0',
  chat: 'M4 5h16v11H9l-5 4z',
  book: 'M5 4h10a4 4 0 0 1 4 4v12H8a3 3 0 0 1-3-3zM5 17a3 3 0 0 1 3-3h11',
  moon: 'M20 14.5A8.5 8.5 0 0 1 9.5 4 8.5 8.5 0 1 0 20 14.5z',
  screen: 'M4 5h7v6H4zM13 5h7v6h-7zM4 13h7v6H4zM13 13h7v6h-7z',
  home: 'M3 11l9-7 9 7M5 10v10h14V10M10 20v-5h4v5',
  pen: 'M4 20l1-4L16 5l3 3L8 19zM14 7l3 3',
  clock: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM12 8v4l3 2',
  note: 'M6 3h9l4 4v14H6zM14 3v5h5M9 13h7M9 17h5',
  trip: 'M6 4h12v12H6zM6 11h12M9 20l-2 1M15 20l2 1M9 16v4M15 16v4',
  shelf: 'M4 4v16M20 4v16M4 12h16M4 19h16M8 12V6h3v6M14 12V8h3v4',
  globe: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18',
  gear: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 4.5v5M9 14.5v5',
  nexo: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z',
  today: 'M4 4h16v16H4zM9 12l2 2 4-4',
  week: 'M4 6h16v14H4zM4 11h16M9 3v5M15 3v5',
};
function Glyph({ name }: { name: IconName }) {
  return <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={ICONS[name]} /></svg>;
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

/**
 * One search for everything: open and finished cards, drafts, screens and actions, on one full-height sheet with the field
 * already focused. Enter opens the marked result, the arrow keys move the mark.
 */
export function FindSheet({ uid, cards, drafts, now, doers, onGo, onClose, history: fixture, initial = '' }: Props) {
  const [q, setQ] = useState(initial);
  const [history, setHistory] = useState<HistoryRow[]>(fixture ?? []);
  const [ready, setReady] = useState(!!fixture);
  const [full, setFull] = useState<ReadonlySet<Group>>(new Set());
  /** The marked result. Before anything is typed none is, so Enter does nothing by surprise. */
  const [at, setAt] = useState(-1);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (fixture) return undefined;
    let on = true;
    void loadHistory(uid, (rows) => { if (on) setHistory(rows); }).finally(() => { if (on) setReady(true); });
    return () => { on = false; };
  }, [uid, fixture]);

  // The list is built once per opening and when the cards or the history change, never on a keystroke.
  const stamp = useRef(now).current;
  const doRef = useRef(doers); doRef.current = doers;
  const items = useMemo(() => buildItems(cards, drafts, history, doRef.current, stamp), [cards, drafts, history, stamp]);
  // The field itself always updates first; the results follow in the same frame unless the phone is busy.
  const query = useDeferredValue(q);
  const ts = useMemo(() => tokens(query), [query]);
  const sections: Section[] = useMemo(() => search(items, query, full), [items, query, full]);
  const first = useMemo(() => firstSections(uid, items, cards, stamp), [uid, items, cards, stamp]);
  const typed = ts.length > 0;
  const quick = useMemo(() => actionItems(doRef.current).filter((i) => i.key !== 'do:theme'), []);
  const add: Item | null = typed ? { key: 'do:add-this', group: 'action', icon: 'plus', title: `Add a card: ${q.trim()}`, sub: '', run: () => doRef.current.newCard(q.trim()) } : null;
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
    else if (e.key === 'Enter') { e.preventDefault(); const i = flat[active]; if (i) open(i); }
  };

  let n = -1;
  const row = (i: Item) => {
    n += 1;
    const k = n;
    const more = typed && i.text ? snippet(i.text, `${i.title} ${i.sub}`, ts) : '';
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
              placeholder="Cards, drafts, screens, actions" value={q} onChange={(e) => type(e.target.value)} onKeyDown={onKey} />
            {q ? <button type="button" className="find-clear" aria-label="Clear" onPointerDown={(e) => e.preventDefault()} onClick={() => type('')}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><path d="M7 7l10 10M17 7 7 17" /></svg></button> : null}
          </label>
          <button type="button" className="find-close" onClick={onClose}>Close</button>
        </div>
        <div className="find-scroll" ref={listRef}>
          {!typed ? (
            <div className="find-quick" role="group" aria-label="Actions">
              {quick.map((i) => <button key={i.key} type="button" className="find-chip" onClick={() => open(i)}><Glyph name={i.icon} />{i.title}</button>)}
            </div>
          ) : null}
          <div id="find-list" role="listbox" aria-label="Results">
            {typed ? sections.map((s) => (
              <div key={s.group} role="group" aria-label={GROUP_LABEL[s.group]}>
                <p className="find-head" aria-hidden="true">{GROUP_LABEL[s.group]} <span>{s.total}</span></p>
                {s.items.map(row)}
                {s.total > s.items.length ? <button type="button" className="find-all" onClick={() => setFull(new Set([...full, s.group]))}>Show all {s.total}</button> : null}
              </div>
            )) : first.map((s) => (
              <div key={s.label} role="group" aria-label={s.label}>
                <p className="find-head" aria-hidden="true">{s.label}</p>
                {s.items.map(row)}
              </div>
            ))}
            {typed && sections.length === 0 ? <p className="find-none">Nothing matches.</p> : null}
            {add ? <div className="find-add">{row(add)}</div> : null}
          </div>
          {typed && !ready ? <p className="find-wait" role="status">Loading finished cards</p> : null}
        </div>
        <p className="sr" role="status">{typed ? `${sections.reduce((t, s) => t + s.total, 0)} results` : ''}</p>
      </div>
    </Sheet>
  );
}

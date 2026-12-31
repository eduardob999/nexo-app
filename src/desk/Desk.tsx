import { useEffect, useLayoutEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { TABS } from '../TabBar';
import { MODULES } from '../modules/registry';
import { useEco } from '../eco/useEco';
import { browseTiles, TILE_GROUPS } from '../browseTiles';
import { Glyph } from '../find/Glyph';
import { openFind } from '../find/FindButton';
import { Sheet } from '../ui/Sheet';
import type { Card } from '../types';
import { swapTo } from '../nav';
import { afterDone, deskKey, KEYS, neighbour } from './keys';
import './desk.css';

const cardHref = (id: string) => `#/card/${encodeURIComponent(id)}`;
/** Every card in the list as it stands on screen, top to bottom, folded parts left out. */
function shownIds(list: HTMLElement | null): string[] {
  const out = new Set<string>();
  list?.querySelectorAll<HTMLElement>('li[data-card], a[href^="#/card/"]').forEach((x) => {
    if (x.getClientRects().length === 0) return;
    const id = x.dataset.card ?? decodeURIComponent((x.getAttribute('href') ?? '').slice(7));
    if (id) out.add(id);
  });
  return [...out];
}

interface SideProps { uid?: string | undefined; current: string; counts: Partial<Record<string, number>>; cards: readonly Card[]; memos: number; onNew: () => void; onHelp: () => void; two?: boolean | undefined; onTwo?: ((two: boolean) => void) | undefined }

/** The left column at a computer: what the tab bar and Browse hold on the phone, always in view. */
function Side({ uid, current, counts, cards, memos, onNew, onHelp, two = false, onTwo }: SideProps) {
  const { docs, now } = useEco(uid);
  const tiles = browseTiles({ cards, memos, docs, now, extra: MODULES.filter((m) => !m.external && m.id !== 'fude' && m.id !== 'kaji'),
    apps: MODULES.filter((m) => m.external).map((m) => ({ id: m.id, name: m.name, hint: m.hint, app: m.external!.app, href: m.external!.href })) }).filter((t) => t.id !== 'web');
  const link = (key: string, href: string, icon: ReactNode, label: string, n = 0) => (
    <a key={key} className="side-link" href={href} aria-current={key === current ? 'page' : undefined} {...(/^https?:/.test(href) ? { target: '_blank', rel: 'noreferrer' } : {})}>
      {icon}<span>{label}</span>{n > 0 ? <b>{n}</b> : null}
    </a>
  );
  return (
    <nav className="side" aria-label="Sections">
      <button type="button" className="side-new" onClick={onNew}><Glyph name="plus" size={18} />New card<kbd>C</kbd></button>
      <button type="button" className="side-find" onClick={openFind}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="6.5" /><path d="m16 16 4.5 4.5" /></svg>Search<kbd>/</kbd></button>
      <div className="side-group">{TABS.map((t) => link(t.id, t.href, <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={t.d} /></svg>, t.label, t.id === 'browse' ? 0 : counts[t.id]))}</div>
      {TILE_GROUPS.map((g) => (
        <div className="side-group" key={g.id}>
          <h2>{g.label}</h2>
          {tiles.filter((t) => t.group === g.id).map((t) => link(t.id, t.href, <Glyph name={t.icon} size={18} />, t.label, t.group === 'records' ? 0 : t.count))}
        </div>
      ))}
      {onTwo ? <button type="button" className="side-help side-two" role="switch" aria-checked={two} onClick={() => onTwo(!two)}>Open cards beside the list<i className={`switch ${two ? 'on' : ''}`} aria-hidden="true" /></button> : null}
      <button type="button" className="side-help" onClick={onHelp}>Keyboard<kbd>?</kbd></button>
    </nav>
  );
}

/** In one column the list is gone while a card is open, so its order is kept for J and K, and the last card for coming back to it. */
let kept: string[] = [];
let lastOpen: string | null = null;

interface Props extends Omit<SideProps, 'onHelp'> {
  /** The card list, when this screen has one. */
  list?: ReactNode;
  listKey?: string;
  /** Where the list alone lives, for closing a card. */
  back?: string;
  open?: string | null;
  /** Two columns drawn by the screen itself (Drafts, Notes): J and K go through its rows. */
  split?: boolean;
  /** One column: this screen is the list, or the card opened from it. */
  one?: boolean;
  onClose?: () => void;
  children: ReactNode;
  onDone: (id: string) => void;
  onLater: (id: string) => void;
}

/** The whole window at a computer: sidebar, list, and the open card beside it. */
export function Desk({ list, listKey, back = '#/', open = null, one = false, split = false, onClose, children, onDone, onLater, ...side }: Props) {
  const two = list !== undefined;
  const chose = side.two ?? false;
  const pane = useRef<HTMLDivElement>(null);
  const main = useRef<HTMLDivElement>(null);
  const [help, setHelp] = useState(false);
  useLayoutEffect(() => {
    const d = document.documentElement.dataset;
    d.desk = two || split ? '2' : '1';
    return () => { delete d.desk; };
  }, [two, split]);

  // Moving from card to card replaces the address, so Back leaves the cards and does not walk through all of them.
  const show = (id: string) => { if (open === null) window.location.hash = cardHref(id); else if (one) swapTo(cardHref(id)); else window.location.replace(cardHref(id)); };
  const close = onClose ?? (() => { window.location.hash = back; });
  const now = { open, show, onDone, onLater, onNew: side.onNew, close, one, split };
  const live = useRef(now);
  live.current = now;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || document.querySelector('dialog[open], .scrim, .cam')) return;
      const t = e.target as HTMLElement | null;
      const typing = !!t?.closest?.('input:not([type=checkbox]), textarea, select, [contenteditable]');
      if (t?.closest?.('.web')) return;            // keys there belong to the page being browsed
      const k = deskKey(e, typing);
      if (k === null) return;
      const { open: at, ...s } = live.current;
      if (typeof k === 'object') { e.preventDefault(); window.location.hash = k.go; return; }
      if (k === 'new') { e.preventDefault(); s.onNew(); return; }
      if (k === 'help') { e.preventDefault(); setHelp(true); return; }
      if (k === 'close') { if (typing) t?.blur(); else if (at !== null) s.close(); return; }
      if (k === 'next' || k === 'prev') {
        if (s.split) {
          const rows = [...document.querySelectorAll<HTMLElement>('.desk-list [data-pick]')].filter((x) => x.checkVisibility());
          const id = neighbour(rows.map((x) => x.dataset.pick ?? ''), rows.find((x) => x.getAttribute('aria-current') === 'true')?.dataset.pick ?? null, k === 'next' ? 1 : -1);
          const row = rows.find((x) => x.dataset.pick === id);
          if (row) { e.preventDefault(); row.click(); row.scrollIntoView({ block: 'nearest' }); }
          return;
        }
        if (s.one ? e.key.startsWith('Arrow') : !pane.current) return;                 // the arrows scroll the page as usual
        if (s.one && at === null) kept = shownIds(main.current);
        const id = neighbour(s.one ? kept : shownIds(pane.current), at ?? (s.one ? lastOpen : null), k === 'next' ? 1 : -1);
        if (id === null) return;
        e.preventDefault();
        if (id !== at) s.show(id);
        return;
      }
      if (at === null) return;
      e.preventDefault();
      if (k === 'reply') document.querySelector<HTMLElement>('.desk-main .reply-input')?.focus();
      else if (k === 'later') s.onLater(at);
      else s.onDone(at);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  // The open card stays in view in the list, whether it was reached by key, by a link or from a notification.
  useEffect(() => {
    if (open === null) return;
    pane.current?.querySelector(`li[data-card="${CSS.escape(open)}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [open, listKey]);
  // The next card opens by itself when the open one is done and leaves the list.
  const ids = useRef<string[]>([]);
  const has = open !== null && side.cards.some((c) => c.id === open);
  const had = useRef(has);
  useEffect(() => {
    if (!one) { had.current = false; return; }
    if (open === null) { kept = shownIds(main.current); had.current = false; return; }
    if (has) { lastOpen = open; had.current = true; return; }
    if (!had.current) return;
    had.current = false;
    const left = afterDone(kept.filter((id) => id === open || side.cards.some((c) => c.id === id)), open);
    if (left) swapTo(cardHref(left)); else close();
  });
  useEffect(() => {
    if (one) return;
    const now = shownIds(pane.current);
    if (open !== null && ids.current.includes(open) && !now.includes(open) && !side.cards.some((c) => c.id === open)) {
      const next = afterDone(ids.current, open);
      if (next && now.includes(next)) window.location.replace(cardHref(next)); else window.location.hash = back;
    }
    ids.current = now;
  });

  // On the phone the first tap unfolds the row. Here the card opens beside it, so there is nothing to unfold.
  const onRow = (e: MouseEvent) => {
    if (one && open !== null) return;
    const row = (e.target as HTMLElement).closest('.row-main');
    const li = row?.closest<HTMLElement>('li[data-card]');
    if (!row || !li?.dataset.card || li.querySelector('.pickbox') || e.ctrlKey || e.metaKey) return;
    e.preventDefault(); e.stopPropagation();
    if (li.dataset.card !== open) show(li.dataset.card);
  };
  return (
    <>
      <Side {...side} two={two || split || chose} onHelp={() => setHelp(true)} />
      {two ? <div className="desk-list" ref={pane} key={listKey} onClickCapture={onRow}>{list}</div> : null}
      {two && open !== null ? <style>{`.desk-list li[data-card="${CSS.escape(open)}"]{box-shadow:inset 3px 0 0 var(--accent);background:var(--accent-tint)}`}</style> : null}
      <div className="desk-main" ref={main} {...(one ? { onClickCapture: onRow } : {})}>{children}</div>
      {help ? (
        <Sheet label="Keyboard" onClose={() => setHelp(false)}>
          <div className="keys-box"><h2 className="keys-title">Keyboard</h2>
          <dl className="keys">{KEYS.map((k) => <div key={k.does}><dt>{k.keys.map((x, i) => <span key={x}>{i > 0 ? (k.keys[0] === '1' ? ' to ' : ' ') : ''}<kbd>{x}</kbd></span>)}</dt><dd>{k.does}</dd></div>)}</dl></div>
        </Sheet>
      ) : null}
    </>
  );
}

/** The right side while no card is open. */
export function DeskEmpty({ n }: { n: number }) {
  return (
    <main className="desk-empty">
      <p><b>{n === 0 ? 'Nothing open here' : 'No card open'}</b></p>
      <p>{n === 0 ? 'New cards appear in the list on the left.' : <>Click a card, or press <kbd>J</kbd> for the first one.</>}</p>
    </main>
  );
}

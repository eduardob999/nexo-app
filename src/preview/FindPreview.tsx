import { useEffect, useState, type ReactNode } from 'react';
import { FindSheet } from '../find/FindSheet';
import { FIND_EVENT, onShelf } from '../find/FindButton';
import type { HistoryRow } from '../find/items';
import { toSaved } from '../find/saved';
import { TabBar } from '../TabBar';
import { Today } from '../Today';
import { ToastHost } from '../Toast';
import { flash } from '../toast';
import type { Card, Draft } from '../types';

const T = ['Reply to the housing office', 'Pick up the parcel at the counter', '家賃の支払い', 'Report for the polymer course', 'Póliza del seguro de casa', 'Bicycle registration', '眼科の予約', 'Book the train to the studio', 'Submit the travel claim', 'Lista de compras', '水道の開始手続き', 'ゼミの資料を準備'];
const X = ['Sent. Nothing else is needed.', 'The office confirmed the date and the room.', '受付は2階です。印鑑を持って行ってください。', 'Paid by bank transfer, receipt kept.', 'La oficina abre a las 9:00.'];

/** 1,500 invented finished cards, the size the search is measured against. */
export function fakeHistory(n = 1500): HistoryRow[] {
  return Array.from({ length: n }, (_, i) => ({
    id: `h${i}`, title: `${T[i % T.length]}${i >= T.length ? ` ${i}` : ''}`, status: 'done', type: i % 3 ? 'TASK' : 'INFO', due: '',
    day: new Date(Date.UTC(2026, 9, 30) - i * 20 * 3_600_000).toISOString().slice(0, 10), text: `${X[i % X.length]} ${X[(i * 7 + 2) % X.length]}`.repeat(2).slice(0, 240),
  }));
}
const HISTORY = fakeHistory();
const SAVED = toSaved([], [{ id: 'r1', kind: 'link', title: 'Library opening hours', url: 'https://example.org/library' }, { id: 'r2', kind: 'file', title: 'Lease form scan', url: '/home/me/docs/lease.pdf', archived: true }], [], [], [], [], [{ id: 'P-011', topic: 'Form for the driving test' }]);

/** `#/preview/find` is the sheet as it opens, `find-q-<text>` with something typed, `find-closed` Today with its button. */
export function FindPreview({ which, cards, drafts, now, behind }: { /** The screen under the sheet, Today when left out. */ behind?: ReactNode; which: string; cards: Card[]; drafts: Draft[]; now: Date }) {
  const [open, setOpen] = useState(!which.startsWith('find-closed'));
  const [shelf, setShelf] = useState(which.startsWith('find-shelf'));
  const [went, setWent] = useState('');
  useEffect(() => { const on = (e: Event) => { setShelf(onShelf(e)); setOpen(true); }; window.addEventListener(FIND_EVENT, on); return () => window.removeEventListener(FIND_EVENT, on); }, []);
  try { if (which === 'find') window.localStorage.setItem('nexo-recent:preview', JSON.stringify([{ key: 'card:b', title: 'x', href: '#/card/b' }, { key: 'go:#/kaji/money', title: 'Money', href: '#/kaji/money' }, { key: 'card:h4', title: 'x', href: '#/card/h4' }])); } catch { /* ignore */ }
  return (
    <>
      <ToastHost />
      {behind ?? <><Today cards={cards} now={now} fromCache={false} onDone={() => {}} onLater={() => {}} onCallNexo={() => {}} onJoin={() => {}} />
      <TabBar current="today" draftCount={drafts.length} /></>}
      <output id="find-went" hidden>{went}</output>
      {open ? <FindSheet uid="preview" cards={cards} drafts={drafts} now={now} history={HISTORY} shelf={shelf} saved={SAVED} initial={which.startsWith('find-q-') ? decodeURIComponent(which.slice(7)) : which.startsWith('find-shelf-') ? decodeURIComponent(which.slice(11)) : ''}
        onGo={(h) => setWent(h)} onClose={() => setOpen(false)}
        doers={{ newCard: (t) => { setWent(`new:${t ?? ''}`); }, callNexo: () => flash('Nexo called'), checkMail: () => flash('Nexo called, mail check included'), settings: { theme: 'auto', compact: false, start: 'today', sky: 'subtle', study: 30, desk: 'one' }, onSettings: () => {} }} /> : null}
    </>
  );
}

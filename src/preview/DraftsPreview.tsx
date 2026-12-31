import { useEffect, useRef, useState } from 'react';
import { Drafts } from '../Drafts';
import type { EditRequest } from '../modules/fude/edits';
import { syncStore } from '../SyncLine';
import type { Card, CardFile, Draft } from '../types';
import { draftCards, draftsFixture } from './draftsFixture';

/** `#/preview/drafts-day`: one of each kind of draft, and every press works on the fixture. What it did is on window.__did.
 * `drafts-open-s1` has that one open, `drafts-more-s1` with More pressed. */
export function DraftsPreview({ cards, thumbs, which, two }: { two?: boolean; cards: Card[]; thumbs: CardFile[]; which: string }) {
  const [asked] = useState(() => { const id = /^drafts-(?:open|more)-(.+)$/.exec(which)?.[1]; return id ? { id } : undefined; });
  useEffect(() => { if (which.startsWith('drafts-more-')) [...document.querySelectorAll('button')].find((b) => b.textContent === 'More')?.click(); }, [which]);
  const [ds, setDs] = useState<Draft[]>(() => draftsFixture());
  const [outbox] = useState(syncStore);
  const subs = useRef(new Map<string, (r: EditRequest | null) => void>());
  const did = (...x: unknown[]) => { const w = window as unknown as { __did?: unknown[] }; (w.__did ??= []).push(x); };
  const put = (id: string, x: Partial<Draft>) => setDs((all) => all.map((d) => (d.id === id ? { ...d, ...x } : d)));
  const now = () => new Date().toISOString();
  // `drafts-open-s1` with `__refuse()`: the PC did not take his last edit of s1.
  (window as unknown as { __refuse?: unknown }).__refuse = (id: string) => { const d = draftsFixture().find((x) => x.id === id); put(id, { text: d?.text ?? '' }); outbox.set({ outbox: { failed: [{ cardId: d?.linkedNote ?? null, kind: 'draft', at: now() }] } }); };
  // `__lands(id, text)`: a new text from Nexo, as if it had just arrived.
  (window as unknown as { __lands?: unknown }).__lands = (id: string, text: string) => put(id, { text, status: 'drafted', revise: null as never, revisedAt: now() });
  return <Drafts two={two} asked={asked} drafts={ds} cards={[...draftCards(), ...cards]} watchPics={(_id, on) => { on(thumbs); return () => {}; }}
    onCopied={(id) => { did('copied', id); put(id, { copiedAt: now() }); }}
    onSent={(id) => { did('sent', id); put(id, { status: 'sent', sentAt: now(), sentVia: 'elsewhere' }); }}
    onDiscard={(id) => { did('discard', id); setDs((all) => all.filter((d) => d.id !== id)); }}
    onSend={(d) => { did('send', d.id); put(d.id, { sendRequestedAt: now() }); }}
    outbox={outbox} onEdit={(d, t, was) => { did('edit', d.id, t, was); put(d.id, { text: t, editedAt: now(), status: 'drafted' }); }}
    onRevise={(d, t) => { did('revise', d.id, t); put(d.id, { revise: { text: t, at: now(), by: 'eduardo' } }); }}
    onAnswer={(d, t) => { did('answer', d.id, t); put(d.id, { answeredAt: now() }); }}
    onRecipients={(d, l) => { did('to', d.id, l); put(d.id, l); }}
    onMailCheck={() => { did('mail'); }} onDetach={() => {}} onAttachExisting={() => {}} onUpload={async () => {}}
    watchEdits={(id, on) => { subs.current.set(id, on); on(null); return () => { subs.current.delete(id); }; }}
    onClearEdits={(id) => { subs.current.get(id)?.(null); }}
    onAskEdits={async (d, list) => {
      did('ask', d.id, list);
      const text = d.text ?? '';
      subs.current.get(d.id)?.({ status: 'working', text, instructions: list, at: now() });
      window.setTimeout(() => subs.current.get(d.id)?.({ status: 'ready', text, instructions: list, at: now(), result: text.replace('works well for me', 'works for me'), items: [{ n: 1, instruction: list.slice(0, 60), status: 'applied', note: '' }] }), 700);
    }} />;
}

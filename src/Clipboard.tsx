import { useEffect, useRef, useState } from 'react';
import { bringLabel } from './Checklists';
import { FactRows } from './KeyFacts';
import { clipsAt, clipWhen, type Clip } from './nowclips';
import { BringList } from './TripTicket';
import type { Card, CardFile } from './types';

interface Ticks {
  onItem?: ((card: Card, itemId: string, done: boolean) => void) | undefined;
  onBring?: ((card: Card, index: number, got: boolean) => void) | undefined;
}

/** Facts shown before "more": the rent card has four, a trip day can have ten. */
const FACTS = 4;

/** The picture alone on white, as large as the phone allows, for a scanner or a clerk. The screen stays on while it is open. */
function FullPicture({ src, name, onClose }: { src: string; name: string; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
    let lock: WakeLockSentinel | undefined;
    let gone = false;
    navigator.wakeLock?.request('screen').then((l) => { if (gone) void l.release(); else lock = l; }).catch(() => { /* low battery or unsupported */ });
    return () => { gone = true; void lock?.release(); };
  }, []);
  return (
    <dialog ref={ref} className="clip-full" aria-label={name} onClose={() => close.current()} onClick={() => ref.current?.close()}>
      <img src={src} alt={name} />
      <p>Turn the screen brightness up. Tap to close.</p>
    </dialog>
  );
}

function ClipCard({ clip, now, thumbs, onOpen, onItem, onBring, bare }: { clip: Clip; now: Date; bare: boolean; thumbs: Record<string, string>; onOpen: (src: string, name: string) => void } & Ticks) {
  const [all, setAll] = useState(false);
  const { card, pics, facts, links, items, bring } = clip;
  const more = facts.length - FACTS;
  return (
    <article className="clip">
      {bare ? null : <a className="clip-title" href={`#/card/${card.id}`}><span className="lab">{clipWhen(clip, now)}</span><b>{card.title ?? card.id}</b></a>}
      {pics.map((f) => {
        const src = thumbs[f.id] ?? f.thumb;
        const name = f.name ?? 'Picture';
        return src
          ? <button key={f.id} type="button" className="clip-pic" aria-label={`${name}. Tap for full screen`} onClick={() => onOpen(src, name)}><img src={src} alt="" /></button>
          : <p key={f.id} className="clip-wait mut">{name}: loading</p>;
      })}
      {facts.length ? <ul className="props"><FactRows facts={all ? facts : facts.slice(0, FACTS)} /></ul> : null}
      {more > 0 ? <button type="button" className="chip-btn small" aria-expanded={all} onClick={() => setAll(!all)}>{all ? 'Show fewer' : `${more} more`}</button> : null}
      <BringList items={bring} label={bringLabel(card)} onTick={onBring ? (i, got) => onBring(card, i, got) : undefined} />
      <BringList items={items} label="Checklist" onTick={onItem ? (i, got) => { const it = items[i]; if (it) onItem(card, it.id, got); } : undefined} />
      {links.length ? <div className="clip-links">{links.map((l) => <a key={l.href} className="chip-btn link" href={l.href} target="_blank" rel="noopener noreferrer">{l.text}</a>)}</div> : null}
    </article>
  );
}

/**
 * The Clipboard block. The pictures come from `cards/{id}/files`, which Firestore keeps on the phone once read, so the
 * subscription also covers cards up to a day and a half ahead: "sometimes my internet connection is slow", and the
 * counter is the worst place to find that out.
 */
export function Clipboard({ cards, now, watchPics, onItem, onBring, bare = false }: { cards: Card[]; now: Date; /** Inside the panel of the one card it is about: no heading and no title of its own. */ bare?: boolean; watchPics?: ((cardId: string, on: (f: CardFile[]) => void) => () => void) | undefined } & Ticks) {
  const { shown, prefetch } = clipsAt(cards, now);
  const [thumbs, setThumbs] = useState<Record<string, string>>({});
  const [full, setFull] = useState<{ src: string; name: string } | null>(null);
  const watch = useRef(watchPics);
  watch.current = watchPics;
  const key = prefetch.join(' ');
  useEffect(() => {
    const stops = key.split(' ').filter(Boolean).map((id) => watch.current?.(id, (fs) => {
      setThumbs((t) => ({ ...t, ...Object.fromEntries(fs.flatMap((f) => (f.thumb ? [[f.id, f.thumb]] : []))) }));
    }));
    return () => stops.forEach((s) => s?.());
  }, [key]);
  if (shown.length === 0 && !full) return null;
  return (
    <section className={bare ? 'clip-bare' : 'clipboard'} aria-label="Clipboard">
      {bare ? null : <h2 className="strip-head">Clipboard</h2>}
      {shown.map((c) => <ClipCard key={c.card.id} clip={c} now={now} thumbs={thumbs} onOpen={(src, name) => setFull({ src, name })} onItem={onItem} onBring={onBring} bare={bare} />)}
      {full ? <FullPicture src={full.src} name={full.name} onClose={() => setFull(null)} /> : null}
    </section>
  );
}

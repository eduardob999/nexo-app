import { useEffect, useState } from 'react';
import { trend, type SharedNight } from './sharedsleep';
import {
  addItem, claimable, fmt, leisureToday, removeItem, seedItems, toggleItem, until,
  type FreeDoc, type LeisureItem, type LKind, type Who,
} from './leisure';
import { saveLeisure, watchLeisure } from './store';
import type { KajiData } from './ui';
import { memberColor, taskName } from './view';

function lastNightKey(now: number): string {
  const d = new Date(now);
  if (d.getHours() < 12) d.setDate(d.getDate() - 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export interface LeisurePreview { items: LeisureItem[]; free: FreeDoc | null }

/** The list and the free games, live, or the preview's fixture. The list is seeded once with what they named on the card. */
function useLeisure(data: KajiData, preview?: LeisurePreview): { items: LeisureItem[] | null; free: FreeDoc | null; save: (i: LeisureItem[]) => void } {
  const [items, setItems] = useState<LeisureItem[] | null>(preview?.items ?? null);
  const [free, setFree] = useState<FreeDoc | null>(preview?.free ?? null);
  const him = data.members[0]?.uid ?? null;
  const her = data.members[1]?.uid ?? null;
  useEffect(() => {
    if (preview || !data.hid) return;
    return watchLeisure(data.hid, (list, f) => {
      setFree(f);
      if (list) setItems(list.items);
      else { const seed = seedItems(him, her, Date.now()); setItems(seed); void saveLeisure(data.hid, seed).catch(() => {}); }
    });
  }, [data.hid, preview, him, her]);
  const save = (next: LeisureItem[]) => { setItems(next); if (!preview && data.hid) void saveLeisure(data.hid, next).catch(() => {}); };
  return { items, free, save };
}

/**
 * Kaji > Leisure (his words, 2026-12-20, nmxvw6i8x14d): play time is part of the week, not what is left of it. Tonight's protected
 * block from their real bedtimes, the games free to claim now, and one short list of what each of them is playing or watching.
 */
export function LeisureTab({ data, shared, preview }: { data: KajiData; shared: SharedNight[]; preview?: LeisurePreview }) {
  const { items, free, save } = useLeisure(data, preview);
  const [title, setTitle] = useState('');
  const [who, setWho] = useState<Who>('both');
  const [kind, setKind] = useState<LKind>('game');
  const last = lastNightKey(data.now);
  const beds = data.members.map((m) => trend(shared, m.uid, last).bed);
  const today = leisureToday(data.now, beds, data.plan);
  const games = claimable(free, data.now);
  const byId = new Map(data.tasks.map((t) => [t.id, t]));
  const nameOf = (uid: Who) => (uid === 'both' ? 'Both' : data.members.find((m) => m.uid === uid)?.name ?? '');
  const colorOf = (uid: Who) => { const i = data.members.findIndex((m) => m.uid === uid); return i >= 0 ? memberColor(i) : 'var(--muted)'; };
  const open = (items ?? []).filter((i) => !i.done);
  const done = (items ?? []).filter((i) => i.done);

  return (
    <>
      <div className="panel kaji-bal">
        {today.blocks.length ? today.blocks.map((b) => (
          <div key={b.label} className="kaji-leisure-block">
            <span className="mut">{b.label}</span>
            <b className="kaji-leisure-time">{fmt(b.start)} to {fmt(b.end)}</b>
          </div>
        )) : <p className="kaji-line">Today's play time is over. Tomorrow's starts at 20:30.</p>}
        <small className="mut">Kept free for play. It ends half an hour before {fmt(today.bed)}, the earlier of your usual bedtimes.</small>
        {today.clashes.length ? (
          <p className="kaji-line kaji-leisure-clash">
            {today.clashes.map((c) => `${taskName(byId.get(c.item.taskId), 'en', c.item.taskId)} at ${c.at}`).join(', ')} {today.clashes.length === 1 ? 'falls' : 'fall'} inside it. Do {today.clashes.length === 1 ? 'it' : 'them'} before and the time stays free.
          </p>
        ) : null}
      </div>

      <h2 className="group-title">Free to claim</h2>
      {games.length ? (
        <div className="panel kaji-leisure-list">
          {games.map((g) => (
            <a key={g.id} className="kaji-leisure-game" href={g.url} target="_blank" rel="noreferrer">
              <span><b>{g.title}</b><small className="mut">{g.store} · free {until(g.end)}</small></span>
              <span className="chip-btn small">Claim</span>
            </a>
          ))}
          {free?.upcoming.length ? <small className="mut">Next: {free.upcoming.map((u) => u.title).join(', ')} from {until(free.upcoming[0]!.start).replace('until ', '')}.</small> : null}
        </div>
      ) : <p className="empty">{free ? 'Nothing free to claim right now.' : 'The free games list has not been read yet.'}</p>}
      <p className="mut kaji-line kaji-stat-about">Epic Games Store, checked twice a day. A card reaches you when something new is free. Claiming needs your own sign in.</p>

      <h2 className="group-title">Playing and watching</h2>
      <div className="panel kaji-leisure-list">
        {items === null ? <small className="mut">Loading…</small> : open.length === 0 ? <small className="mut">Nothing on the list.</small> : null}
        {open.map((i) => (
          <div key={i.id} className="kaji-leisure-item">
            <button type="button" className="kaji-leisure-check" aria-label={`Finished ${i.title}`} onClick={() => save(toggleItem(items ?? [], i.id))} />
            <span><b>{i.title}</b><small className="mut"><i className="kaji-dot" style={{ background: colorOf(i.who) }} /> {nameOf(i.who)} · {i.kind === 'game' ? 'game' : 'watch'}</small></span>
            <button type="button" className="chip-btn small" aria-label={`Remove ${i.title}`} onClick={() => save(removeItem(items ?? [], i.id))}>×</button>
          </div>
        ))}
        <form className="kaji-leisure-add" onSubmit={(e) => { e.preventDefault(); save(addItem(items ?? [], title, who, kind, Date.now())); setTitle(''); }}>
          <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Add a game or a show" aria-label="Title" />
          <div className="kaji-chips">
            {(['both', ...data.members.map((m) => m.uid)] as Who[]).map((u) => <button key={u} type="button" className="chip-btn small" aria-pressed={who === u} onClick={() => setWho(u)}>{nameOf(u)}</button>)}
            <button type="button" className="chip-btn small" aria-pressed={kind === 'game'} onClick={() => setKind('game')}>Game</button>
            <button type="button" className="chip-btn small" aria-pressed={kind === 'show'} onClick={() => setKind('show')}>Watch</button>
            <button type="submit" className="chip-btn small" disabled={!title.trim()}>Add</button>
          </div>
        </form>
      </div>
      {done.length ? <p className="mut kaji-line kaji-stat-about">Finished: {done.map((i) => i.title).join(', ')}.</p> : null}
    </>
  );
}

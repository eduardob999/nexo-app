import { useEffect, useState } from 'react';
import './shelf.css';
import { openFind } from './find/FindButton';
import { Glyph } from './find/Glyph';
import { areaOf, areasUsed, lastSeen, markSeen, newestFirst, WHATS_NEW, type Area, type NewThing } from './whatsnew';

function Row({ x, fresh }: { x: NewThing; fresh: boolean }) {
  const inside = (
    <>
      <i className="sh-glyph"><Glyph name={areaOf(x.area).icon} size={20} /></i>
      <span><b>{x.title}{fresh ? <em className="wn-tag"> New</em> : null}</b><small>{x.text}</small></span>
    </>
  );
  return <li>{x.href ? <a className="sh-main" href={x.href} onClick={(e) => { if (x.href === '#/search') { e.preventDefault(); openFind(); } }}>{inside}<span className="wn-go" aria-hidden="true">›</span></a> : <div className="sh-main">{inside}</div>}</li>;
}

/** Kept while the app stays open, so opening a line and coming back changes neither the filter nor the marks. */
const kept: { uid?: string; seen: string; area: Area | null } = { seen: '', area: null };

/** What changed in his apps, each line opening the thing itself. */
export function WhatsNew({ uid, items = WHATS_NEW }: { uid: string; items?: readonly NewThing[] }) {
  const [area, setArea] = useState<Area | null>(kept.uid === uid ? kept.area : null);
  const [seen] = useState(() => { if (kept.uid !== uid) Object.assign(kept, { uid, seen: lastSeen(uid), area: null }); return kept.seen; });
  const show = (a: Area | null) => { kept.area = a; setArea(a); };
  useEffect(() => markSeen(uid, items), [uid, items]);
  const all = newestFirst(items);
  const top = area ? [] : all.filter((x) => x.top);
  const rest = area ? all.filter((x) => x.area === area) : all.filter((x) => !x.top);
  const list = (rows: NewThing[]) => <ul className="sh-list">{rows.map((x) => <Row key={x.at + x.title} x={x} fresh={!!seen && x.at > seen} />)}</ul>;
  return (
    <main className="screen">
      <header className="top"><div><span className="kicker">YOUR APPS</span><h1>What’s new</h1></div></header>
      <div className="sh-tabs wn-tabs" role="group" aria-label="Show one app">
        <button aria-pressed={!area} onClick={() => show(null)}>All<span>{all.length}</span></button>
        {areasUsed(all).map((a) => <button key={a.id} aria-pressed={area === a.id} onClick={() => show(a.id)}>{a.label}<span>{all.filter((x) => x.area === a.id).length}</span></button>)}
      </div>
      {top.length ? <><h2 className="sh-group">Try these first</h2>{list(top)}<h2 className="sh-group">Everything else, newest first</h2></> : null}
      {list(rest)}
    </main>
  );
}

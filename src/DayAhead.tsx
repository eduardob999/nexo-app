import { hm } from './agenda';
import { dayAhead, type Ahead, type AheadEvent } from './dayahead';
import type { TodayInfo } from './strip';
import type { Card } from './types';
import './dayahead.css';

const KIND: Record<AheadEvent['kind'], string> = { event: '', leave: 'Leave for ', back: 'Head back from ', due: 'Due ' };

/** The hours left in the day as one picture: daylight, felt temperature, rain, and his things where they fall. */
function Chart({ a }: { a: Ahead }) {
  const x = (m: number) => Math.max(0, Math.min(100, ((m - a.from) / (a.to - a.from)) * 100));
  const temps = a.hours.map((h) => h.feels).filter((v): v is number => v !== null);
  const lo = Math.min(...temps);
  const hi = Math.max(...temps);
  const y = (v: number) => 46 - ((v - lo) / Math.max(4, hi - lo)) * 30;
  const pts = a.hours.filter((h) => h.feels !== null).map((h) => ({ m: h.h * 60 + 30, v: h.feels as number }));
  const path = pts.map((p, i) => `${i ? 'L' : 'M'}${x(p.m).toFixed(2)} ${y(p.v).toFixed(2)}`).join(' ');
  const marks = [pts.find((p) => p.v === hi), [...pts].reverse().find((p) => p.v === lo)].filter((p, i, all) => !!p && all.findIndex((q) => q?.v === p.v) === i) as { m: number; v: number }[];
  const step = a.to - a.from > 12 * 60 ? 180 : 120;
  const ticks = [];
  for (let m = Math.ceil(a.from / step) * step; m < a.to; m += step) ticks.push(m);
  return (
    <div className="da-chart" aria-hidden="true">
      <div className="da-sky">
        {a.rise > a.from ? <span className="da-night" style={{ left: 0, width: `${x(a.rise)}%` }} /> : null}
        <span className="da-night" style={{ left: `${x(a.set)}%`, right: 0 }} />
        {a.hours.map((h) => (h.pop !== null && h.pop >= 20
          ? <span key={h.h} className={`da-rain ${h.pop >= 50 ? 'wet' : ''}`} style={{ left: `${x(h.h * 60)}%`, width: `${x(h.h * 60 + 60) - x(h.h * 60)}%`, height: `${h.pop * 0.4}%` }} />
          : null))}
        {a.events.map((e, i) => <span key={`${e.id}${e.kind}`} className={`da-span ${e.kind}`} style={{ left: `${x(e.at)}%`, width: `${Math.max(0.8, x(e.end ?? e.at) - x(e.at))}%` }}><b>{i + 1}</b></span>)}
        {path ? <svg viewBox="0 0 100 60" preserveAspectRatio="none"><path d={path} /></svg> : null}
        {marks.map((p) => <span key={p.v} className="da-temp num" style={{ left: `clamp(16px, ${x(p.m)}%, 100% - 16px)`, top: `${(y(p.v) / 60) * 100}%` }}>{p.v}°</span>)}
        {a.now !== null ? <span className="da-now" style={{ left: `${x(a.now)}%` }} /> : null}
        {a.set > a.from ? <span className="da-set num" style={{ left: `clamp(0px, ${x(a.set)}%, 100% - 62px)` }}>sunset {hm(a.set)}</span> : null}
      </div>
      <div className="da-axis num">{ticks.map((m) => <span key={m} style={{ left: `${x(m)}%` }}>{hm(m).slice(0, 2)}</span>)}</div>
    </div>
  );
}

export function DayAhead({ cards, info, now }: { cards: Card[]; info: TodayInfo | null | undefined; now: Date }) {
  const a = dayAhead(cards, info, now);
  return (
    <section className="dayahead" aria-label={a.tomorrow ? 'Tomorrow' : 'The rest of today'}>
      <h2>{a.tomorrow ? 'Tomorrow' : 'Rest of today'}</h2>
      {a.lines.length ? <ul className="da-lines">{a.lines.map((l) => <li key={l.text} className={l.tone}>{l.text}</li>)}</ul> : null}
      <Chart a={a} />
      {a.events.length ? (
        <ol className="da-events">
          {a.events.map((e, i) => (
            <li key={`${e.id}${e.kind}`}>
              <a href={`#/card/${e.id}`}>
                <i className={`da-num ${e.kind}`}>{i + 1}</i>
                <b className="num">{e.time}</b>
                <span className="da-title">{KIND[e.kind]}{e.title}</span>
                {e.feels !== null ? <span className="da-wx num">{e.feels}°{e.pop !== null && e.pop >= 30 ? <em> {e.pop}%</em> : null}</span> : null}
              </a>
            </li>
          ))}
        </ol>
      ) : <p className="da-none">{a.tomorrow ? 'Nothing at a set time.' : 'Nothing else at a set time.'}</p>}
    </section>
  );
}

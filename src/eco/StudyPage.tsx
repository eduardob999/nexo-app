import { useMemo, useState, type PointerEvent, type ReactNode } from 'react';
import { auth } from '../firebase';
import { FindButton } from '../find/FindButton';
import type { Card } from '../types';
import { ECO_APPS, type EcoStudyApp } from './contract';
import { accuracies, count, dueAhead, fmt, HEAT_WEEKS, heatmap, studyDays, studyStreak, weakItems, weekLine, weekRows, withHistory, type DueDay, type Heat, type StudyDay } from './insight';
import { EcoTile } from './EcoTile';
import { jaRuns } from './ja';
import { bufferLine, type StudySummaries } from './plan';
import { StudyBlock } from './Study';
import { ecoView, useEco, withFromNexo } from './useEco';
import './study.css';

const nameOf = (a: EcoStudyApp) => ECO_APPS[a].name;
const both = (apps: EcoStudyApp[]) => apps.map(nameOf).join(' and ');
const pct = (x: number) => `${Math.round(x * 100)}%`;

/**
 * Kanjiba and JLPT as one picture (#/study). It reads the listener Today already holds, so opening it costs nothing.
 * A section whose fields no app has sent is left out, not drawn empty. Marks are SVG, words are HTML, and a tap on a mark
 * writes its numbers out under the chart, where the buttons step day by day.
 */
export function StudyPage({ cards }: { cards: Card[] }) {
  const { docs, now, uid } = useEco(auth.currentUser?.uid);
  // The clock ticks every minute; the charts only change with the day or the docs.
  const minute = Math.floor(now / 60_000);
  const x = useMemo(() => {
    const s: StudySummaries = docs;
    const at = minute * 60_000;
    return {
      heat: heatmap(s, at), days: studyDays(s), apps: withHistory(s), week: weekLine(s, at), weeks: weekRows(s, at), streak: studyStreak(s, at),
      due: dueAhead(s, 'kanjiba', at), right: accuracies(s), weak: weakItems(s), buffer: bufferLine(s.kanjiba),
    };
  }, [docs, minute]);
  if (!uid) return null;
  return (
    <main className="screen study-page">
      <header className="top"><div><span className="kicker">KANJIBA AND JLPT</span><h1>Study</h1></div><FindButton /></header>
      <StudyBlock cards={cards} page />
      {x.heat ? (
        <Section id="days" title={`Answers, ${HEAT_WEEKS} weeks`} note={both(x.apps)}>
          <HeatChart key={x.heat.cells.at(-1)?.day} heat={x.heat} days={x.days} apps={x.apps} />
          {x.week ? <p className="sp-week num">{x.week}</p> : null}
          <Table title="Week by week" head={['Week from', 'Answers', 'Days', 'Right first time']}
            rows={x.weeks.map((w) => [fmt(w.from, { day: 'numeric', month: 'short' }), w.n.toLocaleString('en-US'), `${w.days}`, pct(w.right / w.n)])} />
        </Section>
      ) : null}
      {x.streak ? (
        <Section id="streak" title="Streak" note="Either app counts">
          <dl className="sp-figs">
            <div><dd>{x.streak.days}</dd><dt>{x.streak.days === 1 ? 'day' : 'days'} in a row</dt></div>
            {x.streak.longest ? <div className="quiet"><dd>{x.streak.longest}</dd><dt>longest in {HEAT_WEEKS} weeks</dt></div> : null}
          </dl>
          {x.streak.today ? null : <p className="sp-line">{x.streak.days ? 'No answers yet today' : x.streak.last ? `Last answer ${fmt(x.streak.last)}` : ''}</p>}
        </Section>
      ) : null}
      {x.due.length ? (
        <Section id="due" title={`Reviews due, next ${x.due.length} days`} note={nameOf('kanjiba')}>
          <DueChart key={x.due[0]?.day} days={x.due} />
          <Table title="Day by day" head={['Day', 'Due']} rows={x.due.map((d) => [fmt(d.day), d.n.toLocaleString('en-US')])} />
        </Section>
      ) : null}
      {x.right.length ? (
        <Section id="right" title="Right first time, 30 days">
          <ul className="sp-right">
            {x.right.map((r) => (
              <li key={r.app} data-app={r.app}>
                <span>{nameOf(r.app)}</span>
                <svg viewBox="0 0 100 8" preserveAspectRatio="none" aria-hidden="true"><rect className="track" width="100" height="8" /><rect className="fill" width={r.share * 100} height="8" /></svg>
                <b className="num">{pct(r.share)}</b>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}
      {x.weak.length ? (
        <Section id="weak" title="Missed most">
          <ul className="sp-weak">
            {x.weak.map((w) => (
              <li key={`${w.app}:${w.href}:${w.label}`} data-app={w.app}>
                <a href={withFromNexo(w.href)}>
                  <b>{jaRuns(w.label).map((r, i) => (r.ja ? <span key={i} lang="ja">{r.text}</span> : r.text))}</b>
                  <span><small className="app">{nameOf(w.app)}</small><small>{w.note}</small></span>
                </a>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}
      {docs.guitar ? <EcoTile v={ecoView(docs.guitar, now)} where="browse" /> : null}
      {x.buffer ? <Section id="buffer" title="Backlog" note={nameOf('kanjiba')}><p className="sp-buffer num">{x.buffer}</p></Section> : null}
    </main>
  );
}

function Section({ id, title, note, children }: { id: string; title: string; note?: string; children: ReactNode }) {
  return (
    <section className="sp-sec" aria-labelledby={`sp-${id}`}>
      <div className="sp-head"><h2 id={`sp-${id}`}>{title}</h2>{note ? <span>{note}</span> : null}</div>
      {children}
    </section>
  );
}

function Table({ title, head, rows }: { title: string; head: string[]; rows: string[][] }) {
  return (
    <details className="sp-table">
      <summary>{title}</summary>
      <table className="num">
        <thead><tr>{head.map((h) => <th key={h} scope="col">{h}</th>)}</tr></thead>
        <tbody>{rows.map((r) => <tr key={r[0]}>{r.map((c, i) => (i ? <td key={i}>{c}</td> : <th key={i} scope="row">{c}</th>))}</tr>)}</tbody>
      </table>
    </details>
  );
}

/** The chosen day in words, with a step either way: a cell is a third of a thumb wide, so it cannot be the only target. */
function Readout({ i, last, onStep, title, children }: { i: number; last: number; onStep: (i: number) => void; title: string; children: ReactNode }) {
  const arrow = (d: string) => <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>;
  return (
    <div className="sp-read">
      <button type="button" aria-label="Day before" disabled={i <= 0} onClick={() => onStep(i - 1)}>{arrow('m15 5-7 7 7 7')}</button>
      <p role="status"><b>{title}</b><span className="num">{children}</span></p>
      <button type="button" aria-label="Day after" disabled={i >= last} onClick={() => onStep(i + 1)}>{arrow('m9 5 7 7-7 7')}</button>
    </div>
  );
}

/** Taps choose; a mouse passing over previews and leaves the choice as it was. */
function usePick(first: number, at: (e: PointerEvent<SVGSVGElement>) => number | null) {
  const [chosen, setChosen] = useState(first);
  const [over, setOver] = useState<number | null>(null);
  return {
    i: over ?? chosen,
    choose: (i: number) => { setOver(null); setChosen(i); },
    on: {
      onPointerUp: (e: PointerEvent<SVGSVGElement>) => { const i = at(e); if (i != null) setChosen(i); },
      onPointerMove: (e: PointerEvent<SVGSVGElement>) => { if (e.pointerType === 'mouse') setOver(at(e)); },
      onPointerLeave: () => setOver(null),
    },
  };
}
const where = (e: PointerEvent<SVGSVGElement>, cols: number, rows: number) => {
  const b = e.currentTarget.getBoundingClientRect();
  const col = Math.floor(((e.clientX - b.left) / b.width) * cols);
  const row = Math.floor(((e.clientY - b.top) / b.height) * rows);
  return col < 0 || row < 0 || col >= cols || row >= rows ? null : { col, row };
};

const S = 20;
const GAP = 3;
function HeatChart({ heat, days, apps }: { heat: Heat; days: Map<string, StudyDay>; apps: EcoStudyApp[] }) {
  const last = heat.cells.length - 1;
  const { i, choose, on } = usePick(last, (e) => { const c = where(e, HEAT_WEEKS, 7); const k = c ? c.col * 7 + c.row : -1; return k >= 0 && k <= last ? k : null; });
  const cell = heat.cells[i] ?? heat.cells[last]!;
  const day = days.get(cell.day);
  const split = apps.length > 1 ? apps.map((a) => `${nameOf(a)} ${(day?.by[a]?.n ?? 0).toLocaleString('en-US')}`).join(' · ') : '';
  return (
    <>
      <div className="sp-heat">
        <div className="sp-months" aria-hidden="true">{heat.months.map((m) => <span key={m.col} style={{ insetInlineStart: `${(m.col / HEAT_WEEKS) * 100}%` }}>{m.label}</span>)}</div>
        <div className="sp-rows" aria-hidden="true"><span>Mon</span><span>Wed</span><span>Fri</span></div>
        <svg viewBox={`0 0 ${HEAT_WEEKS * S} ${7 * S}`} role="img" aria-label={`${count(heat.total, 'answer')} on ${count(heat.active, 'day')} in the last ${HEAT_WEEKS} weeks`} {...on}>
          {heat.cells.map((c) => <rect key={c.day} className={`l${c.level}`} x={c.col * S + GAP / 2} y={c.row * S + GAP / 2} width={S - GAP} height={S - GAP} rx="4" />)}
          <rect className="pick" x={cell.col * S + 0.75} y={cell.row * S + 0.75} width={S - 1.5} height={S - 1.5} rx="5" />
        </svg>
      </div>
      <Readout i={i} last={last} onStep={choose} title={fmt(cell.day)}>{cell.n ? count(cell.n, 'answer') : 'No answers'}{cell.n && split ? <><br />{split}</> : null}</Readout>
      <ul className="sp-legend num" aria-label="Answers a day">{heat.legend.map((l, k) => <li key={l}><i data-l={k + 1} />{l}</li>)}<li>a day</li></ul>
    </>
  );
}

const W = 24;
const H = 96;
function DueChart({ days }: { days: DueDay[] }) {
  const last = days.length - 1;
  const { i, choose, on } = usePick(0, (e) => where(e, days.length, 1)?.col ?? null);
  const max = Math.max(1, ...days.map((d) => d.n));
  const top = days.findIndex((d) => d.n === max);
  const d = days[i] ?? days[0]!;
  const total = days.reduce((t, y) => t + y.n, 0);
  return (
    <>
      <div className="sp-due" style={{ gridTemplateColumns: `repeat(${days.length}, 1fr)` }}>
        <div className="sp-max num" aria-hidden="true">{top >= 0 ? <span style={{ insetInlineStart: `${((top + 0.5) / days.length) * 100}%` }}>{max.toLocaleString('en-US')}</span> : null}</div>
        <svg viewBox={`0 0 ${days.length * W} ${H}`} preserveAspectRatio="none" role="img" aria-label={`${count(total, 'review')} due over ${count(days.length, 'day')}, ${days[0]!.n.toLocaleString('en-US')} of them today`} {...on}>
          <rect className="band" x={i * W} width={W} height={H} />
          {days.map((y, k) => { const h = y.n ? Math.max(3, (y.n / max) * H) : 0; const r = Math.min(4, h); return h ? <path key={y.day} className={k === i ? 'on' : ''} d={`M${k * W + 3} ${H}V${H - h + r}q0-${r} ${r}-${r}h${W - 6 - 2 * r}q${r} 0 ${r} ${r}V${H}z`} /> : null; })}
        </svg>
        {days.map((y, k) => <span key={y.day} className="sp-tick num" aria-hidden="true">{k % 2 ? '' : Number(y.day.slice(8))}</span>)}
      </div>
      <Readout i={i} last={last} onStep={choose} title={i === 0 ? `Today, ${fmt(d.day)}` : fmt(d.day)}>{d.n ? `${count(d.n, 'review')} due` : 'Nothing due'}</Readout>
    </>
  );
}

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { parseYen, yen } from './money';
import { addDays, addMonths, dayName, jstDay, largest, monthName, monthSpend, pace, parseHave, shopOf, ticks, trend, untilPayday, unusual, type Have } from './moneyview';
import type { Alloc, Receipt } from './types';
import { Sheet } from './ui/Sheet';

interface Props {
  allocations: Alloc[];
  receipts: Receipt[];
  paydays?: readonly string[] | undefined;
  /** False until the list and the receipts have been read: no figure is shown before that. */
  ready: boolean;
  /** The list or the receipts could not be read. */
  failed?: boolean | undefined;
  /** Whose phone copy of "what I have" this is. */
  owner: string;
  onReceipt?: ((r: { amount: number; cat: string; vendor: string }) => void) | undefined;
  onDeleteReceipt?: ((r: Receipt) => void) | undefined;
  /** The lines of a scanned receipt, drawn by the Money screen. */
  detail: (r: Receipt) => ReactNode;
  now?: Date | undefined;
  /** Preview only. */
  startHave?: Have | undefined;
}

type Drill = { title: string; about?: string; total: number } & ({ receipts: Receipt[] } | { lines: Alloc[] });
export const QUICK_CATS = ['food', 'transport', 'supplies', 'health', 'fees', 'other'];

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const clock = (ms: number) => new Date(ms + 9 * 3_600_000).toISOString().slice(11, 16);
/** "1 to 24 Nov", or "1 Nov" on the first. */
const span = (to: string) => (to.endsWith('-01') ? dayName(to) : `1 to ${dayName(to)}`);

function readHave(owner: string): Have | null {
  try { return parseHave(window.localStorage.getItem(`nexo-have-${owner}`)); } catch { return null; }
}
function writeHave(owner: string, h: Have | null): void {
  try { if (h) window.localStorage.setItem(`nexo-have-${owner}`, JSON.stringify(h)); else window.localStorage.removeItem(`nexo-have-${owner}`); } catch { /* storage blocked: kept until the screen closes */ }
}

/** What is left, what is still to pay, and where the money went, from the set-aside list and the receipts on this screen. */
export function MoneyOverview({ allocations, receipts, paydays, ready, failed, owner, onReceipt, onDeleteReceipt, detail, now = new Date(), startHave }: Props) {
  const [drill, setDrill] = useState<Drill | null>(null);
  const [have, setHave] = useState<Have | null>(() => startHave ?? readHave(owner));
  if (!ready) return <section className="mo-card"><p className="mut" role="status">{failed ? 'Not loaded. Your entries could not be read, so no figures are shown.' : 'Loading'}</p></section>;
  const u = untilPayday(now, allocations, receipts, paydays, have);
  return (
    <div className="mo">
      <LeftCard u={u} onDrill={setDrill} hasFile={!!paydays} onHave={(amount) => { const h = amount === null ? null : { amount, at: Date.now(), open: u.toPay.lines.map((a) => a.id) }; setHave(h); writeHave(owner, h); }} />
      {onReceipt ? <QuickAdd receipts={receipts} onReceipt={onReceipt} onDelete={onDeleteReceipt} /> : null}
      <SpendCard now={now} receipts={receipts} onDrill={setDrill} />
      {drill ? <DrillSheet d={drill} detail={detail} onClose={() => setDrill(null)} /> : null}
    </div>
  );
}

function LeftCard({ u, onDrill, onHave, hasFile }: { u: ReturnType<typeof untilPayday>; onDrill: (d: Drill) => void; onHave: (n: number | null) => void; hasFile: boolean }) {
  const [typing, setTyping] = useState(false);
  const [val, setVal] = useState('');
  const [err, setErr] = useState('');
  const until = u.payday ? `payday, ${dayName(u.end, true)}` : `the end of ${monthName(u.month)}`;
  const m = u.money;
  const lastDay = dayName(addDays(u.end, -1), true);
  const openPay = () => onDrill({ title: 'Still to pay', about: `Unticked lines of the ${monthName(u.month)} list. They have no due day of their own, only ${until}.`, total: u.toPay.sum, lines: u.toPay.lines });
  const save = () => {
    const zero = /^[0０]+$/.test(val.trim());
    const n = parseYen(val);
    if (!n && !zero) { setErr('Type an amount in yen.'); return; }
    onHave(n); setTyping(false); setVal(''); setErr('');
  };
  return (
    <section className="mo-card" aria-label="Until payday">
      <span className="kicker">UNTIL {u.payday ? `PAYDAY · ${dayName(u.end, true).toUpperCase()}` : `THE END OF ${monthName(u.month).toUpperCase()}`}</span>
      {m ? (
        <>
          <p className="mo-hero"><b>{yen(Math.abs(m.left))}</b> <span>{m.left >= 0 ? 'left to spend' : 'short'}</span></p>
          <p className="mo-sub">{m.perDay !== null ? `${yen(m.perDay)} a day for ${plural(u.days, 'day')}, through ${lastDay}.` : m.left === 0 ? `Nothing is left over for the ${plural(u.days, 'day')} through ${lastDay}.` : 'The list asks for more than you have.'}</p>
          <ul className="mo-sum">
            <li><button type="button" className="mo-row" onClick={() => { setVal(String(m.have)); setTyping(true); }}><span>You had <small>typed {dayName(jstDay(m.at))} {clock(m.at)}</small></span><b>{yen(m.have)}</b><i aria-hidden="true">✎</i></button></li>
            <li><button type="button" className="mo-row" onClick={openPay}><span>Still to pay <small>{plural(u.toPay.lines.length, 'line')}</small></span><b>−{yen(u.toPay.sum)}</b><i aria-hidden="true">›</i></button></li>
            {m.paidSince.lines.length ? <li><button type="button" className="mo-row" onClick={() => onDrill({ title: 'Ticked since then', about: 'Paid out of the amount you typed.', total: m.paidSince.sum, lines: m.paidSince.lines })}><span>Ticked since then <small>{plural(m.paidSince.lines.length, 'line')}</small></span><b>−{yen(m.paidSince.sum)}</b><i aria-hidden="true">›</i></button></li> : null}
          </ul>
          {m.receiptsSince.rows.length ? <p className="mo-warn"><button type="button" className="mo-link" onClick={() => onDrill({ title: 'Receipts since then', about: 'Not taken off what is left, because a receipt may already be covered by a line of the list.', total: m.receiptsSince.sum, receipts: m.receiptsSince.rows })}>{yen(m.receiptsSince.sum)} in receipts since then</button> is not taken off. Type what you have now to include it.</p> : null}
        </>
      ) : (
        <>
          <p className="mo-hero"><b>{yen(u.toPay.sum)}</b> <span>still to pay</span></p>
          <p className="mo-sub">{plural(u.days, 'day')}, through {lastDay}.</p>
          <ul className="mo-sum"><li><button type="button" className="mo-row" onClick={openPay}><span>Lines not ticked yet</span><b>{u.toPay.lines.length}</b><i aria-hidden="true">›</i></button></li></ul>
          {typing ? null : <p className="mo-note">{u.expired ? 'The amount you typed was for the last pay period. Type what you have now to see what is left per day.' : 'What you have is not recorded, so what is left to spend is not known. Type it to see it per day.'}</p>}
        </>
      )}
      {typing ? (
        <form className="mo-have" onSubmit={(e) => { e.preventDefault(); save(); }}>
          <label><span>What you have now, without the money already put aside for ticked lines</span>
            <input className="search-input" inputMode="numeric" autoFocus placeholder="Yen" value={val} onChange={(e) => { setVal(e.target.value); setErr(''); }} /></label>
          {err ? <p className="mo-err" role="alert">{err}</p> : null}
          <p className="mo-note">Kept on this phone only.</p>
          <div className="mo-acts"><button type="submit" className="copy-main">Save</button><button type="button" className="chip-btn" onClick={() => { setTyping(false); setErr(''); }}>Cancel</button>
            {m ? <button type="button" className="chip-btn" onClick={() => { onHave(null); setTyping(false); setVal(''); }}>Remove it</button> : null}</div>
        </form>
      ) : m ? null : <button type="button" className="copy-main mo-wide" onClick={() => { setVal(''); setTyping(true); }}>Type what I have now</button>}
      <p className="mo-golist"><button type="button" className="mo-link" onClick={() => { document.getElementById('set-aside')?.scrollIntoView({ block: 'start' }); }}>Go to the list to tick or add a line</button></p>
      {u.older ? <p className="mo-note mo-older"><button type="button" className="mo-link" onClick={() => { const o = u.older; if (o) onDrill({ title: `Never ticked in ${monthName(o.month)}`, about: 'Not counted above.', total: o.sum, lines: o.lines }); }}>{plural(u.older.lines.length, 'line')} of {monthName(u.older.month)}, {yen(u.older.sum)}</button> {u.older.lines.length === 1 ? 'was' : 'were'} never ticked. Not counted here.</p> : null}
      {u.payday ? null : <p className="mo-note">{hasFile && u.lastKnown ? `The last payday on file is ${dayName(u.lastKnown)}, so this counts to the end of the month.` : 'No payday is on file, so this counts to the end of the month.'}</p>}
    </section>
  );
}

/** An amount and a category: the tap on the category records it. */
function QuickAdd({ receipts, onReceipt, onDelete }: { receipts: Receipt[]; onReceipt: NonNullable<Props['onReceipt']>; onDelete: Props['onDeleteReceipt'] }) {
  const [val, setVal] = useState('');
  const [msg, setMsg] = useState('');
  const [last, setLast] = useState<{ amount: number; cat: string; known: Set<string> } | null>(null);
  const box = useRef<HTMLInputElement>(null);
  const made = last ? receipts.find((r) => !last.known.has(r.id) && r.amount === last.amount && r.cat === last.cat && !r.vendor) : undefined;
  const add = (cat: string) => {
    const amount = parseYen(val);
    if (!(amount > 0)) { setMsg('Type the amount first.'); setLast(null); box.current?.focus(); return; }
    setLast({ amount, cat, known: new Set(receipts.map((r) => r.id)) });
    onReceipt({ amount, cat, vendor: '' });
    setVal(''); setMsg(`Recorded ${yen(amount)}, ${cat}.`);
  };
  useEffect(() => { if (!last) return undefined; const i = window.setTimeout(() => { setLast(null); setMsg(''); }, 12_000); return () => window.clearTimeout(i); }, [last]);
  return (
    <section className="mo-card" aria-label="Add an expense">
      <h3 className="mo-h">Add an expense</h3>
      <input ref={box} className="search-input" inputMode="numeric" enterKeyHint="done" placeholder="Yen" aria-label="Amount in yen" value={val} onChange={(e) => { setVal(e.target.value); setMsg(''); }} />
      <div className="mo-cats" role="group" aria-label="Record it as">{QUICK_CATS.map((c) => <button key={c} type="button" className="chip-btn" onClick={() => add(c)}>{c}</button>)}</div>
      <p className="mo-note" role="status">{msg || 'Tap a category to record it, dated now.'}{made && onDelete ? <> <button type="button" className="mo-link" onClick={() => { onDelete(made); setLast(null); setMsg('Removed.'); }}>Undo</button></> : null}</p>
    </section>
  );
}

function SpendCard({ now, receipts, onDrill }: { now: Date; receipts: Receipt[]; onDrill: (d: Drill) => void }) {
  const s = monthSpend(now, receipts);
  const months = trend(now, receipts);
  const big = largest(now, receipts);
  const here = monthName(s.month), then = span(s.previousTo);
  const diff = s.now.sum - s.before.sum;
  if (!receipts.length) return <section className="mo-card" aria-label="Spending"><h3 className="mo-h">Spent in {here}</h3><p className="mo-note">No receipts are recorded, so there is no spending to show.</p></section>;
  const top = Math.max(1, ...s.cats.flatMap((c) => [c.now, c.before]));
  return (
    <>
      <section className="mo-card" aria-label="Spending this month">
        <h3 className="mo-h">Spent in {here}, to {dayName(s.to)}</h3>
        <button type="button" className="mo-herobtn" onClick={() => onDrill({ title: `Spent ${span(s.to)}`, total: s.now.sum, receipts: s.now.rows })}><b>{yen(s.now.sum)}</b><i aria-hidden="true">›</i></button>
        <p className="mo-sub">{s.before.rows.length === 0 ? `Nothing is recorded for ${then}, so there is nothing to compare with.` : <>{diff === 0 ? 'The same as' : `${yen(Math.abs(diff))} ${diff > 0 ? 'more' : 'less'} than`} <button type="button" className="mo-link" onClick={() => onDrill({ title: `Spent ${then}`, total: s.before.sum, receipts: s.before.rows })}>{yen(s.before.sum)} on {then}</button>.</>}</p>
        {s.startsOn && s.before.rows.length ? <p className="mo-note">Receipts start on {dayName(s.startsOn)}, so {monthName(s.previous)} is not complete.</p> : null}
        <Pace now={now} receipts={receipts} here={here} last={monthName(s.previous)} />
        <p className="mo-note">Only recorded receipts, each for its full amount, before any split. They are not taken off the set-aside list.{s.undated ? ` ${plural(s.undated, 'receipt')} without a readable date ${s.undated === 1 ? 'is' : 'are'} left out.` : ''}</p>
      </section>
      {s.cats.length ? (
        <section className="mo-card" aria-label="By category">
          <h3 className="mo-h">By category</h3>
          <p className="mo-legend"><span><i className="k now" />{span(s.to)}</span><span><i className="k then" />{then}</span></p>
          <ul className="mo-bars">
            {s.cats.map((c) => (
              <li key={c.cat}>
                <button type="button" className="mo-bar" onClick={() => onDrill(c.nowRows.length ? { title: `${c.cat}, ${span(s.to)}`, total: c.now, receipts: c.nowRows } : { title: `${c.cat}, ${then}`, total: c.before, receipts: c.beforeRows })}>
                  <span className="mo-bar-t"><span>{c.cat}</span><b>{c.nowRows.length ? yen(c.now) : 'none yet'}</b><i aria-hidden="true">›</i></span>
                  <span className="mo-track" aria-hidden="true"><i className="now" style={{ width: `${Math.max(0, (100 * c.now) / top)}%` }} /></span>
                  <span className="mo-track" aria-hidden="true"><i className="then" style={{ width: `${Math.max(0, (100 * c.before) / top)}%` }} /></span>
                  <small>{c.beforeRows.length ? `${yen(c.before)} on ${then}` : `none on ${then}`}</small>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {big.length ? (
        <section className="mo-card" aria-label="Largest this month">
          <h3 className="mo-h">Largest in {here}</h3>
          <ul className="mo-sum">
            {big.map((v) => (
              <li key={v.id}><button type="button" className="mo-row" onClick={() => onDrill({ title: v.shop || v.rows[0]?.cat || 'No shop', about: dayName(v.day, true), total: v.sum, receipts: v.rows })}>
                <span>{v.shop || `${v.rows[0]?.cat ?? 'other'}, no shop`} <small>{dayName(v.day)}</small>{unusual(v) ? <small className="mo-odd">{(v.sum / (v.usual as number)).toFixed(1)} times the usual {yen(v.usual as number)} here, the middle of {v.earlier} earlier visits</small> : null}</span>
                <b>{yen(v.sum)}</b><i aria-hidden="true">›</i></button></li>
            ))}
          </ul>
          <p className="mo-note">One shop on one day counts as one.</p>
        </section>
      ) : null}
      {months.length > 1 ? <Months months={months} onDrill={onDrill} /> : null}
    </>
  );
}

/** This month's running total against last month's. The readout follows the finger, the pointer or the arrow keys. */
function Pace({ now, receipts, here, last }: { now: Date; receipts: Receipt[]; here: string; last: string }) {
  const p = pace(now, receipts);
  // no receipts at all last month is missing data, not a month of zero
  const has = receipts.some((r) => jstDay(r.ts).startsWith(addMonths(jstDay(now).slice(0, 7), -1)));
  const [picked, setPicked] = useState<number | null>(null);
  const plot = useRef<HTMLDivElement>(null);
  const day = Math.min(picked ?? p.today, p.days);
  const axis = ticks(Math.max(...p.now, ...p.before));
  const max = axis[axis.length - 1] as number;
  const x = (d: number) => (100 * d) / p.days, y = (v: number) => 100 - (100 * Math.max(0, v)) / max;
  // a step per day: the total holds until the next receipt
  const path = (a: number[]) => a.reduce((d, v, i) => `${d}L${x(i)} ${y(a[i - 1] ?? 0)}L${x(i)} ${y(v)}L${x(i + 1)} ${y(v)}`, `M0 ${y(0)}`);
  const nowAt = day <= p.today ? p.now[day - 1] ?? 0 : null, thenAt = p.before[Math.min(day, p.before.length) - 1] ?? 0;
  const at = (e: React.PointerEvent) => { const b = plot.current?.getBoundingClientRect(); if (b?.width) setPicked(Math.min(p.days, Math.max(1, Math.ceil(((e.clientX - b.left) / b.width) * p.days)))); };
  const key = (e: React.KeyboardEvent) => {
    const to = e.key === 'ArrowRight' || e.key === 'ArrowUp' ? day + 1 : e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? day - 1 : e.key === 'Home' ? 1 : e.key === 'End' ? p.days : null;
    if (to !== null) { e.preventDefault(); setPicked(Math.min(p.days, Math.max(1, to))); }
  };
  const rows = Array.from({ length: p.days }, (_, i) => i + 1).filter((d) => d === 1 || (p.now[d - 1] ?? null) !== (p.now[d - 2] ?? null) || (p.before[d - 1] ?? null) !== (p.before[d - 2] ?? null));
  return (
    <div className="mo-pace">
      <p className="mo-legend"><span><i className="k line now" /><b>{nowAt === null ? 'not yet' : yen(nowAt)}</b> {here}</span>{has ? <span><i className="k line then" /><b>{yen(thenAt)}</b> {last}</span> : <span>{last} has no receipts</span>}<span className="mo-day">to day {day}</span></p>
      <div className="mo-plotbox">
        <div className="mo-axis" aria-hidden="true">{axis.map((v) => <span key={v} style={{ top: `${y(v)}%` }}>{max >= 10_000 ? (v ? `${v / 1000}K` : '0') : v.toLocaleString('en-US')}</span>)}</div>
        <div className="mo-plot" ref={plot} tabIndex={0} role="slider" aria-label="Running total by day" aria-valuemin={1} aria-valuemax={p.days} aria-valuenow={day}
          aria-valuetext={`To day ${day}, ${here} ${nowAt === null ? 'not yet' : yen(nowAt)}, ${last} ${has ? yen(thenAt) : 'no receipts'}`} onKeyDown={key} onPointerDown={at} onPointerMove={at} onPointerLeave={(e) => { if (e.pointerType === 'mouse') setPicked(null); }}>
          {axis.map((v) => <i key={v} className="mo-grid" style={{ top: `${y(v)}%` }} />)}
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">{has ? <path className="then" d={path(p.before)} /> : null}<path className="now" d={path(p.now)} /></svg>
          <i className="mo-cross" style={{ left: `${x(day)}%` }} />
          {has ? <i className="mo-dot then" style={{ left: `${x(Math.min(day, p.before.length))}%`, top: `${y(thenAt)}%` }} /> : null}
          {nowAt === null ? null : <i className="mo-dot now" style={{ left: `${x(day)}%`, top: `${y(nowAt)}%` }} />}
        </div>
        <div className="mo-x" aria-hidden="true">{[1, 10, 20, p.days].map((d) => <span key={d} style={{ left: `${x(d - (d === 1 ? 1 : 0))}%` }}>{d}</span>)}</div>
      </div>
      <details className="shelf-sub mo-table"><summary>Day by day</summary>
        <table><thead><tr><th scope="col">To day</th><th scope="col">{here}</th><th scope="col">{last}</th></tr></thead>
          <tbody>{rows.map((d) => <tr key={d}><th scope="row">{d}</th><td>{d > p.today ? '' : yen(p.now[d - 1] ?? 0)}</td><td>{!has || d > p.before.length ? '' : yen(p.before[d - 1] ?? 0)}</td></tr>)}</tbody></table>
      </details>
    </div>
  );
}

/** The tallest column. Fixed, so the label above never squeezes a column out of proportion. */
const COL_PX = 88;

function Months({ months, onDrill }: { months: ReturnType<typeof trend>; onDrill: (d: Drill) => void }) {
  const top = Math.max(1, ...months.map((m) => m.sum));
  return (
    <section className="mo-card" aria-label="Month by month">
      <h3 className="mo-h">Month by month, in yen</h3>
      <ul className="mo-cols">
        {months.map((m) => (
          <li key={m.month}>
            <button type="button" disabled={!m.rows.length} aria-label={`${monthName(m.month)} ${m.month.slice(0, 4)}${m.current ? ' so far' : ''}, ${m.rows.length ? yen(m.sum) : 'no receipts'}`}
              onClick={() => onDrill({ title: `${monthName(m.month)} ${m.month.slice(0, 4)}${m.current ? ', so far' : ''}`, total: m.sum, receipts: m.rows })}>
              <span className="mo-colbox"><b>{m.rows.length ? m.sum.toLocaleString('en-US') : 'none'}</b><i className={m.current ? 'now' : 'then'} style={{ height: `${Math.max(0, (COL_PX * m.sum) / top)}px` }} /></span>
              <span className="mo-colname">{monthName(m.month)}<small>{m.current ? 'so far' : ''}</small></span>
            </button>
          </li>
        ))}
      </ul>
      <p className="mo-note">A month is as complete as its receipts. Tap one to see them.</p>
    </section>
  );
}

function DrillSheet({ d, detail, onClose }: { d: Drill; detail: Props['detail']; onClose: () => void }) {
  const lines = 'lines' in d ? [...d.lines].sort((a, b) => b.amount - a.amount) : null;
  const rows = 'receipts' in d ? [...d.receipts].sort((a, b) => b.ts.localeCompare(a.ts)) : [];
  const n = lines ? lines.length : rows.length;
  return (
    <Sheet label={d.title} onClose={onClose}>
      <div className="sheet mo-sheet">
        <div><b className="sheet-title">{d.title}</b>{d.about ? <p className="mo-note">{d.about}</p> : null}</div>
        <p className="mo-total"><span>{plural(n, lines ? 'line' : 'entry', lines ? 'lines' : 'entries')}</span><b>{yen(d.total)}</b></p>
        <ul className="mo-entries">
          {lines?.map((a) => <li key={a.id}><span>{a.label}{a.tag ? <small>{a.tag}</small> : null}</span><b>{yen(a.amount)}</b></li>)}
          {rows.map((r) => { const item = r.vendor.slice(shopOf(r).length).trim().replace(/^\(|\)$/g, ''); return <li key={r.id}><span>{item || shopOf(r) || r.cat}<small>{dayName(jstDay(r.ts))} · {item ? `${shopOf(r)} · ` : ''}{r.cat}</small></span><b>{yen(r.amount)}</b>{detail(r)}</li>; })}
          {n === 0 ? <li className="mut">Nothing here.</li> : null}
        </ul>
        <button type="button" className="chip-btn" onClick={onClose} data-autofocus>Close</button>
      </div>
    </Sheet>
  );
}

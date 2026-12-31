import { usePersisted } from './persist';
import { useEffect, useRef, useState } from 'react';
import { allTimeTotals, earlierMonths, marketCounts, moneyItems, needsSeed, newestLog, qtyText, receiptMonths, receiptTotals, setAsideMonth, summarise, topBars, yen, parseYen } from './money';
import { MoneyOverview } from './MoneyOverview';
import type { Have } from './moneyview';
import { ConfirmButton } from './ConfirmButton';
import { ReceiptPhotos } from './ReceiptPhotos';
import type { Alloc, CardFile, Market, Receipt } from './types';
import './money.css';

interface Props {
  allocations: Alloc[];
  onAdd: (a: { label: string; amount: number; tag: string; month: string }) => void;
  onToggle: (a: Alloc) => void;
  onEdit: (a: Alloc, change: { label?: string; amount?: number; tag?: string }) => void;
  onRepeat: (a: Alloc) => void;
  /** May fail without signal; it is tried again when the connection is back. */
  onSeed: (month: string) => void | Promise<void>;
  market?: Market | null | undefined;
  receipts?: Receipt[];
  onLog?: ((item: { id: string; name: string }) => void) | undefined;
  onAddItem?: ((name: string) => void) | undefined;
  onReceipt?: ((r: { amount: number; cat: string; vendor: string }) => void) | undefined;
  onUndo?: ((logId: string) => void) | undefined;
  onDeleteReceipt?: ((r: Receipt) => void) | undefined;
  onAttachReceipt?: ((r: Receipt, files: File[]) => Promise<void>) | undefined;
  watchPhotos?: ((receiptId: string, on: (f: CardFile[]) => void) => () => void) | undefined;
  /** Hide a line for this month or for good (his request, 2026-11-22), and bring it back. */
  onDismiss?: ((a: Alloc, scope: 'month' | 'forever') => void) | undefined;
  onRestore?: ((a: Alloc) => void) | undefined;
  /** Someone else's market and receipts, shared with this person: a separate fold, to read only. */
  shared?: { title: string; market: Market | null; receipts: Receipt[] } | undefined;
  /** Drawn inside another screen (Kaji's money tab), so without its own page frame and title. */
  embedded?: boolean | undefined;
  /** Paydays (YYYY-MM-DD) that move the list to the next month the day before. Absent: the calendar month. */
  paydays?: readonly string[] | undefined;
  /** False while the list and receipts are still being read, so the overview shows no figure yet. */
  ready?: boolean | undefined;
  failed?: boolean | undefined;
  /** The signed-in person, for the amount kept on this phone. */
  uid?: string | undefined;
  /** Preview only: the amount typed as what he has. */
  previewHave?: Have | undefined;
}

function Line({ a, onToggle, onEdit, onRepeat, onDismiss }: { a: Alloc } & Pick<Props, 'onToggle' | 'onEdit' | 'onRepeat' | 'onDismiss'>) {
  const [editing, setEditing] = useState<'label' | 'amount' | 'tag' | null>(null);
  const [asking, setAsking] = useState(false);
  const [val, setVal] = useState('');
  const [wrong, setWrong] = useState(false);
  const begin = (f: 'label' | 'amount' | 'tag') => { setWrong(false); setEditing(f); setVal(f === 'amount' ? String(a.amount) : f === 'label' ? a.label : a.tag ?? ''); };
  const save = () => {
    if (editing === 'amount') { const n = parseYen(val); if (!n && val.trim()) { setWrong(true); return; } if (n > 0) onEdit(a, { amount: n }); }
    else if (editing === 'label') { if (val.trim()) onEdit(a, { label: val.trim() }); }
    else if (editing === 'tag') onEdit(a, { tag: val.trim() });
    setEditing(null);
  };
  const field = (f: 'label' | 'amount' | 'tag', shown: string, cls: string) => editing === f ? (
    <><input className={`al-edit ${cls}`} aria-invalid={wrong} autoFocus value={val} inputMode={f === 'amount' ? 'numeric' : 'text'} aria-label={f}
      onChange={(e) => { setVal(e.target.value); setWrong(false); }} onBlur={save} onKeyDown={(e) => { if (e.key === 'Enter') save(); if (e.key === 'Escape') setEditing(null); }} />
      {wrong ? <span className="d-warn" role="alert">Not an amount. Write it like 1200.</span> : null}</>
  ) : <button className={`al-field ${cls}`} onClick={() => begin(f)}>{shown}</button>;
  return (
    <li className={`al ${a.done ? 'done' : ''}`}>
      <button className="ring" style={{ ['--ring' as string]: 'var(--later-ring)', ['--tint' as string]: a.done ? 'var(--later-ring)' : 'var(--later-tint)' }} aria-label={`${a.done ? 'Untick' : 'Tick'} ${a.label}`} onClick={() => onToggle(a)} />
      <div className="al-body">
        {field('label', a.label, 'al-label')}
        <span className="al-meta">
          {field('amount', yen(a.amount), 'al-amt')}
          {field('tag', a.tag ? `#${a.tag}` : '+ tag', 'al-tag')}
          <button className="al-field" aria-pressed={a.recurring !== false} onClick={() => onRepeat(a)}>{a.recurring === false ? 'once' : 'repeats'}</button>
          {onDismiss && !asking ? <button className="al-field" aria-label={`Dismiss ${a.label}`} onClick={() => setAsking(true)}>dismiss</button> : null}
        </span>
        {onDismiss && asking ? (
          <span className="al-meta" role="group" aria-label={`Dismiss ${a.label}`}>
            <button className="chip-btn small" onClick={() => { setAsking(false); onDismiss(a, 'month'); }}>This month</button>
            <button className="chip-btn small" onClick={() => { setAsking(false); onDismiss(a, 'forever'); }}>For good</button>
            <button className="chip-btn small" onClick={() => setAsking(false)}>Cancel</button>
          </span>
        ) : null}
      </div>
    </li>
  );
}

/** The month's set-aside checklist. A new month seeds itself from the last one's repeating lines. */
export function Money({ allocations, onAdd, onToggle, onEdit, onRepeat, onSeed, market, receipts = [], onLog, onAddItem, onReceipt, onUndo, onDeleteReceipt, onAttachReceipt, watchPhotos, onDismiss, onRestore, shared, embedded, paydays, ready = true, failed, uid = 'preview', previewHave }: Props) {
  const month = setAsideMonth(new Date(), paydays);
  const seeded = useRef('');
  useEffect(() => {
    const go = () => {
      if (seeded.current === month || !needsSeed(allocations, month)) return;
      seeded.current = month;
      Promise.resolve(onSeed(month)).catch(() => { seeded.current = ''; });
    };
    go();
    window.addEventListener('online', go);
    return () => window.removeEventListener('online', go);
  }, [allocations, month, onSeed]);
  const s = summarise(allocations, month);
  const [label, setLabel] = usePersisted('money-line');
  const [amount, setAmount] = usePersisted('money-line-yen');
  const [tag, setTag] = usePersisted('money-line-tag');
  const [msg, setMsg] = useState('');
  const pct = s.total > 0 ? Math.round(((s.total - s.left) / s.total) * 100) : 0;
  const name = new Date(`${month}-01T00:00:00`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
  const submit = () => {
    const n = parseYen(amount);
    if (!label.trim()) return setMsg('What is it for?');
    if (!(n > 0)) return setMsg('An amount, first.');
    onAdd({ label: label.trim(), amount: n, tag: tag.trim().replace(/^#/, ''), month });
    setLabel(''); setAmount(''); setTag(''); setMsg('');
  };
  const body = (
    <>
      {embedded ? null : <header className="top"><div><span className="kicker">YOUR OWN</span><h1>Money</h1></div></header>}
      <MoneyOverview key={uid} allocations={allocations} receipts={receipts} paydays={paydays} ready={ready} failed={failed} owner={uid} onReceipt={onReceipt} onDeleteReceipt={onDeleteReceipt} detail={(r) => <ReceiptDetails r={r} />} startHave={previewHave} />
      <h3 className="group-title" id="set-aside">Set aside · {name}</h3>
      <section className="shelf-fold">
        <p className="al-total"><b>{yen(s.left)}</b> still to pay <span className="mut">of {yen(s.total)} · {s.doneCount} of {s.lines.length} done</span></p>
        <div className="np-bar" role="progressbar" aria-label="Set aside" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}><i style={{ width: `${pct}%` }} /></div>
        {s.lines.length === 0 ? <p className="mut">Nothing set aside yet this month.</p> : null}
        <ul className="al-list">{s.lines.map((a) => <Line key={a.id} a={a} onToggle={onToggle} onEdit={onEdit} onRepeat={onRepeat} onDismiss={onDismiss} />)}</ul>
        {s.hidden.length ? (
          <details className="shelf-sub"><summary>Dismissed <span className="mut">{s.hidden.length}</span></summary>
            <ul className="res-list">{s.hidden.map((a) => (
              <li key={a.id} className="res done"><span>{a.label} · {yen(a.amount)}</span><span className="mut">{a.dismissed === 'forever' ? 'for good' : 'this month'}</span>
                {onRestore ? <button className="chip-btn small" onClick={() => onRestore(a)}>Restore</button> : null}</li>
            ))}</ul>
          </details>
        ) : null}
        <form className="al-add" onSubmit={(e) => { e.preventDefault(); submit(); }}>
          <input className="search-input" placeholder="What for" value={label} onChange={(e) => setLabel(e.target.value)} aria-label="What for" />
          <input className="search-input" placeholder="Yen" inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value)} aria-label="Yen" />
          <input className="search-input" placeholder="Tag" value={tag} onChange={(e) => setTag(e.target.value)} aria-label="Tag" />
          <button type="submit" className="copy-main">Add</button>
        </form>
        {msg ? <p className="notice" role="status">{msg}</p> : null}
      </section>
      <MarketBlock market={market} onLog={onLog} onAddItem={onAddItem} onUndo={onUndo} />
      <Charts receipts={receipts} />
      <ReceiptsBlock receipts={receipts} onReceipt={onReceipt} onDeleteReceipt={onDeleteReceipt} onAttachReceipt={onAttachReceipt} watchPhotos={watchPhotos} />
      {shared && (shared.market || shared.receipts.length) ? (
        <details className="shelf-fold"><summary>{shared.title} <span className="mut">read only</span></summary>
          <MarketBlock market={shared.market} />
          <Charts receipts={shared.receipts} />
          <ReceiptsBlock receipts={shared.receipts} />
        </details>
      ) : null}
      {earlierMonths(allocations, month).length ? (
        <details className="shelf-fold"><summary>Earlier months</summary>
          {earlierMonths(allocations, month).map((m) => (
            <p key={m.month} className="al-past"><b>{m.month}</b> <span className="mut">{yen(m.summary.total)} · {m.summary.doneCount} of {m.summary.lines.length} done</span></p>
          ))}
        </details>
      ) : null}
    </>
  );
  return embedded ? <div className="money-embed">{body}</div> : <main className="screen">{body}</main>;
}


const CATS = ['food', 'transport', 'supplies', 'health', 'fees', 'other'];

function MarketBlock({ market, onLog, onAddItem, onUndo }: Pick<Props, 'market' | 'onLog' | 'onAddItem' | 'onUndo'>) {
  const [q, setQ] = useState('');
  const [name, setName] = usePersisted('market-item');
  if (!market) return null;
  const counts = marketCounts(market.log, Date.now());
  const shown = market.items.filter((i) => !q.trim() || i.name.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <details className="shelf-fold" open>
      <summary>Market <span className="mut">{market.items.length} item{market.items.length === 1 ? '' : 's'}, {market.log.length} logged</span></summary>
      <input className="search-input" type="search" placeholder="Find an item" aria-label="Find an item" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="mk-chips">
        {shown.map((i) => (
          // With no onLog the market is someone else's, shown to read: the same chips, nothing to press.
          <button key={i.id} className="qchip mk" disabled={!onLog} onClick={() => onLog?.(i)}>
            {i.name}{counts.get(i.id) ? <small>{counts.get(i.id)?.n}× · {counts.get(i.id)?.last}</small> : null}
          </button>
        ))}
      </div>
      {onAddItem ? (
        <form className="al-add" onSubmit={(e) => { e.preventDefault(); if (name.trim()) { onAddItem(name.trim()); setName(''); } }}>
          <input className="search-input" placeholder="New item" aria-label="New item" value={name} onChange={(e) => setName(e.target.value)} />
          <button type="submit" className="copy-main alt" disabled={!name.trim()}>Add item</button>
        </form>
      ) : null}
      <details className="shelf-sub"><summary>Recent log</summary>
        <ul className="res-list">{newestLog(market.log).map((l) => <li key={l.id} className="res done">{l.name} <span className="mut">{new Date(l.ts).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}{l.price ? ` · ${yen(l.price)}` : ''}</span>{onUndo ? <ConfirmButton label="Undo" ariaLabel={`Undo ${l.name}`} onConfirm={() => onUndo(l.id)} /> : null}</li>)}</ul>
      </details>
    </details>
  );
}

function Bars({ title, bars, fmt }: { title: string; bars: { name: string; value: number; pct: number }[]; fmt: (n: number) => string }) {
  if (!bars.length) return null;
  return (
    <div className="mchart"><h3 className="group-title">{title}</h3>
      {bars.map((b) => <div key={b.name} className="mbar"><span className="ml">{b.name}</span><span className="mt"><i style={{ width: `${b.pct}%` }} /></span><span className="mv">{fmt(b.value)}</span></div>)}
    </div>
  );
}

function Charts({ receipts }: { receipts: Receipt[] }) {
  const d = moneyItems(receipts);
  if (d.rows.length < 3) return null;
  return (
    <details className="shelf-fold"><summary>By item</summary>
      <Bars title="Where the money went" bars={topBars(d.rows, 'sum')} fmt={yen} />
      <Bars title="How often" bars={topBars(d.rows, 'n')} fmt={(n) => `${n}×`} />
      {d.lump.n ? <p className="notice">Not in the charts: {d.lump.n} receipt{d.lump.n === 1 ? '' : 's'} ({yen(d.lump.sum)}) kept as a single total for a whole shop trip.</p> : null}
    </details>
  );
}

/** Photos load only when the fold is opened, so a long month does not open a listener per receipt. */
function PhotoFold(props: React.ComponentProps<typeof ReceiptPhotos>) {
  const [open, setOpen] = useState(false);
  return (
    <details className="shelf-sub" onToggle={(e) => setOpen((e.currentTarget as HTMLDetailsElement).open)}>
      <summary>{props.receipt.needsCheck ? 'Add a clearer photo' : 'Photos'}{props.receipt.files?.length ? ` (${props.receipt.files.length})` : ''}</summary>
      {open ? <ReceiptPhotos {...props} /> : null}
    </details>
  );
}

function ReceiptDetails({ r }: { r: Receipt }) {
  if (!r.lines || r.lines.length === 0) return null;
  return (
    <details className="shelf-sub rc-details">
      <summary>Details <span className="mut">{r.lines.length} lines</span></summary>
      <table className="rc-table">
        <tbody>
          {r.lines.map((l, i) => (
            <tr key={i}>
              <td><span className="rc-name">{l.name}</span>
                {l.item ? <span className="rc-chip">on list as: {l.item}</span> : null}
                {qtyText(l) ? <span className="rc-qty">{qtyText(l)}{l.tax ? ` · ${l.tax}%` : ''}</span> : l.tax ? <span className="rc-qty">{l.tax}%</span> : null}</td>
              <td className="num">{yen(l.amount)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          {receiptTotals(r).map((t) => <tr key={t.label} className={t.strong ? 'strong' : ''}><td>{t.label}</td><td className="num">{yen(t.value)}</td></tr>)}
        </tfoot>
      </table>
    </details>
  );
}

function ReceiptsBlock({ receipts, onReceipt, onDeleteReceipt, onAttachReceipt, watchPhotos }: Pick<Props, 'onReceipt' | 'onDeleteReceipt' | 'onAttachReceipt' | 'watchPhotos'> & { receipts: Receipt[] }) {
  const [amount, setAmount] = usePersisted('receipt-yen');
  const [cat, setCat] = useState('food');
  const [vendor, setVendor] = usePersisted('receipt-vendor');
  const [msg, setMsg] = useState('');
  const months = receiptMonths(receipts);
  const all = allTimeTotals(receipts);
  const unread = receipts.filter((r) => r.needsCheck).length;
  const [showAll, setShowAll] = useState<string[]>([]);
  return (
    <details className="shelf-fold"><summary>Receipts <span className="mut">{receipts.length}{unread ? `, ${unread} need${unread === 1 ? 's' : ''} a clearer photo` : ''}</span></summary>
      {onReceipt ? (
        <form className="al-add" onSubmit={(e) => { e.preventDefault(); const n = parseYen(amount); if (!(n > 0)) return setMsg('An amount, first.'); onReceipt({ amount: n, cat, vendor: vendor.trim() }); setAmount(''); setVendor(''); setMsg(''); }}>
          <input className="search-input" placeholder="Yen" inputMode="numeric" aria-label="Yen" value={amount} onChange={(e) => setAmount(e.target.value)} />
          <div className="seg" role="group" aria-label="Category">{CATS.map((c) => <button type="button" key={c} aria-pressed={cat === c} onClick={() => setCat(c)}>{c}</button>)}</div>
          <input className="search-input" placeholder="Vendor" aria-label="Vendor" value={vendor} onChange={(e) => setVendor(e.target.value)} />
          <button type="submit" className="copy-main">Record it</button>
        </form>
      ) : null}
      {msg ? <p className="notice" role="status">{msg}</p> : null}
      {all.months > 1 ? (
        <div>
          <h3 className="group-title">All time <span className="mut">{yen(all.total)}</span></h3>
          <p className="mut al-cats">{all.cats.map((c) => `${c.cat} ${yen(c.sum)}`).join(' · ')}</p>
        </div>
      ) : null}
      {months.map((m) => (
        <div key={m.month}>
          <h3 className="group-title">{m.month} <span className="mut">{yen(m.total)}</span></h3>
          <p className="mut al-cats">{m.cats.map((c) => `${c.cat} ${yen(c.sum)}`).join(' · ')}</p>
          <ul className="res-list">{(showAll.includes(m.month) ? m.items : m.items.filter((r, i) => i < 25 || r.needsCheck)).map((r) => <li key={r.id} className="res done"><span>{yen(r.amount)} · {r.vendor || r.cat}</span><span className="mut">{r.cat} · {new Date(r.ts).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}{r.files?.length ? ` · ${r.files.length} photo${r.files.length > 1 ? 's' : ''}` : ''}</span>
            <ReceiptDetails r={r} />
            {r.needsCheck ? <p className="d-warn">Photo not read. {r.needsCheck}</p> : null}
            {onAttachReceipt && watchPhotos ? <PhotoFold receipt={r} watch={watchPhotos} onAttach={onAttachReceipt} /> : null}
            {onDeleteReceipt ? <ConfirmButton label="Delete" ariaLabel={`Delete receipt ${r.vendor || r.cat}`} onConfirm={() => onDeleteReceipt(r)} /> : null}</li>)}</ul>
          {m.items.length > 25 && !showAll.includes(m.month) ? <button className="chip-btn small" onClick={() => setShowAll([...showAll, m.month])}>Show all {m.items.length}</button> : null}
        </div>
      ))}
    </details>
  );
}

import { usePersisted } from '../../persist';
import { useEffect, useState, type ReactNode } from 'react';
import { GuestMoney } from '../../GuestMoney';
import { OwnerMoney } from '../../OwnerMoney';
import { t } from './i18n';
import { balances, monthTotals, parseYen, settleUp, yen, type LedgerEntry } from './ledger';
import type { Lang } from './model';
import { Scrim } from './Scrim';
import { addLedger, confirmSplit, declineSplit, removeLedger, watchLedger, watchPendingSplits } from './store';
import { ConfirmButton } from '../../ConfirmButton';
import './splits.css';
import { confirmable, pendingSplits, splitCopy, splitLedgerLine, type SplitRequest } from './splits';
import type { KajiData } from './ui';
import { memberColor, shortDate } from './view';

/** Splitting costs between the two of them: who paid, who it was for, who owes whom, settling up. */
export function MoneyTab({ data, lang, preview, mine, previewSplits }: { data: KajiData; lang: Lang; preview?: LedgerEntry[]; mine?: ReactNode; previewSplits?: SplitRequest[] }) {
  // The preview has no Firebase, so it only has "mine" when given one.
  const [part, setPart] = useState<'mine' | 'shared'>(preview && !mine ? 'shared' : 'mine');
  const owner = data.house.members[data.me] === 'owner';
  const ownerName = data.members.find((m) => data.house.members[m.uid] === 'owner')?.name;
  const own = mine ?? (preview ? null : owner ? <OwnerMoney uid={data.me} /> : <GuestMoney uid={data.me} embedded {...(ownerName ? { ownerName } : {})} />);
  return (
    <>
      <div className="seg kaji-tabs" role="tablist" aria-label="Money">
        <button role="tab" aria-pressed={part === 'mine'} onClick={() => setPart('mine')} style={{ textTransform: 'none' }}>Mine</button>
        <button role="tab" aria-pressed={part === 'shared'} onClick={() => setPart('shared')} style={{ textTransform: 'none' }}>Shared</button>
      </div>
      {part === 'mine' ? own : <MoneyScreen data={data} lang={lang} {...(preview ? { preview } : {})} {...(previewSplits ? { previewSplits } : {})} />}
    </>
  );
}

export function MoneyScreen({ data, lang, preview, previewSplits }: { data: KajiData; lang: Lang; preview?: LedgerEntry[]; previewSplits?: SplitRequest[] }) {
  const [entries, setEntries] = useState<LedgerEntry[]>(preview ?? []);
  const [adding, setAdding] = useState(false);
  useEffect(() => (preview ? undefined : watchLedger(data.hid, setEntries)), [data.hid, preview]);
  // Splits she asked for wait here for him. Owner only, pending only, at most 20, and only while this screen is open.
  const isOwner = data.house.members[data.me] === 'owner';
  const [splits, setSplits] = useState<SplitRequest[]>(previewSplits ?? []);
  useEffect(() => (preview || previewSplits || !isOwner ? undefined : watchPendingSplits(data.hid, setSplits)), [data.hid, preview, previewSplits, isOwner]);
  const [splitBusy, setSplitBusy] = useState('');
  const net = balances(entries, data.members);
  const settle = settleUp(net);
  const name = (uid: string) => data.members.find((m) => m.uid === uid)?.name ?? '?';
  const idx = (uid: string) => Math.max(0, data.members.findIndex((m) => m.uid === uid));
  const month = new Date(data.now + 9 * 3_600_000).toISOString().slice(0, 7);
  const mt = monthTotals(entries, month);
  const line = settle ? (settle.to === data.me ? `${name(settle.from)} ${t(lang, 'owesYou')}` : settle.from === data.me ? `${t(lang, 'youOwe')} ${name(settle.to)}` : `${name(settle.from)} → ${name(settle.to)}`) : t(lang, 'allEven');
  return (
    <>
      <p className="notice">{t(lang, 'moneyAbout')}</p>
      <div className="panel kaji-bal">
        <div className="kaji-bal-head"><span className="kicker">{t(lang, 'thisMonth').toUpperCase()}</span><b className="kaji-pct">{yen(mt.total)}</b></div>
        <p className="mut kaji-line">{data.members.map((m) => `${m.name} ${yen(mt.byPayer[m.uid] ?? 0)}`).join(' · ')} {t(lang, 'spent')}</p>
        <div className="kaji-bal-head" style={{ marginTop: 6 }}><b>{line}</b>{settle ? <b className="kaji-pct" style={{ fontSize: 22 }}>{yen(settle.amount)}</b> : null}</div>
        <div className="kaji-chips">
          <button className="copy-main" onClick={() => setAdding(true)}>+ {t(lang, 'addExpense')}</button>
          {settle ? <ConfirmButton key={`${settle.from}${settle.amount}`} label={t(lang, 'settleUp')} armedLabel={`${t(lang, 'settleSure')} ${yen(settle.amount)}`} className="chip-btn" onConfirm={() => addLedger(data.hid, { at: Date.now(), by: data.me, paidBy: settle.from, amount: settle.amount, text: t(lang, 'settled'), kind: 'settle', split: { [settle.to]: 1 } })} /> : null}
        </div>
      </div>
      {isOwner ? <PendingSplits splits={pendingSplits(splits)} data={data} lang={lang} busy={splitBusy}
        onConfirm={(r) => {
          const lineOut = splitLedgerLine(r, data.me);
          if (preview || previewSplits) { setEntries((cur) => [{ ...lineOut, id: `p-${r.id}` }, ...cur]); setSplits((cur) => cur.filter((x) => x.id !== r.id)); return; }
          setSplitBusy(r.id);
          void confirmSplit(data.hid, lineOut, r.id, data.me).finally(() => setSplitBusy(''));
        }}
        onDecline={(r) => {
          if (preview || previewSplits) { setSplits((cur) => cur.filter((x) => x.id !== r.id)); return; }
          setSplitBusy(r.id);
          void declineSplit(data.hid, r.id, data.me).finally(() => setSplitBusy(''));
        }} /> : null}
      <ul className="kaji-list panel kaji-ledger">
        {entries.slice(0, 60).map((e) => (
          <li key={e.id} className="kaji-item">
            <i className="kaji-dot" style={{ background: memberColor(idx(e.paidBy)) }} />
            <span className="kaji-main"><b>{e.text}</b><small className="mut">{shortDate(e.at)} · {name(e.paidBy)}{e.split && Object.keys(e.split).length === 1 ? ` → ${name(Object.keys(e.split)[0] as string)}` : ''}</small></span>
            <b>{yen(e.amount)}</b>
            <ConfirmButton label="×" armedLabel={t(lang, 'deleteSure')} className="chip-btn kaji-x" ariaLabel={`${t(lang, 'deleteEntry')} ${e.text}`} onConfirm={() => void removeLedger(data.hid, e.id)} />
          </li>
        ))}
        {entries.length === 0 ? <li className="kaji-item mut">{t(lang, 'noExpenses')}</li> : null}
      </ul>
      {adding ? <AddSheet data={data} lang={lang} onClose={() => setAdding(false)} onSave={(e) => { addLedger(data.hid, e); setAdding(false); }} /> : null}
    </>
  );
}

/** Splits she asked for with Do it now, waiting for him: Confirm writes the ledger line, Decline (asks twice) leaves the balance as it is. */
function PendingSplits({ splits, data, lang, busy, onConfirm, onDecline }: { splits: SplitRequest[]; data: KajiData; lang: Lang; busy: string; onConfirm: (r: SplitRequest) => void; onDecline: (r: SplitRequest) => void }) {
  if (splits.length === 0) return null;
  const c = splitCopy(lang);
  const name = (uid: string) => data.members.find((m) => m.uid === uid)?.name ?? '?';
  const uids = data.members.map((m) => m.uid);
  const day = shortDate;
  return (
    <section className="panel kaji-splits" aria-label={c.title}>
      <span className="kicker">{c.title.toUpperCase()}</span>
      <ul>
        {splits.map((r) => {
          const ok = confirmable(r, uids);
          return (
            <li key={r.id} className="kaji-split">
              <p className="kaji-split-line"><b>{ok ? c.line(name(r.owes), name(r.paidBy), yen(r.amount), r.text) : r.text || '?'}</b></p>
              <p className="mut kaji-split-sub">{ok ? c.asked(name(r.by), day(r.at)) : c.broken}</p>
              <div className="kaji-split-actions">
                {ok ? <button type="button" className="copy-main" disabled={busy === r.id} onClick={() => onConfirm(r)}>{c.confirm}</button> : null}
                <ConfirmButton label={c.decline} armedLabel={c.declineArmed} className="chip-btn" onConfirm={() => onDecline(r)} />
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function AddSheet({ data, lang, onSave, onClose }: { data: KajiData; lang: Lang; onSave: (e: Omit<LedgerEntry, 'id'>) => void; onClose: () => void }) {
  const [amount, setAmount] = usePersisted('kaji-expense-yen');
  const [what, setWhat] = usePersisted('kaji-expense-what');
  const forget = () => { setAmount(''); setWhat(''); };
  const [payer, setPayer] = useState(data.me);
  const [forWho, setForWho] = useState<'both' | string>('both');
  const n = parseYen(amount);
  return (
    <Scrim onClose={onClose}>
      <form className="sheet kaji-sheet" role="dialog" aria-label={t(lang, 'addExpense')} onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => { e.preventDefault(); if (n > 0) forget(); if (n > 0) onSave({ at: Date.now(), by: data.me, paidBy: payer, amount: n, text: what.trim() || t(lang, 'addExpense'), kind: 'expense', ...(forWho === 'both' ? {} : { split: { [forWho]: 1 } }) }); }}>
        <span className="grab" />
        <b className="sheet-title">{t(lang, 'addExpense')}</b>
        <label className="kaji-field"><span>{t(lang, 'amount')}</span><input inputMode="numeric" autoFocus value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="1200" /></label>
        <label className="kaji-field"><span>{t(lang, 'what')}</span><input value={what} onChange={(e) => setWhat(e.target.value)} /></label>
        <div className="kaji-field"><span>{t(lang, 'paidBy')}</span><div className="kaji-chips">{data.members.map((m) => <button type="button" key={m.uid} className="chip-btn" aria-pressed={payer === m.uid} onClick={() => setPayer(m.uid)}>{m.name}</button>)}</div></div>
        <div className="kaji-field"><span>{t(lang, 'forWho')}</span><div className="kaji-chips">
          <button type="button" className="chip-btn" aria-pressed={forWho === 'both'} onClick={() => setForWho('both')}>{t(lang, 'forBoth')}</button>
          {data.members.map((m) => <button type="button" key={m.uid} className="chip-btn" aria-pressed={forWho === m.uid} onClick={() => setForWho(m.uid)}>{t(lang, 'forOnly')} {m.name}</button>)}
        </div></div>
        <div className="sheet-foot"><button type="button" className="chip-btn" onClick={() => { forget(); onClose(); }}>{t(lang, 'skip')}</button><button type="submit" className="copy-main" disabled={!(n > 0)}>{t(lang, 'save')}</button></div>
      </form>
    </Scrim>
  );
}

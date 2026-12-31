import { storeDraft, storedDraft } from '../../persist';
import { useEffect, useMemo, useState } from 'react';
import { TimeField } from '../../TimeField';
import { buildAsk, check, ICON, rowOf, say, splitItems, statusText, summary, switchedOff, TYPES, LIMIT, type ActionAsk, type ActionForm, type ActionType, type Problem } from './actions';
import type { Lang } from './model';
import { Scrim } from './Scrim';
import { watchLists, type KList } from './store';
import { dayKey, DAY } from './time';
import type { KajiData } from './ui';
import './actions.css';

/**
 * "Do it now": the six typed actions the other person can have done at once (CONTRACT 5). Each one is a form; what it will
 * do on his side is said before she taps. The result comes back on the same document and is shown here, with Undo.
 */
export interface DoItNowProps {
  data: KajiData; lang: Lang; owner: string; asks: ActionAsk[];
  /** Ids written from this phone and not yet seen back from the server. */
  pending: Set<string>;
  send: (a: ActionAsk) => Promise<void>;
  undo: (id: string) => Promise<void>;
  /** The preview's invented lists; live, the lists are read only while the list form is open. */
  previewLists?: KList[];
}

export function DoItNow(p: DoItNowProps) {
  const { lang, owner, asks } = p;
  const [open, setOpen] = useState<ActionType | null>(null);
  const [all, setAll] = useState(false);
  const off = switchedOff(asks);
  const shown = all ? asks.slice(0, 12) : asks.slice(0, 3);
  return (
    <section className="ga" aria-labelledby="ga-title">
      <h2 className="group-title" id="ga-title">{say(lang, 'section')}</h2>
      <div className="panel ga-panel">
        {off ? <p className="ga-off" role="status">{say(lang, 'off', { owner })}</p> : <p className="ga-about">{say(lang, 'about', { owner })}</p>}
        <div className="ga-tiles">
          {TYPES.map((ty) => (
            <button type="button" key={ty} className="ga-tile" onClick={() => setOpen(ty)}>
              <span className="ga-tile-ic" aria-hidden="true">{ICON[ty]}</span>
              <span>{say(lang, `label.${ty}`, { owner })}</span>
            </button>
          ))}
        </div>
        {asks.length ? (
          <>
            <h3 className="ga-yours">{say(lang, 'yours')}</h3>
            <ul className="ga-rows">
              {shown.map((a) => <ActionRow key={a.id} a={a} {...p} />)}
            </ul>
            {asks.length > 3 ? <button type="button" className="chip-btn ga-all" aria-expanded={all} onClick={() => setAll(!all)}>{all ? say(lang, 'less') : say(lang, 'more', { n: Math.min(asks.length, 12) - 3 })}</button> : null}
          </>
        ) : null}
      </div>
      {open ? <ActionSheet type={open} {...p} onClose={() => setOpen(null)} /> : null}
    </section>
  );
}

const names = (d: KajiData) => Object.fromEntries(d.members.map((m) => [m.uid, m.name]));

function ActionRow({ a, data, lang, owner, pending, undo }: { a: ActionAsk } & DoItNowProps) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(false);
  const row = rowOf(a, Date.now(), pending.has(a.id));
  const go = async () => {
    setBusy(true); setErr(false);
    try { await undo(a.id); } catch { setErr(true); }
    setBusy(false);
  };
  return (
    <li className="ga-row" data-state={row.state}>
      <span className="ga-ic" aria-hidden="true">{ICON[a.action.type]}</span>
      <span className="ga-main">
        <b>{say(lang, `label.${a.action.type}`, { owner })}</b>
        <small className="ga-sum">{summary(lang, a.action.type, a.action.args, names(data))}</small>
        <small className="ga-status">{statusText(lang, a, row, owner)}</small>
        {err ? <small className="ga-err" role="alert">{say(lang, 'e.send')}</small> : null}
      </span>
      <span className="ga-pill" data-state={row.state}>{say(lang, `p.${row.state}`)}</span>
      {row.canUndo || row.canCancel ? (
        <button type="button" className="chip-btn ga-undo" disabled={busy} onClick={() => void go()}>{say(lang, row.canUndo ? 'undo' : 'cancelIt')}</button>
      ) : null}
    </li>
  );
}

const tomorrow = () => dayKey(Date.now() + DAY);

function initial(type: ActionType, data: KajiData): ActionForm {
  const other = data.members.find((m) => m.uid !== data.me)?.uid ?? '';
  switch (type) {
    case 'reminder.forHim': return { title: '', date: tomorrow(), time: '' };
    case 'calendar.shared.add': return { title: '', date: tomorrow(), time: '19:00', endTime: '20:00', place: '' };
    case 'plan.trip.propose': return { place: '', date: dayKey(Date.now() + 14 * DAY), toDate: dayKey(Date.now() + 16 * DAY), note: '' };
    case 'list.addMany': return { listId: '', items: '' };
    case 'house.task.add': return { title: '', date: dayKey(Date.now()) };
    case 'money.split.request': return { amount: '', what: '', payer: data.me, owes: other };
  }
}

/** What was typed, not the days and choices, which go stale: it outlives a reload until it is sent or cancelled. */
const WORDS: (keyof ActionForm)[] = ['title', 'place', 'note', 'items', 'amount', 'what'];
function keptWords(type: ActionType): ActionForm {
  try { return JSON.parse(storedDraft(`ga-${type}`, '') || '{}') as ActionForm; } catch { return {}; }
}

function ActionSheet({ type, data, lang, owner, asks, pending, send, undo, previewLists, onClose }: DoItNowProps & { type: ActionType; onClose: () => void }) {
  const [f, setF] = useState<ActionForm>(() => ({ ...initial(type, data), ...keptWords(type) }));
  const [problem, setProblem] = useState<Problem | null>(null);
  const [sendErr, setSendErr] = useState(false);
  const [sentId, setSentId] = useState<string | null>(null);
  const [sentAsk, setSentAsk] = useState<ActionAsk | null>(null);
  const [lists, setLists] = useState<KList[] | null>(previewLists ?? null);
  useEffect(() => {
    if (type !== 'list.addMany' || previewLists) return undefined;
    return watchLists(data.hid, setLists);       // one listener, only while this form is open
  }, [type, data.hid, previewLists]);
  useEffect(() => {
    if (lists && lists.length && !f.listId) setF((x) => ({ ...x, listId: lists[0]!.id }));
  }, [lists, f.listId]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);

  const me = data.members.find((m) => m.uid === data.me);
  const set = (k: keyof ActionForm) => (v: string) => { setF((x) => ({ ...x, [k]: v })); if (WORDS.includes(k)) storeDraft(`ga-${type}`, JSON.stringify({ ...keptWords(type), [k]: v })); setProblem(null); setSendErr(false); };
  const ctx = useMemo(() => ({ now: Date.now(), members: data.house.members, listIds: (lists ?? []).map((l) => l.id) }), [data.house.members, lists]);
  const submit = async () => {
    const r = check(type, f, { ...ctx, now: Date.now() });
    if (!r.ok) { setProblem(r); return; }
    const ask = buildAsk(type, r.args, { uid: data.me, name: me?.name ?? '' }, summary(lang, type, r.args, Object.fromEntries(data.members.map((m) => [m.uid, m.name]))));
    setSentAsk(ask); setSentId(ask.id); setSendErr(false);
    // With no signal the answer can take hours: what was sent must not wait in the form meanwhile.
    const words = storedDraft(`ga-${type}`, '');
    storeDraft(`ga-${type}`, '');
    try { await send(ask); } catch { storeDraft(`ga-${type}`, words); setSentId(null); setSendErr(true); }
  };
  const err = (field: string) => (problem?.field === field ? say(lang, `e.${problem.code}`, { max: problem.max ?? '' }) : null);
  const live = sentId ? asks.find((a) => a.id === sentId) ?? sentAsk : null;
  const label = say(lang, `label.${type}`, { owner });

  const field = (k: keyof ActionForm, key: string, el: React.ReactNode) => (
    <label className="kaji-field ga-field" data-bad={problem?.field === k || undefined}>
      <span>{say(lang, key)}</span>{el}{err(k) ? <small className="ga-err" role="alert">{err(k)}</small> : null}
    </label>
  );
  const input = (k: keyof ActionForm, key: string, extra: React.InputHTMLAttributes<HTMLInputElement> = {}) =>
    field(k, key, <input className="ga-input" value={f[k] ?? ''} aria-invalid={problem?.field === k || undefined} onChange={(e) => set(k)(e.target.value)} {...extra} />);
  const time = (k: keyof ActionForm, key: string, clear: boolean) => (
    <div className="kaji-field ga-field" data-bad={problem?.field === k || undefined}>
      <span>{say(lang, key)}</span>
      <TimeField bare label={say(lang, key)} value={f[k] ?? ''} onChange={set(k)} {...(clear ? { clearLabel: '✕' } : {})} cancelLabel={say(lang, 'cancel')} />
      {err(k) ? <small className="ga-err" role="alert">{err(k)}</small> : null}
    </div>
  );
  const memberSelect = (k: 'payer' | 'owes', key: string) => field(k, key, (
    <select className="ga-input" value={f[k] ?? ''} onChange={(e) => set(k)(e.target.value)}>
      {data.members.map((m) => <option key={m.uid} value={m.uid}>{m.name}</option>)}
    </select>
  ));

  let body: React.ReactNode = null;
  if (type === 'reminder.forHim') body = <>{input('title', 'f.title', { maxLength: LIMIT.title, enterKeyHint: 'next' })}<div className="ga-two">{input('date', 'f.date', { type: 'date' })}{time('time', 'f.timeOpt', true)}</div></>;
  if (type === 'calendar.shared.add') body = <>{input('title', 'f.title', { maxLength: LIMIT.title })}{input('date', 'f.date', { type: 'date' })}<div className="ga-two">{time('time', 'f.start', false)}{time('endTime', 'f.endTime', false)}</div>{err('endTime') ? null : <small className="mut ga-note">{say(lang, 'hourNote')}</small>}{input('place', 'f.place', { maxLength: LIMIT.place })}</>;
  if (type === 'plan.trip.propose') body = <>{input('place', 'f.where', { maxLength: LIMIT.place })}<div className="ga-two">{input('date', 'f.start', { type: 'date' })}{input('toDate', 'f.toDate', { type: 'date' })}</div>{field('note', 'f.note', <textarea className="ga-input" rows={2} maxLength={LIMIT.note} value={f.note ?? ''} onChange={(e) => set('note')(e.target.value)} />)}</>;
  if (type === 'list.addMany') {
    body = lists === null ? <p className="mut">{say(lang, 'loadingLists')}</p> : !lists.length ? <p className="ga-off">{say(lang, 'noLists')}</p> : (
      <>
        {field('listId', 'f.listId', <select className="ga-input" value={f.listId ?? ''} onChange={(e) => set('listId')(e.target.value)}>{lists.map((l) => <option key={l.id} value={l.id}>{l.title}</option>)}</select>)}
        {field('items', 'f.items', <textarea className="ga-input" rows={5} value={f.items ?? ''} onChange={(e) => set('items')(e.target.value)} />)}
        <small className="mut ga-note num">{say(lang, 'itemsCount', { n: splitItems(f.items ?? '').length, max: LIMIT.items })}</small>
      </>
    );
  }
  if (type === 'house.task.add') body = <>{input('title', 'f.chore', { maxLength: LIMIT.title })}{input('date', 'f.date', { type: 'date' })}</>;
  if (type === 'money.split.request') {
    const n = Number((f.amount ?? '').replace(/[^\d]/g, ''));
    const nm = (u?: string) => data.members.find((m) => m.uid === u)?.name ?? '?';
    body = (
      <>
        <div className="ga-two">{input('amount', 'f.amount', { inputMode: 'numeric', maxLength: 12, placeholder: '¥' })}{input('what', 'f.what', { maxLength: LIMIT.title })}</div>
        <div className="ga-two">{memberSelect('payer', 'f.payer')}{memberSelect('owes', 'f.owes')}</div>
        {n > 0 && f.payer !== f.owes ? <p className="ga-split num">{say(lang, 'splitLine', { owes: nm(f.owes), payer: nm(f.payer), n: n.toLocaleString('en-US') })}</p> : null}
      </>
    );
  }

  const row = live ? rowOf(live, Date.now(), pending.has(live.id) || !asks.some((a) => a.id === live.id)) : null;
  return (
    <Scrim onClose={onClose} done={!!live}>
      <form className="sheet kaji-sheet ga-sheet" role="dialog" aria-modal="true" aria-label={label} onClick={(e) => e.stopPropagation()} onSubmit={(e) => { e.preventDefault(); void submit(); }} noValidate>
        <span className="grab" />
        <div className="ga-head"><span className="ga-head-ic" aria-hidden="true">{ICON[type]}</span><b className="sheet-title">{label}</b></div>
        <p className="ga-does">{say(lang, `does.${type}`, { owner })}</p>
        {live && row ? (
          <>
            <div className="ga-result" data-state={row.state} role="status">
              <span className="ga-pill" data-state={row.state}>{say(lang, `p.${row.state}`)}</span>
              <p>{statusText(lang, live, row, owner)}</p>
              <small className="mut">{summary(lang, live.action.type, live.action.args, Object.fromEntries(data.members.map((m) => [m.uid, m.name])))}</small>
            </div>
            <div className="sheet-foot">
              {row.canUndo || row.canCancel ? <button type="button" className="chip-btn" onClick={() => void undo(live.id)}>{say(lang, row.canUndo ? 'undo' : 'cancelIt')}</button> : <button type="button" className="chip-btn" onClick={() => { setSentId(null); setSentAsk(null); setF(initial(type, data)); }}>{say(lang, 'again')}</button>}
              <button type="button" className="copy-main ga-main-btn" onClick={onClose}>{say(lang, 'close')}</button>
            </div>
          </>
        ) : (
          <>
            {body}
            {sendErr ? <p className="ga-err" role="alert">{say(lang, 'e.send')}</p> : null}
            <div className="sheet-foot">
              <button type="button" className="chip-btn" onClick={() => { storeDraft(`ga-${type}`, ''); onClose(); }}>{say(lang, 'cancel')}</button>
              <button type="submit" className="copy-main ga-main-btn" disabled={type === 'list.addMany' && !lists?.length}>{say(lang, 'doIt')}</button>
            </div>
          </>
        )}
      </form>
    </Scrim>
  );
}

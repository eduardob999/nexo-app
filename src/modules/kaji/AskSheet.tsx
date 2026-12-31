import { usePersisted } from '../../persist';
import { useState } from 'react';
import { KINDS, problem, settled, whenFrom, type Ask, type AskKind, type StoredAsk } from './asks';
import { Scrim } from './Scrim';
import { t } from './i18n';
import type { Lang } from './model';
import type { KajiActions, KajiData } from './ui';
import { TimeField } from '../../TimeField';

/** The request button for the other person: pick a kind, write a line, send. It becomes a card on the owner's board.
 * `asks` comes from the one listener TodayScreen holds; the typed guest actions in it are shown by DoItNow, not here. */
export function AskButton({ data, lang, actions, asks: all }: { data: KajiData; lang: Lang; actions: KajiActions; asks: StoredAsk[] }) {
  const owner = data.members.find((m) => data.house.members[m.uid] === 'owner');
  const [open, setOpen] = useState(false);
  const [calling, setCalling] = useState(false);
  if (!owner || owner.uid === data.me) return null;
  const asks = all.filter((a): a is Ask => a.kind !== 'action').slice(0, 8);
  const old = asks.filter((a) => settled(a, data.now)), fresh = asks.filter((a) => !old.includes(a));
  const row = (a: Ask) => (
    <div key={a.id}>
      <span className="kaji-askrow mut"><span>{a.kind === 'call' ? '📣' : KINDS.find((k) => k.id === a.kind)?.icon} {a.text.length > 44 ? a.text.slice(0, 44) + '…' : a.text}</span><small>{a.state === 'done' ? t(lang, 'askDone') : a.kind === 'call' ? t(lang, 'callWaiting') : t(lang, 'askNew')}</small></span>
      {a.answer ? <p className="kaji-answer">{a.answer}</p> : null}
    </div>
  );
  return (
    <>
      <div className="panel kaji-ask">
        <button className="copy-main" onClick={() => setCalling(true)}>📣 {t(lang, 'callNexo')}</button>
        <button className="chip-btn" onClick={() => setOpen(true)}>🙋 {t(lang, 'ask').replace('{owner}', owner.name)}</button>
        {fresh.map(row)}
        {old.length ? <details className="kaji-askold"><summary>{t(lang, 'askEarlier')} ({old.length})</summary>{old.map(row)}</details> : null}
      </div>
      {calling ? <CallSheet lang={lang} owner={owner.name} onClose={() => setCalling(false)} onSend={(text) => actions.ask('call', text, null)} /> : null}
      {open ? <AskSheet lang={lang} owner={owner.name} onClose={() => setOpen(false)} onSend={(kind, text, when) => actions.ask(kind, text, when)} /> : null}
    </>
  );
}

function CallSheet({ lang, owner, onSend, onClose }: { lang: Lang; owner: string; onSend: (text: string) => Promise<boolean | void>; onClose: () => void }) {
  const [text, setText] = usePersisted('kaji-call');
  const [err, setErr] = useState('');
  const [state, setState] = useState<'write' | 'sending' | 'sent' | 'kept'>('write');
  const submit = async () => {
    const p = problem('call', text, null);
    if (p) { setErr(t(lang, p === 'long' ? 'askLong' : 'askShort')); return; }
    setState('sending');
    try { setState((await onSend(text.trim())) === false ? 'kept' : 'sent'); setText(''); } catch { setState('write'); setErr(t(lang, 'askFailed')); }
  };
  return (
    <Scrim onClose={onClose} done={state === 'sent' || state === 'kept'}>
      <form className="sheet kaji-sheet" role="dialog" aria-label={t(lang, 'callNexo')} onClick={(e) => e.stopPropagation()} onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        <span className="grab" />
        <div><b className="sheet-title">{t(lang, 'callNexo')}</b><p className="mut sheet-sub">{t(lang, 'callAbout').replace('{owner}', owner)}</p></div>
        {state === 'sent' || state === 'kept' ? (
          <><p role="status">{t(lang, state === 'kept' ? 'askKept' : 'callSent')}</p><div className="sheet-foot"><span /><button type="button" className="copy-main" onClick={onClose}>OK</button></div></>
        ) : (
          <>
            <label className="kaji-field"><span>{t(lang, 'callText')}</span><textarea rows={3} maxLength={400} value={text} onChange={(e) => { setText(e.target.value); setErr(''); }} /></label>
            {err ? <p className="mut" role="alert">{err}</p> : null}
            <div className="sheet-foot"><button type="button" className="chip-btn" onClick={() => { setText(''); onClose(); }}>{t(lang, 'cancel')}</button><button type="submit" className="copy-main" disabled={state === 'sending'}>{t(lang, 'callNexo')}</button></div>
          </>
        )}
      </form>
    </Scrim>
  );
}

function AskSheet({ lang, owner, onSend, onClose }: { lang: Lang; owner: string; onSend: (k: AskKind, text: string, when: number | null) => Promise<boolean | void>; onClose: () => void }) {
  const [kind, setKind] = useState<AskKind>('question');
  const [text, setText] = usePersisted('kaji-ask');
  const [date, setDate] = useState('');
  const [time, setTime] = useState('');
  const [err, setErr] = useState('');
  const [state, setState] = useState<'write' | 'sending' | 'sent' | 'kept'>('write');
  const def = KINDS.find((k) => k.id === kind)!;
  const when = whenFrom(date, time);
  const submit = async () => {
    const p = problem(kind, text, when);
    if (p) { setErr(t(lang, p === 'when' ? 'askNeedWhen' : p === 'long' ? 'askLong' : 'askShort')); return; }
    setState('sending');
    try { setState((await onSend(kind, text.trim(), def.needsWhen ? when : null)) === false ? 'kept' : 'sent'); setText(''); } catch { setState('write'); setErr(t(lang, 'askFailed')); }
  };
  return (
    <Scrim onClose={onClose} done={state === 'sent' || state === 'kept'}>
      <form className="sheet kaji-sheet" role="dialog" aria-label={t(lang, 'ask').replace('{owner}', owner)} onClick={(e) => e.stopPropagation()} onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        <span className="grab" />
        <div><b className="sheet-title">{t(lang, 'ask').replace('{owner}', owner)}</b><p className="mut sheet-sub">{t(lang, 'askAbout')}</p></div>
        {state === 'sent' || state === 'kept' ? (
          <><p role="status">{t(lang, state === 'kept' ? 'askKept' : 'askSent')}</p><div className="sheet-foot"><span /><button type="button" className="copy-main" onClick={onClose}>OK</button></div></>
        ) : (
          <>
            <div className="kaji-field"><span>{t(lang, 'askKind')}</span>
              <div className="kaji-chips">{KINDS.map((k) => <button type="button" key={k.id} className="chip-btn" aria-pressed={kind === k.id} title={k.hint[lang]} onClick={() => setKind(k.id)}>{k.icon} {k.label[lang]}</button>)}</div>
              <small className="mut">{def.hint[lang]}</small></div>
            <label className="kaji-field"><span>{t(lang, 'askText')}</span><textarea rows={3} maxLength={400} value={text} onChange={(e) => { setText(e.target.value); setErr(''); }} /></label>
            {def.needsWhen ? (
              <div className="kaji-row">
                <label className="kaji-field"><span>{t(lang, 'askWhen')}</span><input type="date" value={date} onChange={(e) => { setDate(e.target.value); setErr(''); }} /></label>
                <div className="kaji-field"><span>{t(lang, 'askTime')}</span><TimeField bare label={t(lang, 'askTime')} value={time} onChange={setTime} clearLabel="✕" cancelLabel={t(lang, 'cancel')} /></div>
              </div>
            ) : null}
            {err ? <p className="mut" role="alert">{err}</p> : null}
            <div className="sheet-foot"><button type="button" className="chip-btn" onClick={() => { setText(''); onClose(); }}>{t(lang, 'skip')}</button><button type="submit" className="copy-main" disabled={state === 'sending'}>{t(lang, 'askSend')}</button></div>
          </>
        )}
      </form>
    </Scrim>
  );
}

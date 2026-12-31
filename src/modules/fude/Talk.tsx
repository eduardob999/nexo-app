/**
 * The Talk view (rules in talk.ts, answers from relaunch/talk_core.py): the whole report, and one box to talk to. A message is
 * his version of a passage, something to change, or a question. The answer appears under the paragraph it is about, one at a time.
 */
import { onEnterSend } from '../../enterkey';
import { useEffect, useRef, useState } from 'react';
import { ConfirmButton, useOneTap } from '../../ConfirmButton';
import { usePersisted } from '../../persist';
import type { ComposeApi } from './Compose';
import type { FudeDoc } from './documents';
import { useKeptEdit } from './field';
import { assemble, currentSlot, LINES, fixSegments, isMine, isNote, newId, ownText, slotText, wordRange, type Compose, type Fix, type Slot } from './compose';
import { enWords } from './lengths';
import { before, changedSlots, isGeneral, nextDraft, nextOrder, roomText, setWords, takeWords, turnsOf, turnSlot, undoOne, undoPatch, UNEVEN, type Turn } from './talk';

export function TalkView({ doc, capi, onCheck }: { doc: FudeDoc; capi: ComposeApi; onCheck: () => void }) {
  const c = doc.compose as Compose;
  const slots = c.slots ?? [];
  const paras = slots.filter((s) => s.kind === 'para');
  const left = paras.filter((s) => !isMine(c, s) && !isNote(s));
  const cur = currentSlot(c);
  const turns = turnsOf(c);
  const last = turns[turns.length - 1];
  // A change over the report is answered above the text, with the paragraphs it changed marked; anything else under its paragraph.
  const general = !!last && last.status === 'ready' && isGeneral(last);
  const changed = general ? changedSlots(c, last) : [];
  const at = last && !general ? turnSlot(c, last) : undefined;
  const [open, setOpen] = useState<string>();
  const [said, setSaid] = usePersisted(`fude-${doc.id}-talk`);
  const range = wordRange(doc);
  const words = enWords(assemble(c));
  const room = roomText(words, range);
  const card = useRef<HTMLDivElement | null>(null);
  // A new message or its answer is brought into view; opening the report is not a reason to scroll.
  const seen = useRef(last ? `${last.id}${last.status}` : '');
  useEffect(() => {
    const k = last ? `${last.id}${last.status}` : '';
    if (k === seen.current) return;
    seen.current = k;
    card.current?.scrollIntoView({ block: 'center', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }, [last?.id, last?.status]); // eslint-disable-line react-hooks/exhaustive-deps
  const busy = last?.status === 'requested' || last?.status === 'working';
  const post = (t: string) => {
    capi.sendTurn(doc, { id: newId('t'), order: nextOrder(c), said: t, status: 'requested', at: new Date().toISOString(), ...(cur ? { slot: cur.id } : {}), room: { words, ...range } });
    setOpen(undefined);
  };
  const send = () => { const t = said.trim(); if (t) { post(t); setSaid(''); } };
  const jump = (id: string) => { setOpen(id); document.getElementById(`talk-${id}`)?.scrollIntoView({ block: 'center', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); };
  const tap = (s: Slot) => { capi.save(doc, { current: s.id }); setOpen(open === s.id ? undefined : s.id); };
  const answer = last ? <div ref={card}><Answer key={last.id} doc={doc} capi={capi} t={last} n={paras.findIndex((s) => s.id === last.suggest?.slot) + 1} changed={changed.map((id) => ({ id, n: paras.findIndex((s) => s.id === id) + 1 }))} onJump={jump} /></div> : null;
  return (
    <div className="talk">
      {last ? null : <p className="talk-hint">Say your version of a paragraph, say what to change, or ask. What you do not mention stays as it is.</p>}
      {left.length ? <p className="talk-key"><span aria-hidden="true" /> still the draft's wording</p> : null}
      {general ? answer : null}
      <article className="talk-text" aria-label="The report">
        {slots.map((s) => (s.kind === 'heading' ? <h2 key={s.id} className="cmp-h">{s.text}</h2> : (
          <div key={s.id} id={`talk-${s.id}`}>
            <Para doc={doc} capi={capi} s={s} n={paras.indexOf(s) + 1} here={cur?.id === s.id} open={open === s.id} changed={changed.includes(s.id) ? last : undefined} onTap={() => tap(s)} onClose={() => setOpen(undefined)}
              fixes={last?.status === 'ready' && !last.undone ? last.changes?.filter((x) => x.slot === s.id && x.now === ownText(c, s.id)).pop()?.fixes : undefined} />
            {at === s.id ? answer : null}
          </div>
        )))}
        {last && !at && !general ? answer : null}
      </article>
      <div className="flow-nav">
        {left.length > 0 && left.length < paras.length ? <ConfirmButton className="tool-chip" label={`The other ${left.length === 1 ? 'one is' : `${left.length} are`} fine`} armedLabel="Tap again: keeps the draft's wording there" onConfirm={() => capi.save(doc, { keep: [...(c.keep ?? []), ...left.map((s) => s.id)] })} /> : !left.length && paras.length > 3 ? <button type="button" className="tool-chip" disabled={busy} onClick={() => post(UNEVEN)}>Uneven paragraphs</button> : <span />}
        <button type="button" className={`flow-next${left.length ? '' : ' ready'}`} onClick={onCheck}>Final check</button>
      </div>
      {turns.length > 1 ? (
        <details className="cmp-more talk-past"><summary>Earlier messages ({turns.length - 1})</summary>
          <ul className="cmp-list">{turns.slice(0, -1).reverse().map((t) => <li key={t.id}><p className="cmp-heard">{t.said}</p><p>{t.reply}{t.undone ? ' (taken back)' : ''}</p></li>)}</ul>
        </details>
      ) : null}
      <div className="talk-bar">
        <p className="talk-status"><span>{cur ? `At paragraph ${paras.indexOf(cur) + 1} of ${paras.length}` : ''}</span><span className={room.over ? 'bad' : ''}>{room.text}</span></p>
        <div className="talk-say">
          <textarea className="hw-answer" rows={1} value={said} autoCorrect="off" spellCheck={false} aria-label="Talk about the report" placeholder="Say it, change it, or ask"
            onChange={(e) => setSaid(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && !e.nativeEvent.isComposing) { e.preventDefault(); send(); } else onEnterSend(e, send); }} />
          <button type="button" className="flow-primary" disabled={!said.trim()} onClick={send}>Send</button>
        </div>
      </div>
    </div>
  );
}

function Para({ doc, capi, s, n, here, open, changed, onTap, onClose, fixes }: { doc: FudeDoc; capi: ComposeApi; s: Slot; n: number; here: boolean; open: boolean; /** The change over the report that altered this paragraph. */ changed?: Turn | undefined; onTap: () => void; onClose: () => void; fixes?: Fix[] | undefined }) {
  const c = doc.compose as Compose;
  const [edit, setEdit] = useKeptEdit(`fude-${doc.id}-${s.id}-own`);
  const mine = isMine(c, s);
  const text = slotText(c, s) || s.text;
  const was = changed ? before(c, changed, s.id) : undefined;
  if (edit !== null) {
    return (
      <div className="talk-edit">
        <textarea className="hw-answer" rows={6} value={edit} aria-label={`Paragraph ${n}`} onChange={(e) => setEdit(e.target.value)} autoFocus />
        <div className="fude-tool-actions">
          <button type="button" className="tool-chip" onClick={() => setEdit(null)}>Cancel</button>
          <button type="button" className="flow-primary" disabled={!edit.trim()} onClick={() => { capi.save(doc, setWords(c, s.id, edit)); setEdit(null); onClose(); }}>Save</button>
        </div>
      </div>
    );
  }
  return (
    <>
      <button type="button" className={`talk-p${mine ? '' : ' draft'}${here ? ' here' : ''}${changed ? ' changed' : ''}`} aria-expanded={open} aria-label={`Paragraph ${n}${mine ? '' : ", still the draft's wording"}${changed ? ', changed just now' : ''}. ${text}`} onClick={onTap}>
        <span className="talk-n" aria-hidden="true">{n}</span>
        <span style={LINES}>{fixes?.length ? fixSegments(text, fixes).map((g, i) => (g.fix ? <mark key={i} className={`cmp-fix why-${g.fix.why}`}>{g.text}</mark> : <span key={i}>{g.text}</span>)) : text}</span>
      </button>
      {open ? (
        <div className="fude-tool-actions talk-acts">
          <button type="button" className="tool-chip" onClick={() => setEdit(text)}>Edit</button>
          {mine || isNote(s) ? null : <button type="button" className="tool-chip" onClick={() => { capi.save(doc, { keep: [...(c.keep ?? []), s.id], current: nextDraft(c, s.id) ?? s.id }); onClose(); }}>Fine as it is</button>}
          {was !== undefined && changed ? (<>
            <button type="button" className="tool-chip" onClick={() => { const p = undoOne(c, changed, s.id); if (p) capi.save(doc, p); }}>Put this one back</button>
            <details className="cmp-more"><summary>Before the change</summary><p className="cmp-heard" style={LINES}>{was}</p></details>
          </>) : null}
          {was === undefined && ownText(c, s.id) && s.text ? <details className="cmp-more"><summary>The draft's version</summary><p className="cmp-heard" style={LINES}>{s.text}</p></details> : null}
        </div>
      ) : null}
    </>
  );
}

function Answer({ doc, capi, t, n, changed, onJump }: { doc: FudeDoc; capi: ComposeApi; t: Turn; n: number; changed: { id: string; n: number }[]; onJump: (id: string) => void }) {
  const c = doc.compose as Compose;
  const one = useOneTap();
  if (t.status === 'requested' || t.status === 'working') {
    return <section className="talk-a busy" aria-busy="true"><p className="talk-said">{t.said}</p><p className="mut" role="status">Reading it…</p></section>;
  }
  if (t.status === 'error') {
    return (
      <section className="talk-a"><p className="talk-said">{t.said}</p><p className="fude-tool-warn" role="alert">{t.reply}</p>
        <div className="fude-tool-actions"><button type="button" className="flow-primary" onClick={() => capi.sendTurn(doc, { ...t, status: 'requested' })}>Try again</button></div></section>
    );
  }
  const undo = undoPatch(c, t);
  const fixes = (t.changes ?? []).flatMap((x) => x.fixes ?? []);
  // A repair it did not dare make: his tap makes it.
  const leftOut = t.undone ? [] : (t.changes ?? []).flatMap((x) => (x.left ?? []).filter((f) => ownText(c, x.slot).includes(f.from)).map((f) => ({ f, slot: x.slot })));
  const offer = t.suggest && !t.suggest.used && !t.undone ? t.suggest : undefined;
  return (
    <section className="talk-a" aria-label="Answer" aria-live="polite">
      <p className="talk-said">{t.said}</p>
      <p>{t.undone ? 'Taken back.' : t.reply}</p>
      {changed.length ? (
        <div className="talk-changed"><span>Changed</span>{changed.map((x) => <button key={x.id} type="button" className="tool-chip" aria-label={`Go to paragraph ${x.n}`} onClick={() => onJump(x.id)}>{x.n}</button>)}</div>
      ) : null}
      {!t.undone && t.flags?.length ? <ul className="talk-flags">{t.flags.map((f) => <li key={f}>{f}</li>)}</ul> : null}
      {leftOut.map(({ f, slot }, i) => (
        <div key={i} className="talk-left"><span>Left as heard: “{f.from}”</span>
          <button type="button" className="tool-chip" onClick={() => one(() => capi.save(doc, takeWords(c, t, slot, ownText(c, slot).replace(f.from, () => f.to))))}>Make it “{f.to}”</button></div>
      ))}
      {offer ? (
        <div className="talk-offer"><span className="kicker">For paragraph {n}</span><p style={LINES}>{offer.text}</p>
          <button type="button" className="flow-primary" onClick={() => one(() => capi.save(doc, takeWords(c, t, offer.slot, offer.text)))}>Use this version</button></div>
      ) : null}
      {!t.undone && t.ask ? <p className="talk-ask">{t.ask}</p> : null}
      {(undo || fixes.length) && !t.undone ? (
        <div className="talk-foot">
          {fixes.length ? <details className="cmp-more"><summary>{fixes.length} small fix{fixes.length === 1 ? '' : 'es'}</summary>
            <ul className="cmp-list">{fixes.map((f, i) => <li key={i}><s>{f.from}</s> → {f.to}{f.note ? <small> · {f.note}</small> : null}</li>)}</ul></details> : <span />}
          {undo ? <button type="button" className="tool-chip" onClick={() => one(() => capi.save(doc, undo))}>{changed.length > 1 ? 'Undo all of it' : 'Undo'}</button> : null}
        </div>
      ) : null}
    </section>
  );
}

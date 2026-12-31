import { useEffect, useMemo, useState } from 'react';
import { ConfirmButton } from '../ConfirmButton';
import type { Card } from '../types';
import { dueText } from '../urgency';
import { daysTo, inDays, mayBelong, planView, progress, stepOf, sureOnes, type PlanDoc } from './model';
import { addSteps, deletePlan, dropStep, makePlan, notThis, renamePlan, usePlans } from './store';
import './plans.css';

const href = (id: string) => `#/plans/${encodeURIComponent(id)}`;
const dayText = (day: string) => new Date(`${day}T00:00:00`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });

function Back({ to = '#/plans' }: { to?: string }) {
  return (
    <button type="button" className="icon-btn" aria-label="Back" onClick={() => { if (window.history.length > 1) window.history.back(); else window.location.hash = to; }}>
      <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m15 5-7 7 7 7" /></svg>
    </button>
  );
}

function Bar({ done, total }: { done: number; total: number }) {
  return <span className="plan-bar" aria-hidden="true"><i style={{ transform: `scaleX(${total ? done / total : 0})` }} /></span>;
}

/** Cards to tick, those that seem to belong first, and a search over all open ones. */
function Picker({ offered, all, picked, onToggle, now }: { offered: Card[]; all: Card[]; picked: ReadonlySet<string>; onToggle: (id: string) => void; now: Date }) {
  const [q, setQ] = useState('');
  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const chosen = all.filter((c) => picked.has(c.id) && !offered.some((o) => o.id === c.id));
  const list = words.length ? all.filter((c) => { const t = `${c.title ?? ''} ${c.place ?? ''} ${c.last?.text ?? ''}`.toLowerCase(); return words.every((w) => t.includes(w)); }).slice(0, 30) : [...chosen, ...offered];
  return (
    <>
      <input className="plan-find" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find another card" aria-label="Find another card" enterKeyHint="search" />
      {list.length === 0 ? <p className="notice">{words.length ? 'No open card has those words.' : 'Name the plan, and the cards that seem to belong appear here.'}</p> : null}
      <ul className="plan-pick">
        {list.map((c) => (
          <li key={c.id}><label><input type="checkbox" checked={picked.has(c.id)} onChange={() => onToggle(c.id)} /><span><b>{c.title ?? c.id}</b><small>{dueText(c, now)}</small></span></label></li>
        ))}
      </ul>
    </>
  );
}

function NewPlan({ uid, cards, first, plans, now }: { uid: string; cards: Card[]; first?: Card | undefined; plans: PlanDoc[]; now: Date }) {
  const [name, setName] = useState('');
  const [day, setDay] = useState('');
  /** What he ticked or unticked himself; the rest follows the name. */
  const [mine, setMine] = useState<Record<string, boolean>>(() => (first ? { [first.id]: true } : {}));
  const offered = useMemo(() => mayBelong(name, cards.filter((c) => mine[c.id]), cards), [name, cards, mine]);
  const sure = useMemo(() => new Set(sureOnes(name, offered)), [name, offered]);
  const picked = new Set(cards.filter((c) => mine[c.id] ?? sure.has(c.id)).map((c) => c.id));
  const save = () => {
    const id = makePlan(uid, name.trim(), day, cards.filter((c) => picked.has(c.id)).map(stepOf));
    window.location.replace(href(id));
  };
  return (
    <main className="screen plans">
      <header className="thread-top"><Back /><span className="kicker">{first ? 'ADD TO A PLAN' : 'NEW PLAN'}</span></header>
      {first ? <p className="plan-for">{first.title}</p> : null}
      {first && plans.length ? (
        <ul className="plan-list">{plans.map((p) => (
          <li key={p.id}><button type="button" className="plan-row" onClick={() => { addSteps(uid, p.id, [stepOf(first)]); window.location.replace(href(p.id)); }}><b>{p.name}</b><small>{p.day ? dayText(p.day) : `${p.steps.length} cards`}</small></button></li>
        ))}</ul>
      ) : null}
      {first && plans.length ? <h2 className="group-title">Or a new plan</h2> : null}
      <form className="plan-form" onSubmit={(e) => { e.preventDefault(); if (name.trim() && picked.size) save(); }}>
        <label>Name<input value={name} onChange={(e) => setName(e.target.value)} placeholder="Move to the new house" maxLength={60} autoFocus={!first} /></label>
        <label>Main day, if it has one<input type="date" value={day} onChange={(e) => setDay(e.target.value)} /></label>
        <Picker offered={offered} all={cards.filter((c) => c.status !== 'done')} picked={picked} onToggle={(id) => setMine((m) => ({ ...m, [id]: !picked.has(id) }))} now={now} />
        <div className="plan-save"><button type="submit" className="send-wide" disabled={!name.trim() || picked.size === 0}>{picked.size ? `Make plan with ${picked.size} ${picked.size === 1 ? 'card' : 'cards'}` : 'Make plan'}</button></div>
      </form>
    </main>
  );
}

function OnePlan({ uid, plan, cards, now }: { uid: string; plan: PlanDoc; cards: Card[]; now: Date }) {
  const v = planView(plan, cards);
  const [editing, setEditing] = useState(false);
  const [adding, setAdding] = useState<Set<string> | null>(null);
  const [name, setName] = useState(plan.name);
  const [day, setDay] = useState(plan.day ?? '');
  const offered = useMemo(() => mayBelong(plan.name, v.open.map((s) => s.card), cards, [...(plan.not ?? []), ...plan.steps.map((s) => s.id)], 4), [plan, cards]);   // eslint-disable-line react-hooks/exhaustive-deps
  // Titles and days change while a card is open. The plan keeps the last ones, to name it once it is finished.
  const drift = v.open.filter((s) => { const o = plan.steps.find((x) => x.id === s.id); return o && (o.title !== s.title || (o.due ?? '') !== (s.due ?? '')); });
  const key = drift.map((s) => `${s.id}${s.title}${s.due ?? ''}`).join('|');
  useEffect(() => { if (key) addSteps(uid, plan.id, drift.map((s) => stepOf(s.card))); }, [key]);   // eslint-disable-line react-hooks/exhaustive-deps
  const n = plan.day ? daysTo(plan.day, now) : null;
  const before = v.open.filter((s) => !plan.day || (s.due ?? '') < plan.day || !s.due), after = v.open.filter((s) => !before.includes(s));
  const row = (s: (typeof v.open)[number]) => {
    const late = !!s.due && daysTo(s.due, now) < 0;
    return (
      <li key={s.id} className="plan-step" data-late={late ? '' : undefined} data-next={s === v.next ? '' : undefined}>
        <a href={`#/card/${encodeURIComponent(s.id)}`}><b>{s.title}</b><small>{dueText(s.card, now)}{s.card.for === 'nexo' ? ' · with Nexo' : ''}</small></a>
        {editing ? <button type="button" className="icon-btn" aria-label={`Take out: ${s.title}`} onClick={() => dropStep(uid, plan.id, s.id)}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg></button> : null}
      </li>
    );
  };
  if (adding) {
    const rest = cards.filter((c) => c.status !== 'done' && !plan.steps.some((s) => s.id === c.id));
    return (
      <main className="screen plans">
        <header className="thread-top"><button type="button" className="chip-btn small" onClick={() => setAdding(null)}>Cancel</button><span className="kicker">ADD CARDS</span></header>
        <h1 className="thread-title">{plan.name}</h1>
        <Picker offered={mayBelong(plan.name, v.open.map((s) => s.card), rest, plan.not)} all={rest} picked={adding} now={now}
          onToggle={(id) => setAdding((a) => { const x = new Set(a); if (!x.delete(id)) x.add(id); return x; })} />
        <div className="plan-save"><button type="button" className="send-wide" disabled={adding.size === 0} onClick={() => { addSteps(uid, plan.id, rest.filter((c) => adding.has(c.id)).map(stepOf)); setAdding(null); }}>{adding.size ? `Add ${adding.size}` : 'Add'}</button></div>
      </main>
    );
  }
  return (
    <main className="screen plans">
      <header className="thread-top"><Back /><span className="kicker">PLAN</span>
        <button type="button" className="chip-btn small plan-edit" onClick={() => { if (editing && name.trim() && (name.trim() !== plan.name || day !== (plan.day ?? ''))) renamePlan(uid, plan.id, name.trim(), day); setEditing(!editing); }}>{editing ? 'Save' : 'Edit'}</button>
      </header>
      {editing ? (
        <div className="plan-form"><label>Name<input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} /></label><label>Main day<input type="date" value={day} onChange={(e) => setDay(e.target.value)} /></label></div>
      ) : <h1 className="thread-title">{plan.name}</h1>}
      <div className="plan-head">
        {n !== null && plan.day ? <p><b>{inDays(n)}</b> {dayText(plan.day)}</p> : null}
        <Bar done={v.done.length} total={v.total} /><small>{progress(v)}</small>
      </div>
      {v.open.length === 0 ? <p className="empty">{v.total ? 'Every step is done.' : 'No cards yet.'}</p> : null}
      <ol className="plan-steps">{before.map(row)}</ol>
      {plan.day && n !== null && n >= 0 ? <p className="plan-day"><span>{dayText(plan.day)}</span></p> : null}
      {after.length ? <ol className="plan-steps">{after.map(row)}</ol> : null}
      <button type="button" className="chip-btn plan-more" onClick={() => setAdding(new Set())}>Add cards</button>
      {offered.length ? (
        <section aria-labelledby="plan-offer"><h2 className="group-title" id="plan-offer">These may belong</h2>
          <ul className="plan-offer">{offered.map((c) => (
            <li key={c.id}><a href={`#/card/${encodeURIComponent(c.id)}`}><b>{c.title}</b><small>{dueText(c, now)}</small></a>
              <button type="button" className="chip-btn small" aria-label={`Add: ${c.title}`} onClick={() => addSteps(uid, plan.id, [stepOf(c)])}>Add</button>
              <button type="button" className="chip-btn small" aria-label={`Does not belong: ${c.title}`} onClick={() => notThis(uid, plan.id, c.id)}>No</button></li>
          ))}</ul>
        </section>
      ) : null}
      {v.done.length ? (
        <details className="shelf-fold"><summary>Done <span className="mut">{v.done.length}</span></summary>
          <ul className="plan-steps gone">{v.done.map((s) => <li key={s.id} className="plan-step"><a href={`#/card/${encodeURIComponent(s.id)}`}><b>{s.title}</b></a></li>)}</ul>
        </details>
      ) : null}
      {editing ? <div className="thread-foot"><ConfirmButton label="Delete plan" armedLabel="Tap again, the cards stay" className="chip-btn small" onConfirm={() => { deletePlan(uid, plan.id); window.location.replace('#/plans'); }} /></div> : null}
    </main>
  );
}

interface PlansProps { uid: string; cards: Card[]; id?: string | undefined; cardId?: string | undefined }
export function Plans(p: PlansProps) { return <PlansView {...p} plans={usePlans(p.uid)} now={new Date()} />; }

export function PlansView({ uid, cards, id, cardId, plans, now }: PlansProps & { plans: PlanDoc[] | undefined; now: Date }) {
  // Without the cards every step would read as finished.
  if (!plans || cards.length === 0) return <main className="screen center" aria-busy="true"><p className="notice">Loading</p></main>;
  if (id === 'new' || id === 'add') return <NewPlan uid={uid} cards={cards} plans={plans} now={now} first={cardId ? cards.find((c) => c.id === cardId) : undefined} />;
  if (id) {
    const plan = plans.find((p) => p.id === id);
    return plan ? <OnePlan key={plan.id} uid={uid} plan={plan} cards={cards} now={now} /> : <main className="screen center"><p className="notice">That plan was deleted.</p><a className="chip-btn link" href="#/plans">All plans</a></main>;
  }
  return (
    <main className="screen plans">
      <header className="top"><div><span className="kicker">STEP BY STEP</span><h1>Plans</h1></div></header>
      {plans.length === 0 ? <p className="empty">A move, a trip, a conference. A plan gathers its cards in order and shows what is next.</p> : null}
      <ul className="plan-list">{plans.map((p) => {
        const v = planView(p, cards);
        return (
          <li key={p.id}><a className="plan-row" href={href(p.id)}>
            <span className="plan-name"><b>{p.name}</b>{p.day ? <em>{inDays(daysTo(p.day, now))}</em> : null}</span>
            <Bar done={v.done.length} total={v.total} />
            <small>{progress(v)}{v.next ? ` · next: ${v.next.title}` : ''}</small>
          </a></li>
        );
      })}</ul>
      <a className="chip-btn link plan-more" href="#/plans/new">New plan</a>
    </main>
  );
}

import { useEffect, useRef, useState } from 'react';
import type { Card, Leg, Plan, PlanSide } from './types';
import { clock, errandFit, errandNote, errandOf, roomFor, type Errand } from './tripErrands';
import { carried } from './trips';
import { WalkMapView } from './WalkMapView';
import { chipLabel, durationMin, durationText, costOf, effective, fareText, firstRide, lineColor, mapHref, legOver, optionId, optionRows, routeColumns, stepLines, transfers, tripCost, type OptionRow } from './tripOptions';

type Side = 'out' | 'back';

function Legs({ side }: { side: PlanSide | null | undefined }) {
  const legs: Leg[] = side?.legs ?? [];
  if (legs.length === 0) return null;
  return (
    <ol className="tkline">
      {legs.map((l, i) => (
        <li key={i}><span className="tkt">{l.t ?? ''}</span><span className="tkdot" aria-hidden="true" /><span>{l.txt}{l.dur ? <i> {l.dur}</i> : null}</span></li>
      ))}
    </ol>
  );
}

function Cell({ label, time, sub }: { label: string; time?: string | undefined; sub?: string | undefined }) {
  return <div className="tkcell"><span className="tklbl">{label}</span><b>{time || '--:--'}</b><span className="tksub">{sub ?? ''}</span></div>;
}

const platformText = (p: string | null | undefined): string => (p ? (/^\d+$/.test(p) ? `platform ${p}` : p) : '');

/** The lines of one itinerary as Google-Maps-style chips: a walk or bike glyph, then each train in its line colour, joined by chevrons. */
export function Chips({ o }: { o: OptionRow }) {
  const steps = (o.steps ?? []).filter((s) => s.kind !== 'change');
  if (steps.length === 0) return <span className="rg-chips"><span className="rg-txt">{o.txt}</span></span>;
  return (
    <span className="rg-chips">
      {steps.map((s, i) => (
        <span key={i} className="rg-chipwrap">
          {i > 0 ? <span className="rg-sep" aria-hidden="true">›</span> : null}
          {s.kind === 'train'
            ? <span className="rg-chip" style={{ background: lineColor(s.line) }} title={s.line}>{chipLabel(s.line)}</span>
            : <span className="rg-walk" title={s.kind === 'bike' ? 'Bike' : 'Walk'}>{s.kind === 'bike' ? <BikeGlyph /> : <WalkGlyph />}{s.min ? <small>{s.min}</small> : null}</span>}
        </span>
      ))}
    </span>
  );
}

function WalkGlyph() {
  return <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="13" cy="4" r="2" /><path d="m9 21 2-6 3 3v3M8 12l3-4 3 2 2 3M11 8l-1 5" /></svg>;
}
function BikeGlyph() {
  return <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="6" cy="17" r="3.5" /><circle cx="18" cy="17" r="3.5" /><path d="M6 17 9.5 9H15l3 8M9.5 9 12 17h-2M14 6h2" /></svg>;
}

/**
 * One direction with whole journeys: a grid of routes, one column per operator family ("Keihan", "JR + Keihan"),
 * each cell a route card the way Google Maps lists them, and under it the chosen one as a step timeline in line
 * colours. Every time on the timeline comes from the chosen journey, so tapping another cell rearranges all of it,
 * and the choice is stored on the card so it holds on every device.
 */
function ErrandLine({ side, errand, sel, onPick }: { side: PlanSide; errand: Errand; sel: OptionRow | undefined; onPick: (id: string) => void }) {
  const note = sel ? errandNote(sel, errand) : '';
  const fit = errandFit(side, errand);
  const leave = !note && sel && roomFor(sel, errand) !== Infinity ? errandFit({ options: [sel] }, errand)?.leave : undefined;
  return (
    <div className={`tkerrand${note ? ' off' : ''}`}>
      <a href={`#/card/${errand.card.id}`}><b>{clock(errand.at)} at {errand.station}</b> {errand.card.title ?? errand.card.id}</a>
      {note
        ? <p>{note.startsWith('Skips') ? 'The journey below does not stop there.' : note.startsWith('Only') ? `The journey below leaves ${note.replace(/^Only (\d+ min).*/, '$1')} for it.` : 'The journey below leaves before then.'}{fit ? '' : ' None of these leaves time for it.'}</p>
        : <p>There is time for it.{leave ? ` Leave at ${leave} to be there at ${clock(errand.at)}.` : ''}</p>}
      {note && fit ? <button type="button" className="chip-btn small" onClick={() => onPick(optionId(fit.option))}>Take the {fit.board} instead</button> : null}
    </div>
  );
}

function Journey({ side, label, selected, errand, onPick }: { errand?: Errand | undefined; side: PlanSide | null | undefined; label: string; selected: string | undefined; onPick: (id: string | null) => void }) {
  const grid = useRef<HTMLDivElement>(null);
  const rows = optionRows(side?.options, selected);
  const h = effective(side, selected);
  if (rows.length === 0 || !h) return null;
  const planned = rows.find((r) => r.kind === 'pick');
  const lines = stepLines(h);
  const changed = planned !== undefined && !planned.selected;
  const cols = routeColumns(rows);
  const sel = rows.find((r) => r.selected);
  const trains = h.steps.filter((s) => s.kind === 'train');
  const show = (key: string) => [...(grid.current?.children ?? [])].find((x) => x.getAttribute('data-route') === key)?.scrollIntoView({ inline: 'start', block: 'nearest', behavior: 'smooth' });
  return (
    <section className="tkjourney" aria-label={label}>
      <div className="tkjh"><p className="tkh">{label}</p>{changed ? <button type="button" className="chip-btn small" onClick={() => onPick(null)}>Back to planned</button> : null}</div>
      {errand && side ? <ErrandLine side={side} errand={errand} sel={sel} onPick={onPick} /> : null}
      {/* Three or more do not fit side by side on a phone, so every way to go is named here first. */}
      {cols.length > 2 ? (
        <div className="rg-ways" role="group" aria-label={`${label}: ways to go`}>
          {cols.map((c) => { const f = costOf(c.rows.find((r) => costOf(r) !== null)); return (
            <button key={c.key} type="button" onClick={() => show(c.key)}><i style={{ background: c.color }} aria-hidden="true" /><b>{c.key}</b><small>{[durationText(c.fastest), f !== null ? `¥${f}` : ''].filter(Boolean).join(', ')}</small></button>
          ); })}
        </div>
      ) : null}
      <div ref={grid} className={`rgrid cols-${Math.min(cols.length, 3)}`} role="radiogroup" aria-label={`${label}: routes`}>
        {cols.map((c) => (
          <div key={c.key} className="rg-col" data-route={c.key}>
            <p className="rg-head"><i style={{ background: c.color }} aria-hidden="true" />{c.key}</p>
            {c.rows.map((r) => {
              const d = durationMin(r);
              const n = transfers(r);
              const miss = errand ? errandNote(r, errand) : '';
              const firstTrain = (r.steps ?? []).find((s) => s.kind === 'train');
              return (
                <button key={r.oid} type="button" role="radio" aria-checked={r.selected} className={`rg-cell${r.selected ? ' sel' : ''}${r.late ? ' late' : ''}`} onClick={() => onPick(r.oid)}>
                  <span className="rg-top"><b>{r.startAt}–{r.arrive}</b><span className={`rg-dur${d !== null && d === c.fastest ? ' fast' : ''}`}>{durationText(d)}</span></span>
                  <Chips o={r} />
                  <span className="rg-sub">
                    {firstTrain?.board ? `${firstTrain.board} from ${firstTrain.from ?? ''}` : ''}
                    {n > 0 ? ` · ${n} change${n > 1 ? 's' : ''}` : (r.steps?.length ? ' · direct' : '')}
                  </span>
                  {fareText(r) ? <span className="rg-sub">{fareText(r)}</span> : null}
                  {miss ? <span className="rg-sub rg-miss">{miss}</span> : null}
                  {r.kind === 'pick' || r.late || r.last ? <span className="rg-tags">{r.kind === 'pick' ? <em className="rg-planned">Planned</em> : null}{r.late ? <em className="rg-late">After the deadline</em> : null}{r.last ? <em className="rg-late">Last train</em> : null}</span> : null}
                </button>
              );
            })}
          </div>
        ))}
      </div>
      {lines.length ? (
        <div className="rg-detail">
          <p className="rg-dh"><b>{sel?.startAt ?? h.start}–{h.arrive}</b> <span>{durationText(sel ? durationMin(sel) : null)}</span></p>
          <ol className="tksteps rg-steps">
            {lines.map((l, i) => {
              const train = l.kind === 'train' ? trains[lines.slice(0, i).filter((x) => x.kind === 'train').length] : undefined;
              return (
                <li key={i} className={`tkstep ${l.kind}`} style={train ? { ['--lc' as string]: lineColor(train.line) } : undefined}>
                  <span className="tkst">{l.time}</span>
                  <span className="tksl">{l.label}</span>
                  <span className="tkstx">{l.text}{l.sub ? <small>{l.sub}</small> : null}{l.map ? <a className="tkgo" href={l.map} target="_blank" rel="noopener noreferrer">Show the way</a> : null}</span>
                </li>
              );
            })}
          </ol>
          {lines.filter((l) => l.path).map((l) => <WalkMapView key={l.path} path={l.path!} href={l.map} />)}
          {mapHref(sel?.map) ? <p className="tkmap"><a href={mapHref(sel?.map)} target="_blank" rel="noopener noreferrer">Live times in Google Maps</a></p> : null}
        </div>
      ) : null}
    </section>
  );
}

/** Three named times for one direction: when to start moving, when to board the first train, when he arrives. */
function Headline({ side, selected, prefix }: { side: PlanSide | null | undefined; selected: string | undefined; prefix: string }) {
  const h = effective(side, selected);
  if (!h || h.steps.length === 0) return null;
  const train = h.steps.find((s) => s.kind === 'train');
  const last = [...h.steps].reverse().find((s) => s.kind !== 'change' && s.to);
  const p = prefix ? `${prefix} ` : '';
  const ride = firstRide(side, selected);
  return (
    <div className="tktimes">
      {ride ? <Cell label={`${p}at stop by`} time={ride.by} sub={h.steps[0]?.from} /> : <Cell label={prefix ? `${p}start` : h.startLabel} time={h.start} sub={h.steps[0]?.from} />}
      <Cell label={`${p}board`} time={h.board} sub={train ? [train.line, platformText(train.platform)].filter(Boolean).join(' · ') : undefined} />
      <Cell label={`${p}arrive`} time={h.arrive} sub={last?.to ?? side?.to} />
    </div>
  );
}

/**
 * The ticket: route, the times, every train of the journey, what to know. `onSelect` stores the chosen journey on the card;
 * without it the choice still works on screen, so a preview behaves the same.
 */
export function TripTicket({ plan, due, id, cards = [], onSelect }: { plan: Plan; /** The trip's own card, and the open ones it may have to make time for. */ id?: string | undefined; cards?: Card[] | undefined; /** The card's day and time. With it, the way there folds away once he has arrived. */ due?: string | null | undefined; onSelect?: (side: Side, id: string | null) => void }) {
  const out = plan.out ?? {};
  const back = plan.back;
  const [local, setLocal] = useState<{ out?: string | null | undefined; back?: string | null | undefined }>({});
  // A change that arrives from the card replaces what was tapped here.
  useEffect(() => { setLocal((l) => ({ ...l, out: undefined })); }, [out.selected]);
  useEffect(() => { setLocal((l) => ({ ...l, back: undefined })); }, [back?.selected]);
  const sel = (side: Side): string | undefined => {
    const l = local[side];
    if (l === null) return '';
    return l ?? (side === 'out' ? out.selected : back?.selected);
  };
  const pick = (side: Side) => (id: string | null) => { setLocal((l) => ({ ...l, [side]: id })); onSelect?.(side, id); };
  const outSteps = effective(out, sel('out'))?.steps.length;
  const backSteps = effective(back, sel('back'))?.steps.length;
  const onWay = errandOf(back, due, id, cards);
  const onOut = onWay ? undefined : errandOf(out, due, id, cards);
  const goes = effective(out, sel('out'));
  const past = !!backSteps && !!goes && legOver(due, goes.start, goes.arrive, Date.now());
  const there = <><Headline side={out} selected={sel('out')} prefix="" /><Journey side={out} label="Way there" selected={sel('out')} errand={onOut} onPick={pick('out')} /></>;
  const cost = tripCost(plan, { out: sel('out'), back: sel('back') });
  return (
    <div className="ticket">
      <div className="tkroute"><span>{plan.from}</span><span aria-hidden="true">→</span><span>{plan.to}</span></div>
      {plan.why ? <p className="tkwhy">{plan.why}</p> : null}
      {past && goes ? <details className="tkpast"><summary>Way there <b>{goes.start}–{goes.arrive}</b></summary>{there}</details> : outSteps ? there : (
        <div className="tktimes">
          <Cell label="Leave" time={out.leave} sub={out.from} />
          <Cell label="Arrive" time={out.arrive} sub={out.to} />
          {back?.leave ? <Cell label="Back" time={back.arrive ?? back.leave} sub={`leave ${back.leave}`} /> : <Cell label="Back" sub={back?.txt ?? 'not planned'} />}
        </div>
      )}
      {backSteps ? <Headline side={back} selected={sel('back')} prefix="Back" /> : null}
      <Journey side={back} label="Way back" selected={sel('back')} errand={onWay} onPick={pick('back')} />
      {!outSteps && out.legs?.length ? <><p className="tkh">Way there</p><Legs side={out} /></> : null}
      {!backSteps && back?.legs?.length ? <><p className="tkh">Way back</p><Legs side={back} /></> : null}
      {cost !== null ? <p className="tkcost"><span>Trains, both ways</span><b>¥{cost.toLocaleString('en')}</b></p> : null}
      {plan.know?.length ? <><p className="tkh">Know</p><ul className="tkknow">{plan.know.map((k) => <li key={k}>{k}</li>)}</ul></> : null}
      {plan.maps && /^https:\/\//.test(plan.maps) ? <p className="tkmap"><a href={plan.maps} target="_blank" rel="noopener noreferrer">Open all stops in Google Maps</a></p> : null}
      {plan.est ? <p className="tkest">Estimate: {plan.est}</p> : null}
    </div>
  );
}

/**
 * What to bring, as a list he can read (and tick, where the screen allows) without opening the card. His words on
 * nmxnv2vs3om8: "no item was visible, also those list and details should be visible without having to open the card".
 */
export function BringList({ items, label = 'Bring', onTick }: { items: { t: string; got?: boolean }[]; label?: string; onTick?: ((index: number, got: boolean) => void) | undefined }) {
  const shown = label === 'Bring' ? carried(items) : items.map((b, at) => ({ ...b, at }));
  if (shown.length === 0) return null;
  const done = shown.filter((b) => b.got).length;
  return (
    <>
      <p className="tkh">{label} <span className="mut">{done} of {shown.length}</span></p>
      <ul className="tkbring">
        {shown.map((b) => (
          <li key={b.at} className={b.got ? 'got' : ''}>
            {onTick
              ? <button type="button" role="checkbox" aria-checked={!!b.got} onClick={() => onTick(b.at, !b.got)}><span className="bx" aria-hidden="true">{b.got ? '✓' : ''}</span><span>{b.t}</span></button>
              : <><span className="bx" aria-hidden="true">{b.got ? '✓' : ''}</span><span>{b.t}</span></>}
          </li>
        ))}
      </ul>
    </>
  );
}

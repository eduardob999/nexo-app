import { dayText } from './agenda';
import type { ReactNode } from 'react';
import { linesOf } from './tripOptions';
import { buildStrip, jstDay, type Free, type TodayInfo } from './strip';
import type { Card } from './types';
import { useFold } from './useFold';

const BIKE = /bike|bicycle|cycle|自転車/i;

function gearLine(items: { item: string; why: string }[]) {
  return items.map((g) => <span key={g.item}><b>{g.item}</b> <span className="mut">{g.why}</span></span>);
}

type WxDay = NonNullable<NonNullable<ReturnType<typeof buildStrip>>['weather']>['days'][number];

/** Today opens on a tap; the later days are flat blocks under the one "Next days" fold (his instruction, 2026-12-23). */
function wxDay(d: WxDay, flat = false) {
  const Box = flat ? 'div' : 'details';
  const Head = flat ? 'div' : 'summary';
  return (
    <Box key={d.date} className={`wx-day ${flat ? 'flat' : ''} ${d.label === 'Today' ? 'today' : ''} ${d.wet ? 'wet' : ''}`}>
      <Head className="wx-line">
        <span className="wx-label">{d.label}</span>
        <span className="wx-feels">{d.feels ? <><small>feels</small> {d.feels}</> : d.air}</span>
        <span className={`wx-rain ${d.wet ? 'wet' : d.chance ? 'maybe' : ''}`}>{d.wet ? `Rain ${d.chance}` : d.chance ? 'Maybe rain' : 'Dry'}</span>
      </Head>
      <div className="wx-more">
        {d.chance ? <p><small>Rain hours</small>{d.rain.replace('maybe ', '').split(', ').map((r) => <b key={r} className="wx-run">{r}</b>)}</p> : null}
        <p><small>Sky</small>{d.text}</p>
        <p><small>Air</small>{d.air}</p>
      </div>
    </Box>
  );
}

function Banner({ x }: { x: Free }) {
  const conf = x.lab === 'confirm';
  return (
    <p className={`holiday ${conf ? 'conf' : ''}`}>
      {conf ? <>University break: <b>{x.name}</b>. No classes. Lab: confirm.</> : <>Holiday today: <b>{x.name}</b>. No lab.</>}
      {x.end && x.end !== x.start ? ` Until ${dayText(x.end, { weekday: 'short', day: 'numeric', month: 'short' }).replace(',', '')}.` : ''}
    </p>
  );
}

/** The closed fold in one line: the weather, how it feels, the hours of rain, and what to take. */
function Glance({ s }: { s: NonNullable<ReturnType<typeof buildStrip>> }) {
  const d = s.weather?.days.find((x) => x.label === 'Today');
  const take = s.gear.today.slice(0, 2).map((g) => g.item).join(', ');
  // The lines above already say what the alerts and disrupted lines are.
  const first = s.weather?.now || s.head.filter((h) => !/alerts?$|disrupted$/.test(h)).join(' · ') || 'Today';
  const more = [d?.feels ? `feels ${d.feels}` : '', d?.chance ? `${d.wet ? 'rain' : 'maybe rain'} ${d.rain.replace('maybe ', '')}` : '', take ? `take ${take.toLowerCase()}` : ''].filter(Boolean);
  return <span className="strip-glance"><span className="strip-head">{first}</span>{more.length ? <span className="mut">{more.join(' · ')}</span> : null}</span>;
}

/**
 * Weather, trains, free days, birthdays and events, in one fold that keeps the state he leaves it in. `part`: a delay or
 * a holiday changes what he does next, so those lines go above his tasks, and the fold below them.
 */
export function TodayStrip({ info, now, cards = [], part, children }: { info: TodayInfo | null | undefined; now: Date; cards?: Card[]; part: 'alerts' | 'fold'; children?: ReactNode }) {
  const td = jstDay(now);
  const bike = cards.some((c) => c.status !== 'done' && !!c.due && c.due.slice(0, 10) === td && BIKE.test(`${c.title ?? ''} ${c.place ?? ''}`));
  const trips = cards.filter((c) => c.status !== 'done' && !!c.due && c.due.slice(0, 10) === td && !!c.plan);
  const lines = trips.flatMap((c) => [...linesOf(c.plan?.out), ...linesOf(c.plan?.back)]);
  const s = buildStrip(info, now, { bike, route: lines.length ? lines : undefined });
  const fold = useFold('strip');
  if (!s) return null;
  const later = s.weather?.days.filter((d) => d.label !== 'Today') ?? [];
  const wetLater = later.filter((d) => d.wet);
  const hasRows = s.weather || s.trains || s.days.length || s.events.length;
  if (part === 'alerts') return (
    <>
      {s.banner ? <Banner x={s.banner} /> : null}
      {s.alerts.length ? (
        <div className="strip-alerts" role="alert">
          {s.alerts.map((a) => <p key={a.text} className={`strip-alert ${a.level}`}>{a.text}</p>)}
        </div>
      ) : null}
    </>
  );
  return hasRows ? (
        <details className="strip-info" {...fold}>
          <summary>
            <span className="strip-glance">
              <Glance s={s} />
              {s.updated?.stale ? <span className="strip-up stale">Not updated since {s.updated.label.replace(',', '')}</span> : null}
            </span>
          </summary>
          {s.updated ? <p className="strip-row mut">{s.updated.stale ? 'Not updated since' : 'Updated'} {s.updated.label.replace(',', '')}</p> : null}
          {s.weather ? (
            <p className="strip-row">
              {s.weather.now ? <span><b>{s.weather.now}</b>{s.weather.place ? <span className="mut"> {s.weather.place}</span> : null}</span> : null}
              {s.weather.sunset ? <span className="mut">sunset {s.weather.sunset}</span> : null}
            </p>
          ) : null}
          {s.weather?.days.length ? (
            <div className="wx">
              {s.weather.days.filter((d) => d.label === 'Today').map((d) => wxDay(d))}
              {later.length ? (
                <details className="wx-rest">
                  <summary>
                    <span className="wx-label">Next {later.length === 1 ? 'day' : `${later.length} days`}</span>
                    {wetLater.length ? <span className="wx-rain wet">Rain {wetLater.map((d) => d.label).join(', ')}</span> : null}
                  </summary>
                  {later.map((d) => wxDay(d, true))}
                </details>
              ) : null}
            </div>
          ) : null}
          {children}
          {s.gear.known ? (
            <>
              <p className="strip-row"><span className="lab">Take today</span>{s.gear.today.length ? gearLine(s.gear.today) : <span className="mut">nothing special</span>}</p>
              {s.gear.tomorrow.length ? <p className="strip-row"><span className="lab">Tomorrow</span>{gearLine(s.gear.tomorrow)}</p> : null}
            </>
          ) : null}
          {s.trains ? (
            s.trains.normal ? <p className="strip-row mut">Trains normal</p> : (
              <p className="strip-row">{s.trains.bad.map((b) => <span key={b.line} className="bad"><b>{b.line}</b> {b.status}</span>)}</p>
            )
          ) : null}
          {s.days.length ? (
            <p className="strip-row">
              {s.days.map((d) => (
                <span key={d.text} className={d.now ? 'now' : ''}>{d.text}{d.when ? <span className="mut"> {d.when}</span> : null}</span>
              ))}
            </p>
          ) : null}
          {s.events.length ? (
            <ul className="strip-events">
              {s.events.map((e) => (
                <li key={e.title + e.when}>
                  {e.when ? <span className="mut">{e.when} </span> : null}
                  {e.url ? <a href={e.url} target="_blank" rel="noopener noreferrer">{e.title}</a> : e.title}
                  {e.place ? <span className="mut"> · {e.place}</span> : null}
                </li>
              ))}
            </ul>
          ) : null}
        </details>
  ) : null;
}

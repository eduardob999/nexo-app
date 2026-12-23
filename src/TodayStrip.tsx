import { buildStrip, jstDay, type Free, type TodayInfo } from './strip';
import type { Card } from './types';
import { StudyBlock } from './eco/Study';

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
      {x.end && x.end !== x.start ? ` Until ${x.end.slice(5)}.` : ''}
    </p>
  );
}

/** Weather, trains, free days, birthdays and events, in one fold that is open by default. */
export function TodayStrip({ info, now, cards = [] }: { info: TodayInfo | null | undefined; now: Date; cards?: Card[] }) {
  const td = jstDay(now);
  const bike = cards.some((c) => c.status !== 'done' && !!c.due && c.due.slice(0, 10) === td && BIKE.test(`${c.title ?? ''} ${c.place ?? ''}`));
  const s = buildStrip(info, now, { bike });
  if (!s) return <StudyBlock cards={cards} />;
  const later = s.weather?.days.filter((d) => d.label !== 'Today') ?? [];
  const wetLater = later.filter((d) => d.wet);
  const hasRows = s.weather || s.trains || s.days.length || s.events.length;
  return (
    <>
      <StudyBlock cards={cards} />
      {s.banner ? <Banner x={s.banner} /> : null}
      {s.alerts.length ? (
        <div className="strip-alerts" role="alert">
          {s.alerts.map((a) => <p key={a.text} className={`strip-alert ${a.level}`}>{a.text}</p>)}
        </div>
      ) : null}
      {hasRows ? (
        <details className="strip-info" open>
          <summary>
            <span className="strip-head">{s.head.length ? s.head.join(' · ') : 'Today'}</span>
            {s.updated ? <span className={`strip-up ${s.updated.stale ? 'stale' : ''}`}>{s.updated.stale ? 'stale, ' : ''}updated {s.updated.label}</span> : null}
          </summary>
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
      ) : null}
    </>
  );
}

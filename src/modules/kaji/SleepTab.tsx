import { useState } from 'react';
import { TimeField } from '../../TimeField';
import { fmtHours } from '../../sleepmodel';
import { rows, trend, type SharedNight } from './sharedsleep';
import type { KajiData } from './ui';
import { memberColor } from './view';

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const label = (night: string) => { const [y, m, d] = night.split('-').map(Number) as [number, number, number]; return `${DAYS[new Date(y, m - 1, d).getDay()]} ${d}/${m}`; };
/** Position on a 20:00 to 12:00 axis, 0 to 1. */
const pos = (hm: string) => { const [h, m] = hm.split(':').map(Number) as [number, number]; return Math.min(1, Math.max(0, (((h * 60 + m) - 20 * 60 + 1440) % 1440) / 960)); };

export interface SleepRecording {
  /** Tonight's or last night's record still waiting for a wake time. */
  open: SharedNight | null;
  onBed: () => void;
  onUp: (night: string) => void;
  onAdd: (night: string, bed: [number, number], wake: [number, number]) => void;
}

function lastNightKey(now: number): string {
  const d = new Date(now);
  if (d.getHours() < 12) d.setDate(d.getDate() - 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function AddNight({ night, onSave, onClose }: { night: string; onSave: (bed: [number, number], wake: [number, number]) => void; onClose: () => void }) {
  const [bed, setBed] = useState('23:30');
  const [up, setUp] = useState('07:30');
  const split = (s: string): [number, number] => [Number(s.slice(0, 2)), Number(s.slice(3, 5))];
  return (
    <form className="sleep-edit" onSubmit={(e) => { e.preventDefault(); onSave(split(bed), split(up)); onClose(); }}>
      <TimeField label={`Bed, ${label(night)}`} value={bed} onChange={setBed} />
      <TimeField label="Up" value={up} onChange={setUp} />
      <button type="submit" className="chip-btn small">Save</button>
      <button type="button" className="chip-btn small" onClick={onClose}>Cancel</button>
    </form>
  );
}

/**
 * Kaji > Sleep (his words, 2026-12-20, nmxvw24rq6di): every recorded night of both of them side by side, and how the last two weeks
 * compare with the two before. Carla records her nights here (`recording`); his come from the sleep card on his Today.
 */
export function SleepTab({ data, shared, recording }: { data: KajiData; shared: SharedNight[]; recording?: SleepRecording | undefined }) {
  const [adding, setAdding] = useState(false);
  const uids = data.members.map((m) => m.uid);
  const last = lastNightKey(data.now);
  const table = rows(shared, uids);
  const me = data.members.find((m) => m.uid === data.me);
  const mineLast = shared.find((s) => s.uid === data.me && s.night === last);
  return (
    <>
      {recording ? (
        <div className="panel kaji-bal">
          {recording.open ? (
            <>
              <p className="kaji-line">Good night, {me?.name}. In bed since {new Date(recording.open.bed).toTimeString().slice(0, 5)}.</p>
              <button type="button" className="copy-main big" onClick={() => recording.onUp(recording.open!.night)}>I'm up</button>
            </>
          ) : (
            <>
              <p className="kaji-line mut">Tap when you go to bed and when you get up. Both of you see the nights here.</p>
              <button type="button" className="copy-main big" onClick={recording.onBed}>Go to bed</button>
              {!mineLast ? (adding ? <AddNight night={last} onSave={(b, w) => recording.onAdd(last, b, w)} onClose={() => setAdding(false)} />
                : <button type="button" className="chip-btn" onClick={() => setAdding(true)}>Add last night</button>) : null}
            </>
          )}
        </div>
      ) : null}

      <h2 className="group-title">Last 14 nights</h2>
      <div className="panel kaji-bal kaji-sleep-cols">
        {data.members.map((m, i) => {
          const tr = trend(shared, m.uid, last);
          const diff = tr.hours !== null && tr.hoursBefore !== null ? tr.hours - tr.hoursBefore : null;
          return (
            <div key={m.uid}>
              <b><i className="kaji-dot" style={{ background: memberColor(i) }} /> {m.name}</b>
              {tr.nights ? (
                <>
                  <span className="kaji-pct">{tr.hours !== null ? fmtHours(tr.hours) : '–'}</span>
                  <small className="mut">{diff !== null && Math.abs(diff) >= 0.1 ? `${diff > 0 ? '+' : '−'}${fmtHours(Math.abs(diff))} on the 14 before` : tr.hoursBefore !== null ? 'same as the 14 before' : 'a night on average'}</small>
                  <small className="mut">Bed {tr.bed ?? '–'}{tr.bedBefore ? ` (was ${tr.bedBefore})` : ''} · up {tr.wake ?? '–'}</small>
                  <small className="mut">{tr.nights} of 14 nights recorded</small>
                </>
              ) : <small className="mut">No nights recorded yet.</small>}
            </div>
          );
        })}
      </div>

      <h2 className="group-title">Every night</h2>
      {table.length === 0 ? <p className="empty">No nights yet.</p> : (
        <div className="panel kaji-sleep-table" role="table" aria-label="Every recorded night, both of you">
          <div className="kaji-sleep-row head" role="row"><span role="columnheader">Night</span>{data.members.map((m, i) => <span role="columnheader" key={m.uid}><i className="kaji-dot" style={{ background: memberColor(i) }} /> {m.name}</span>)}</div>
          {table.map((r) => (
            <div className="kaji-sleep-row" role="row" key={r.night}>
              <span role="cell" className="mut">{label(r.night)}</span>
              {data.members.map((m, i) => {
                const c = r.cells[m.uid];
                return (
                  <span role="cell" key={m.uid} title={c ? `${c.bed} to ${c.wake ?? '?'}` : 'not recorded'}>
                    {c ? (
                      <>
                        <small>{c.bed}–{c.wake ?? '?'}{c.hours !== null ? ` · ${fmtHours(c.hours)}` : ''}</small>
                        <i className="kaji-sleep-track"><i style={{ left: `${pos(c.bed) * 100}%`, width: `${Math.max(2, ((c.wake ? pos(c.wake) : pos(c.bed) + 0.04) - pos(c.bed)) * 100)}%`, background: memberColor(i) }} /></i>
                      </>
                    ) : <small className="mut">–</small>}
                  </span>
                );
              })}
            </div>
          ))}
        </div>
      )}
      <p className="mut kaji-line kaji-stat-about">Bars run from 20:00 to 12:00.</p>
    </>
  );
}

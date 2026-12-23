import { useState } from 'react';
import { atTime, laterChoices, localDue, whenText } from './later';
import type { Card } from './types';
import { dueText } from './urgency';
import { Sheet } from './ui/Sheet';

const ICON = { tonight: 'M20 14.5A8.5 8.5 0 0 1 9.5 4 8.5 8.5 0 1 0 20 14.5z', tomorrow: 'M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10zM12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.4 1.4M17.6 17.6 19 19M5 19l1.4-1.4M17.6 6.4 19 5', dayon: 'M5 12h13M13 7l5 5-5 5', nextweek: 'M4 6h16v14H4zM4 11h16M9 3v5M15 3v5' } as const;

/** Move a card to another day: four likely ones, or any date and time. */
export function LaterSheet({ card, now, onMove, onClose }: { card: Card; now: Date; onMove: (due: string) => void; onClose: () => void }) {
  const due = localDue(card.due);
  const [day, setDay] = useState((due ?? '').slice(0, 10));
  const [time, setTime] = useState(due && due.length > 10 ? due.slice(11, 16) : '');
  const [picking, setPicking] = useState(false);
  const picked = !day ? '' : time ? atTime(new Date(`${day}T12:00:00`), Number(time.slice(0, 2)), Number(time.slice(3, 5))) : day;
  const go = (due: string) => { onMove(due); onClose(); };
  return (
    <Sheet label="Move this card" onClose={onClose}>
      <div className="sheet later-sheet">
        <div className="later-head"><b>{card.title ?? card.id}</b><span>{card.due ? `Now ${dueText(card, now)}` : 'No date yet'}</span></div>
        <div className="later-grid">
          {laterChoices(card.due, now).map((c) => (
            <button key={c.id} type="button" className="later-opt" onClick={() => go(c.due)}>
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={ICON[c.id]} /></svg>
              <span><b>{c.label}</b><small>{c.when}</small></span>
            </button>
          ))}
          {picking ? null : (
            <button type="button" className="later-opt later-more" onClick={() => setPicking(true)}>
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 6h16v14H4zM4 11h16M9 3v5M15 3v5M12 13.5v4M10 15.5h4" /></svg>
              <span><b>Pick</b><small>Any day and time</small></span>
            </button>
          )}
        </div>
        {picking ? (
          <form className="later-pick" onSubmit={(e) => { e.preventDefault(); if (picked && picked !== due) go(picked); }}>
            <label>Day<input type="date" required value={day} onChange={(e) => setDay(e.target.value)} /></label>
            <label>Time<input type="time" value={time} onChange={(e) => setTime(e.target.value)} /></label>
            <button type="submit" className="copy-main" disabled={!picked || picked === due}>{picked && picked !== due ? `Move to ${whenText(picked)}` : 'Move'}</button>
          </form>
        ) : null}
      </div>
    </Sheet>
  );
}

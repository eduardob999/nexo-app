import { dueText } from './urgency';
import { pastTrips, tripGroups } from './trips';
import { BringList, TripTicket } from './TripTicket';
import { TripWalk } from './TripWalk';
import { bringList, carried } from './trips';
import type { Card } from './types';

type OnBring = ((card: Card, index: number, got: boolean) => void) | undefined;

function TripRow({ card, now, cards, onSelect, onBring }: { card: Card; cards?: Card[] | undefined; now: Date; onSelect?: ((card: Card, side: 'out' | 'back', id: string | null) => void) | undefined; onBring?: OnBring }) {
  return (
    <li className="trip">
      <a className="trip-head" href={`#/card/${card.id}`}>
        <span className="row-title">{card.title ?? card.id}</span>
        <span className="row-meta">{dueText(card, now)}{card.place ? ` · ${card.place}` : ''}</span>
      </a>
      {card.plan ? <TripTicket plan={card.plan} due={card.due} id={card.id} cards={cards} {...(onSelect ? { onSelect: (side, id) => onSelect(card, side, id) } : {})} /> : null}
      {carried(bringList(card)).length ? <div className="ticket trip-bring"><BringList items={bringList(card)} label={card.bringAs || 'Bring'} onTick={card.status === 'done' || !onBring ? undefined : (i, g) => onBring(card, i, g)} /></div> : null}
      <TripWalk card={card} now={now} />
    </li>
  );
}

export function Trips({ cards, now, done = [], onSelect, onBring }: { cards: Card[]; now: Date; done?: Card[]; onSelect?: (card: Card, side: 'out' | 'back', id: string | null) => void; onBring?: OnBring }) {
  const g = tripGroups(cards, now);
  const past = pastTrips(done);
  return (
    <main className="screen">
      <header className="top"><div><span className="kicker">{g.soon.length + g.later.length} OPEN</span><h1>Trips</h1></div></header>
      {g.soon.length === 0 ? <p className="empty">{g.later.length ? 'Nothing close. The next trip is under Later.' : 'No trip planned. Tell Nexo about one and it appears here.'}</p> : null}
      <ul className="trips">{g.soon.map((c) => <TripRow key={c.id} card={c} now={now} cards={cards} onSelect={onSelect} onBring={onBring} />)}</ul>
      {g.later.length ? (
        <details className="shelf-fold"><summary>Later <span className="mut">{g.later.length}</span></summary>
          <ul className="trips">{g.later.map((c) => <TripRow key={c.id} card={c} now={now} cards={cards} onSelect={onSelect} onBring={onBring} />)}</ul>
        </details>
      ) : null}
      {past.length ? (
        <details className="shelf-fold"><summary>Past <span className="mut">{past.length}</span></summary>
          <ul className="trips">{past.slice(0, 30).map((c) => <TripRow key={c.id} card={c} now={now} onSelect={onSelect} onBring={onBring} />)}</ul>
        </details>
      ) : null}
    </main>
  );
}

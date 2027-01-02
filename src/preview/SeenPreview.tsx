import { useState } from 'react';
import { isQuiet, seenAction } from '../quiet';
import { Today } from '../Today';
import { Upcoming } from '../Upcoming';
import type { Card } from '../types';

/** The ring on a card, working, with invented cards and nothing written anywhere. */
export function SeenPreview({ cards, now, upcoming }: { cards: Card[]; now: Date; upcoming?: boolean }) {
  const [list, setList] = useState(cards);
  const [said, setSaid] = useState('');
  const put = (id: string, over: Partial<Card>) => setList((l) => l.map((c) => (c.id === id ? { ...c, ...over } : c)));
  const done = (c: Card) => { setSaid(`done ${c.id}`); setList((l) => l.filter((x) => x.id !== c.id)); };
  const seen = (c: Card) => {
    const act = seenAction(c, list, 0, now);
    setSaid(`${act} ${c.id}`);
    if (act === 'close') setList((l) => l.filter((x) => x.id !== c.id));
    else if (act === 'quiet' && !isQuiet(c, now)) put(c.id, { quiet: { at: now.toISOString(), last: c.last?.ts ?? '' } });
  };
  return (
    <>
      <output className="sr" data-said>{said}</output>
      {upcoming ? <Upcoming cards={list} now={now} onDone={done} onSeen={seen} onLater={() => {}} /> : <Today cards={list} now={now} fromCache={false} onDone={done} onSeen={seen} onLater={() => {}} onCallNexo={() => {}} />}
    </>
  );
}

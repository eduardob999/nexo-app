import { useEffect, useState } from 'react';
import { Desk, DeskEmpty } from '../desk/Desk';
import { Today } from '../Today';
import { Thread } from '../Thread';
import { Upcoming } from '../Upcoming';
import type { TodayInfo } from '../strip';
import type { Card, Entry } from '../types';

/** The computer layout over invented cards. Clicks and keys work: the address says which card is open, as in the app. */
export function DeskPreview({ cards: all, entries, now, info, start, upcoming }: { cards: Card[]; entries: Entry[]; now: Date; info: TodayInfo; start: string | null; upcoming: boolean }) {
  const [cards, setCards] = useState(all);
  const [open, setOpen] = useState<string | null>(start);
  useEffect(() => {
    const on = () => setOpen(/^#\/card\/(.+)$/.exec(window.location.hash)?.[1] ?? null);
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  const card = cards.find((c) => c.id === open);
  const done = (id: string) => setCards((l) => l.filter((c) => c.id !== id));
  const list = upcoming ? <Upcoming cards={cards} now={now} onDone={(c) => done(c.id)} onLater={() => {}} onAdd={() => {}} withDraft={new Set()} />
    : <Today cards={cards} now={now} fromCache={false} onDone={(c) => done(c.id)} onLater={() => {}} onReady={() => {}} onDiscard={() => {}} onCallNexo={() => {}} info={info} />;
  return (
    <Desk current={upcoming ? 'upcoming' : 'today'} counts={{ today: 3, drafts: 4 }} cards={cards} memos={4} onNew={() => {}} onDone={done} onLater={() => {}} list={list} listKey="l" open={open}>
      {card ? <Thread key={card.id} card={card} entries={entries} drafts={[]} now={now} onBack={() => { window.location.hash = '#/'; }} onReply={() => {}} onDelete={() => {}} onCallNexo={() => {}} onDone={() => done(card.id)} onMove={() => {}} /> : <DeskEmpty n={cards.length} />}
    </Desk>
  );
}

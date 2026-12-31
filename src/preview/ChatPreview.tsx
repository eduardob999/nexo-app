import { useEffect, useState } from 'react';
import { Chat } from '../Chat';
import type { ChatMsg } from '../chatlogic';
import { Thread } from '../Thread';
import { retagged } from '../cardmeta';
import type { Card, CardCall, Entry } from '../types';

const ago = (s: number) => new Date(Date.now() - s * 1000).toISOString();
const SO_FAR = 'The registration office is open from 09:00 to 16:30 on weekdays, closed 12:00 to 13:00.\n\nFrom the station it is 11 minutes on foot. If you take the 10:12 train you are there at 10:40, which leaves';

function start(which: string): ChatMsg[] {
  const old: ChatMsg[] = Array.from({ length: 12 }, (_, i) => ({ id: String(i), by: i % 2 ? 'nexo' : 'you', ts: ago(9000 - i * 60), status: 'done', text: i % 2 ? 'Noted. The lab seminar is at 15:00 in Building 3, room 204, and the slides go up the evening before.' : `Question number ${i / 2 + 1}` }));
  const q: ChatMsg = { id: 'q', by: 'you', ts: ago(8), status: 'working', note: 'Thinking', text: 'When is the registration office open, and when do I leave?' };
  return [...old, which === 'chat-live-off' ? { ...q, status: 'new', ts: ago(70) }
    : which === 'chat-live-stopped' ? { ...q, ts: ago(900), beatAt: ago(400), partial: SO_FAR }
    : which === 'chat-live' ? { ...q, status: 'done' } : { ...q, partial: SO_FAR }];
}

/** A chat whose messages a script can change: `__chat.set(f)`, and `__chat.sent` holds what was sent. */
export function ChatPreview({ which }: { which: string }) {
  const [msgs, setMsgs] = useState(() => start(which));
  useEffect(() => { (window as unknown as { __chat: unknown }).__chat = { set: setMsgs, sent: [] }; }, []);
  return <Chat msgs={msgs} onBack={() => {}} onSend={(t, f) => { (window as unknown as { __chat: { sent: unknown[] } }).__chat.sent.push([t, f.map((x) => x.name)]); }} />;
}

/** A card whose call is being written (`card-live-writing`), or whose PC stopped halfway (`card-live-stopped`). */
export function CardLivePreview({ which }: { which: string }) {
  useState(() => { if (which === 'card-live-tag') window.localStorage.setItem('nexo-thread-details', '1'); });
  const [calls, setCalls] = useState<CardCall[]>(() => [{ id: 'k', cardId: 'lv', ts: ago(which === 'card-live-stopped' ? 900 : 9), status: 'working', note: 'Searching the web', partial: SO_FAR, ...(which === 'card-live-stopped' ? { beatAt: ago(400) } : {}) }]);
  useEffect(() => { (window as unknown as { __card: unknown }).__card = { set: setCalls }; }, []);
  const [tag, setNewTag] = useState('');
  const plain: Card = { id: 'lv', status: 'open', for: 'nexo', type: 'TASK', title: 'Register at the office, Friday morning', due: '2027-01-08T10:30:00+09:00', ts: ago(90_000), place: 'Building 3', ...(which === 'card-live-tag' ? { for: 'you', type: 'QUESTION', ask: 'Which counter do you want, the first floor or the second?' } : {}) };
  const card = tag ? retagged(plain, tag) : plain;
  const said = ['Bring the form and 300 yen in cash. The counter is on the first floor.', 'Is the counter open at lunch?', 'Closed from 12:00 to 13:00.', 'When is it open, and when do I leave?'];
  const entries: Entry[] = said.map((text, i) => ({ id: `e${i}`, by: i % 2 ? 'eduardo' : 'nexo', ts: ago(90_000 - i * 29_000), text }));
  return <Thread card={card} entries={entries} drafts={[]} now={new Date()} calls={which === 'card-live-tag' ? [] : calls} onTag={setNewTag} onBack={() => {}} onReply={() => {}} onCallNexo={() => {}} onDone={() => {}} onMove={() => {}} />;
}

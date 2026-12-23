import type { Card } from '../types';

/** Invented fortnights for the Upcoming screen, over a month and a year end. No real person, place or number. */
export const AGENDA_NOW = new Date('2026-12-24T09:40:00+09:00');

let n = 0;
const card = (title: string, due: string | undefined, more: Partial<Card> = {}): Card => ({
  id: `ag${n++}`, status: 'open', for: 'you', type: 'TASK', title, ...(due ? { due } : {}), ...more,
});
const at = (day: string, time: string) => `${day}T${time}:00+09:00`;

const NORMAL = (): Card[] => [
  card('Return the library books', '2026-12-22'),
  card('Send the form to the housing office', at('2026-12-23', '17:00')),
  card('Buy bin bags', '2026-12-24'),
  card('Reading group', at('2026-12-24', '09:00'), { type: 'CLASS', dueEnd: '09:30', place: 'Online (Zoom)' }),
  card('Seminar on polymer films', at('2026-12-24', '13:00'), { type: 'MEETING', dueEnd: '14:30', place: 'North campus, Building 3' }),
  card('Collect the parcel', at('2026-12-24', '14:45'), { place: 'Post office, Mill Street' }),
  card('Dinner at the Greens’ house', at('2026-12-24', '16:20'), {
    type: 'TRIP', trip: true, place: 'Hill Town', plan: { from: 'North campus', to: 'Hill Town', out: { leave: '16:20', arrive: '17:10' }, back: { leave: '21:30', arrive: '22:15' } }, bring: [{ t: 'cake' }],
  }),
  card('Exercise sheet 9', at('2026-12-25', '12:00'), { type: 'ASSIGNMENT', workHours: 2 }),
  card('Which room for the January talk?', '2026-12-25', { type: 'QUESTION', ask: 'Room A or room B for the talk?' }),
  card('Winter break', '2026-12-28', { type: 'HOLIDAY', dueEnd: '2027-01-03', lab: 'confirm' }),
  card('Pay the internet bill', '2026-12-31'),
  card('New Year’s Day', at('2027-01-01', '00:00'), { type: 'HOLIDAY' }),
  card('Lab restarts', at('2027-01-04', '10:00'), { type: 'INFO', place: 'North campus, Building 3' }),
  card('Report for the materials course', at('2027-01-07', '23:59'), { type: 'ASSIGNMENT', workHours: 10 }),
  card('Dentist', at('2027-02-02', '15:00'), { place: 'Clinic, Station Road' }),
  card('Frame the poster', undefined),
];

const FULL = (): Card[] => {
  const out = NORMAL();
  const names = ['Reply about the group photo', 'Water the plants', 'Check the sample order', 'Print the handout', 'Call the repair shop', '家賃の支払いを確認する', 'Read the review article on glass transitions and mark the two figures for the talk', 'Order printer paper'];
  for (let d = 0; d < 14; d += 1) {
    const day = new Date(Date.UTC(2026, 11, 24 + d)).toISOString().slice(0, 10);
    out.push(card(names[d % 8] as string, day), card(names[(d + 3) % 8] as string, day, { prio: 'high' }));
    out.push(card('Lecture: statistical methods', at(day, '10:30'), { type: 'CLASS', dueEnd: '12:00', place: 'South campus, room 12' }));
    out.push(card('Group meeting', at(day, '11:30'), { type: 'MEETING', dueEnd: '12:30', place: 'North campus, room 301' }));
    out.push(card(names[(d + 5) % 8] as string, at(day, '15:00')), card(names[(d + 6) % 8] as string, at(day, '20:00')));
    if (d % 3 === 0) out.push(card(`Problem set ${d / 3 + 1}`, at(day, '18:00'), { type: 'ASSIGNMENT' }));
  }
  for (let i = 0; i < 9; i += 1) out.push(card(`Older task ${i + 1}`, `2026-12-${String(10 + i).padStart(2, '0')}`));
  for (let i = 0; i < 80; i += 1) out.push(card(`Far task ${i + 1}`, new Date(Date.UTC(2027, 0, 8 + i)).toISOString().slice(0, 10)));
  return out;
};

export function agendaCards(which: string): Card[] {
  n = 0;
  return which === 'empty' ? [] : which === 'full' ? FULL() : NORMAL();
}

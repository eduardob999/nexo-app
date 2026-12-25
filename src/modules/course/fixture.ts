import { tokyoDay } from '../../eco/contract';
import { diagnose, finish, moveTo, EMPTY, type CourseLesson, type Progress } from './model';

/** An invented course for the preview and the tests. His lessons are private and never written in this repo. */
export const COURSE_FIXTURE: CourseLesson[] = [
  ['The dough', 'What yeast does', 5], ['The dough', 'Water and flour in proportion', 6], ['The dough', 'Why gluten holds gas', 6],
  ['The oven', 'Steam and the crust', 7], ['The oven', 'Reading a crumb', 5],
].map(([unit, title, minutes], i) => ({
  id: `l0${i + 1}`, order: i + 1, unit: unit as string, title: title as string, minutes: minutes as number,
  steps: [
    { kind: 'read', md: 'Yeast eats sugar and gives off **carbon dioxide**. The gas is caught in small bubbles, and the dough rises.\n\nThree things set the pace.\n\n- **Warmth.** Around 26 °C it works about twice as fast as at 18 °C.\n- **Salt.** It slows the yeast and tightens the dough.\n- **Time.** A slow rise tastes of more.\n\nBakers write amounts as a share of the flour, `water = 0.68 × flour`.' },
    { kind: 'ask', q: 'Why does a dough rise faster in a warm kitchen?', a: 'The yeast works faster when it is warm, so it gives off gas sooner.', why: 'Above about 45 °C it dies, so more heat is not always better.' },
    { kind: 'choice', q: 'A dough has 500 g of flour and 340 g of water. What is its hydration?', options: ['34 percent', '68 percent', '147 percent', 'It cannot be known without the salt'], answer: 1, why: 'Hydration is water over flour, and 340 over 500 is 0.68. The flour always counts as 100 percent.' },
  ],
  recall: [
    { id: `l0${i + 1}r1`, q: 'What gas makes a dough rise?', a: 'Carbon dioxide, given off by the yeast.' },
    { id: `l0${i + 1}r2`, q: 'What does salt do to the yeast?', a: 'It slows it down.' },
  ],
  sources: ['An invented bread book, chapter 2', 'General background'],
}));

export function courseProgressFixture(mode: string, now = Date.now()): Progress {
  if (mode === 'new' || mode === 'diag' || mode === 'diag-end' || mode.startsWith('paper')) return EMPTY;
  if (mode === 'diag-part') return diagnose(diagnose(EMPTY, COURSE_FIXTURE[0]!, true, now), COURSE_FIXTURE[1]!, false, now);
  if (mode === 'diag-done') return COURSE_FIXTURE.reduce((q, l, i) => diagnose(q, l, i % 2 === 0, now - 8 * 86_400_000), EMPTY);
  const ago = (d: number) => now - d * 86_400_000;
  let p = finish(finish(EMPTY, COURSE_FIXTURE[0]!, ago(2)), COURSE_FIXTURE[1]!, ago(1));
  if (mode === 'home') p = moveTo(p, 'l03', 1);
  if (mode === 'clear') p = { ...p, recall: Object.fromEntries(Object.entries(p.recall).map(([k, m]) => [k, { ...m, d: tokyoDay(now + 3 * 86_400_000) }])) };
  if (mode === 'all') p = COURSE_FIXTURE.reduce((q, l) => finish(q, l, now), p);
  if (mode === 'ask') p = moveTo(p, 'l03', 1);
  if (mode === 'choice') p = moveTo(p, 'l03', 2);
  return p;
}

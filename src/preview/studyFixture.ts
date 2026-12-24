import type { EcoDocs } from '../eco/useEco';
import { ECO_ORIGIN, tokyoDay, type EcoDay, type EcoSummary, type EcoSummaryExtras, type EcoSummaryInsight } from '../eco/contract';

/**
 * Invented summaries for the Study page. `full`: both apps on v1.2. `one`: only Kanjiba on v1.2. `old`: Kanjiba as
 * released today, no v1.2 fields, and JLPT never synced. `late`: a v1.2 doc written three days ago.
 */
export function studyPageFixture(mode: string): EcoDocs {
  const t = Date.now();
  const at = mode === 'late' ? t - 3 * 86_400_000 : Math.max(t - 25 * 60_000, Date.parse(`${tokyoDay(t)}T00:00:00+09:00`));
  const url = (app: string, hash: string) => `${ECO_ORIGIN}/${app === 'jlpt' ? 'jlpt-app' : 'kanji-app'}/?from=nexo#/${hash}`;
  const base = (app: 'kanjiba' | 'jlpt', over: Partial<EcoSummary & EcoSummaryExtras & EcoSummaryInsight>): EcoSummary => ({
    v: 1, app, updatedAt: at, appVersion: '1.0.0', dueNow: 0, dueSchedule: [], newToday: 0, doneToday: 0, streakDays: 0, lastAnswerAt: at, headline: '', links: [],
    primary: { label: 'Study', href: url(app, '') }, ...over,
  } as EcoSummary);
  const history = (seed: number, from: number, size: number): EcoDay[] => Array.from({ length: from }, (_, i) => {
    const r = Math.abs(Math.sin((i + 1) * seed) * 1000) % 1;
    const n = r < 0.3 ? 0 : Math.round(size * (0.3 + r * (1.4 - i / 130)));
    return { day: tokyoDay(at - i * 86_400_000), n, right: Math.round(n * (0.55 + r * 0.3)) };
  }).filter((d) => d.n > 0).reverse();
  if (mode === 'none') return {};
  const old = { dueNow: 90, buffered: 4212, bufferClearBy: '2027-03-14', todayTarget: 22, todayDone: 0, headline: '90 today · 4,212 in buffer' };
  if (mode === 'old') return { kanjiba: base('kanjiba', { ...old, streakDays: 3, lastAnswerAt: t - 105 * 86_400_000 }) };
  const kanjiba = base('kanjiba', {
    ...old, todayTarget: 90, todayDone: 34, doneToday: 34, streakDays: 3, history: history(12.9, 120, 60), accuracy30: 0.71,
    forecast: [90, 34, 41, 28, 36, 22, 60, 31, 27, 0, 25, 38, 19, 24],
    weak: [['直す', 'missed 7 of 9, vocab reading', '直'], ['骨', 'missed 6 of 9, kanji writing', '骨'], ['承る', 'missed 5 of 8, vocab reading', '承'], ['締め切り', 'missed 5 of 9, vocab writing', '締'], ['誤解', 'missed 4 of 8, vocab reading', '誤']].map(([label, note, h]) => ({ label: label!, note: note!, href: url('kanjiba', `browse?item=${h}`) })),
  });
  if (mode === 'one' || mode === 'late') return { kanjiba };
  return { course: { v: 1, app: 'course', updatedAt: at, appVersion: 'nexo', dueNow: 4, dueSchedule: [], newToday: 1, doneToday: 0, streakDays: 2, lastAnswerAt: at, headline: 'Lesson 3 of 5 · 6 min',
    primary: { label: 'Open', href: `${ECO_ORIGIN}/nexo-app/#/course` }, links: [] }, guitar: { v: 1, app: 'guitar', updatedAt: at, appVersion: '0.1.0', dueNow: 6, dueSchedule: [], newToday: 0, doneToday: 2, streakDays: 4, lastAnswerAt: at, headline: '6 skills due, 2 runs today',
    primary: { label: 'Practise', href: `${ECO_ORIGIN}/GHAPP/#/practise.auto` }, links: [] }, kanjiba, jlpt: base('jlpt', {
    dueNow: 33, todayTarget: 45, todayDone: 12, doneToday: 12, streakDays: 5, headline: 'Dojo 12/45 questions today · 127 this week', history: history(4.7, 40, 45), accuracy30: 0.64,
    weak: [['〜わけにはいかない', 'cannot very well do · missed 5 of 7'], ['〜ものの', 'although · missed 4 of 6'], ['〜にかかわらず', 'regardless of · missed 4 of 7']].map(([label, note], i) => ({ label: label!, note: note!, href: url('jlpt', `d/map/n2-${i}`) })),
  }) };
}

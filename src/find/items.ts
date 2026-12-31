import type { IconName } from './icons';
import { dueText } from '../urgency';
import { cardTags } from '../cardmeta';
import { draftName } from '../draftorder';
import type { Card, Draft } from '../types';
import type { Settings } from '../settings';
import { ECO_APPS } from '../eco/contract';
import { STUDY_START } from '../eco/Study';
import { withFromNexo } from '../eco/useEco';
import { isWebLink } from '../shelf';
import { openInWeb, opensInWeb } from '../openinweb';
import type { Saved } from './saved';
import { MODULES } from '../modules/registry';
import { foldHay, score, tokens, fold, type Folded } from './rank';

export type Group = 'open' | 'done' | 'draft' | 'saved' | 'screen' | 'action';

export interface Item {
  /** Unique across groups: `card:<id>`, `draft:<id>`, `go:<href>`, `do:<name>`. */
  key: string;
  group: Group;
  title: string;
  /** The line under the title. */
  sub: string;
  icon: IconName;
  alias?: string;
  text?: string;
  /** What it was called before; an id or address. See Hay. */
  was?: string;
  code?: string;
  href?: string;
  run?: () => void;
  /** Added to the score: what is open, new or used often is likelier to be the one he wants. */
  boost?: number;
  f?: Folded;
}

export const GROUP_LABEL: Record<Group, string> = { open: 'Open cards', draft: 'Drafts', saved: 'Notes, reports, links, lists and threads', screen: 'Go to', action: 'Do', done: 'Done cards' };
const NOTHING: Saved = { memos: [], resources: [], reports: [], lines: [], threads: [] };
const ORDER: Group[] = ['open', 'draft', 'saved', 'screen', 'action', 'done'];
/** What a group shows before "Show all". */
export const SHOWN: Record<Group, number> = { open: 6, draft: 4, saved: 5, screen: 5, action: 4, done: 6 };

/** What the search can do, given by the app. Every one of these exists as a button somewhere else. */
export interface Doers {
  newCard: (text?: string) => void;
  callNexo: () => void;
  checkMail: () => void;
  wakeNexo?: (() => void) | undefined;
  settings: Settings;
  onSettings: (s: Settings) => void;
}

const go = (href: string, title: string, sub: string, icon: IconName, alias: string): Item => ({ key: `go:${href}`, group: 'screen', title, sub, icon, alias, href });

/** Every screen, with what it is called in Spanish and Japanese and what he would type to reach it. */
export function screenItems(): Item[] {
  const kaji = (tab: string, title: string, alias: string) => go(`#/kaji/${tab}`, title, 'Kaji', 'home', `kaji casa house 家事 ${alias}`);
  const own = new Set(['fude', 'kaji', 'kanjiba', 'jlpt', 'guitar', 'gre', 'portfolio']);
  return [
    go('#/', 'Today', 'What needs you now', 'today', 'hoy queue inicio home 今日'),
    go('#/upcoming', 'Upcoming', 'The week ahead', 'week', 'week calendar trips travel train semana calendario próximos agenda viaje viajes tren 予定 来週 カレンダー 旅行 電車'),
    go('#/drafts', 'Drafts', 'Mail ready to send', 'mail', 'mail email correo borradores 下書き メール'),
    go('#/web', 'Web', 'Ask, browse and chat', 'globe', 'ask browser internet buscar search deep navegador ウェブ 検索'),
    go('#/browse', 'Browse', 'Every screen', 'screen', 'menu más everything メニュー'),
    go('#/nexo', 'Nexo', 'What the assistant is working on', 'nexo', 'lane assistant asistente ネクソ'),
    go('#/chat', 'Live chat', 'Talk to Nexo now', 'chat', 'message mensaje hablar チャット'),
    { ...go('#/notes', 'What Nexo knows about you', 'Your notes', 'note', 'memo notes notas apuntes about me sobre mí メモ ノート'), was: 'Notes' },
    go('#/sleep', 'Sleep', 'Nights and tonight’s plan', 'moon', 'sueño dormir bed rest descanso 睡眠'),
    go('#/study', 'Study', 'Plan, streak, reviews ahead and weak spots', 'chart', 'streak heatmap accuracy forecast progress stats kanjiba jlpt estudio racha progreso estadísticas 勉強 学習 統計'),
    go('#/plans', 'Plans', 'Big things made of many cards', 'steps', 'project move trip steps plan mudanza proyecto 計画'),
    go('#/shelf', 'Shelf', 'Resources and finished cards', 'shelf', 'done archive resources links recursos archivo terminado 棚 資料'),
    go('#/new', 'What’s new', 'Changes to your apps, each one opens', 'bell', 'changes updates release news novedades cambios 新機能 更新'),
    go('#/homework', 'Fude', 'Homework and reports', 'pen', 'fude homework report essay assignment tarea informe 宿題 レポート 筆'),
    go('#/kaji', 'Kaji', 'The house: chores, food, balance', 'home', 'casa house home housework tareas 家事'),
    kaji('food', 'Food', 'comida menu bento cooking portions fridge ごはん 料理'),
    kaji('balance', 'Balance', 'reparto fairness hours バランス'),
    kaji('stats', 'Stats', 'estadísticas numbers 統計'),
    kaji('awards', 'Awards', 'premios medal prize winner 賞'),
    kaji('sleep', 'Sleep of both', 'sueño nights compare 睡眠'),
    kaji('chores', 'Chores', 'tareas quehaceres cleaning limpieza 掃除'),
    kaji('lists', 'Lists', 'shopping groceries compras lista supermercado 買い物 リスト'),
    kaji('money', 'Money', 'dinero gastos expenses receipts recibos budget allocation presupuesto お金 家計 レシート'),
    kaji('history', 'House history', 'historial log 履歴'),
    kaji('more', 'Kaji settings', 'ajustes household invite 設定'),
    go('#/browse/usage', 'Claude usage', 'Browse', 'gear', 'limit tokens session weekly uso 使用量'),
    go('#/settings', 'Settings', 'Display, notifications, secrets', 'gear', 'ajustes configuración preferences options 設定'),
    go('#/settings/display', 'Display settings', 'Settings', 'gear', 'theme dark light compact rows sky background start screen open on cards beside list full page study minutes tema ajustes configuración oscuro 設定 テーマ'),
    go('#/settings/pause', 'Pause Nexo', 'Settings', 'gear', 'sleep stop pausar dormir 休止'),
    go('#/settings/notifications', 'Notifications', 'Settings', 'gear', 'push alerts avisos notificaciones 通知'),
    go('#/settings/secrets', 'Secrets', 'Settings', 'gear', 'passwords contraseñas claves keys calendar パスワード'),
    go('#/settings/install', 'Install Nexo', 'Settings', 'gear', 'app android home screen widgets phone settings instalar インストール'),
    go('#/settings/version', 'Version and account', 'Settings', 'gear', 'about build id versión cuenta バージョン'),
    // A module added to the registry later is found by its name without a change here.
    ...MODULES.filter((m) => !m.external && !own.has(m.id)).map((m) => go(`#/${m.route}`, m.name, m.hint, 'book', m.id)),
  ];
}

export function actionItems(d: Doers): Item[] {
  const act = (name: string, title: string, sub: string, icon: IconName, alias: string, how: { run?: () => void; href?: string }): Item => ({ key: `do:${name}`, group: 'action', title, sub, icon, alias, ...how });
  const dark = d.settings.theme === 'dark';
  return [
    act('new', 'New card', 'Add a task', 'plus', 'add task create nueva tarea crear añadir 追加 新規 カード', { run: () => d.newCard() }),
    act('call', 'Call Nexo', 'Reads what you wrote and answers', 'bell', 'wake llamar tick 呼ぶ', { run: d.callNexo }),
    act('mail', 'Check my mail', 'Calls Nexo with a mail check', 'mail', 'email inbox correo revisar gmail メール 確認', { run: d.checkMail }),
    act('kanjiba', 'Start Kanjiba', 'Kanji session', 'book', 'study kanji estudiar 漢字 勉強', { href: STUDY_START.kanjiba }),
    act('jlpt', 'Start JLPT', 'Workbook session', 'book', 'study dojo japanese japonés estudiar 日本語 勉強 能力試験', { href: STUDY_START.jlpt }),
    act('guitar', 'Start guitar', 'Practice session', 'book', 'practise practice music chords guitarra tocar música acordes ギター 練習', { href: withFromNexo(`${ECO_APPS.guitar.base}#/practise.auto`) }),
    act('chat', 'Live chat', 'Talk to Nexo now', 'chat', 'message mensaje hablar チャット', { href: '#/chat' }),
    ...(d.wakeNexo ? [act('wake', 'Wake Nexo', 'It is asleep now', 'bell', 'despertar 起こす', { run: d.wakeNexo })] : []),
    act('theme', dark ? 'Use the light theme' : 'Use the dark theme', 'Display', 'gear', 'theme mode dark light tema claro oscuro ダーク', { run: () => d.onSettings({ ...d.settings, theme: dark ? 'light' : 'dark' }) }),
  ];
}

function cardItem(c: Card, now: Date): Item {
  const done = c.status === 'done';
  const tags = cardTags(c).filter((t) => t !== 'NEXO');
  const sub = done
    ? ['Done', c.doneAt ? shortDay(c.doneAt) : '', c.type].filter(Boolean).join(' · ')
    : [dueText(c, now), ...tags, c.for === 'nexo' ? 'With Nexo' : ''].filter(Boolean).join(' · ');
  return {
    key: `card:${c.id}`, group: done ? 'done' : 'open', icon: done ? 'done' : 'card', title: c.title ?? c.id, sub,
    alias: [c.type, c.place, c.ask, c.id].filter(Boolean).join(' '), code: c.id, text: [c.ask, c.last?.text].filter(Boolean).join(' / '), href: `#/card/${encodeURIComponent(c.id)}`,
    boost: done ? recency(c.doneAt ?? '', now) : c.for === 'you' ? 26 : 22,
  };
}

function shortDay(iso: string): string {
  const d = new Date(iso.length <= 10 ? `${iso}T12:00:00` : iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', ...(Date.now() - d.getTime() > 300 * 86_400_000 ? { year: 'numeric' } : {}) });
}

/** Up to 8 points for something touched today, fading over about two months. */
function recency(day: string, now: Date): number {
  const t = Date.parse(day.length <= 10 ? `${day}T12:00:00` : day);
  return Number.isNaN(t) ? 0 : 8 * Math.exp(-Math.max(0, now.getTime() - t) / (60 * 86_400_000));
}

function draftItem(d: Draft): Item {
  const to = d.to?.length ? d.to.join(', ') : d.contact ?? '';
  const state = d.status === 'sent' ? 'Sent' : d.status === 'needs-info' ? 'Needs info' : 'Ready to send';
  return {
    key: `draft:${d.id}`, group: 'draft', icon: 'mail', title: draftName(d), sub: [state, to].filter(Boolean).join(' · '),
    alias: [to, d.topic, d.cc?.join(' ')].filter(Boolean).join(' '), text: d.text ?? d.need ?? '', href: `#/drafts/${encodeURIComponent(d.id)}`, boost: d.status === 'sent' ? 4 : 20,
  };
}

/** Everything he keeps outside the cards: notes, reports, the Shelf's links, what is still on a list. */
function savedItems(v: Saved, now: Date): Item[] {
  const one = (key: string, title: string, sub: string, icon: IconName, more: Partial<Item>): Item => ({ key, group: 'saved', title, sub, icon, ...more });
  return [
    ...v.memos.map((m) => {
      const [first = '', ...rest] = m.text.split('\n');
      const long = first.length > 90;
      return one(`note:${m.id}`, long ? `${first.slice(0, 88)}…` : first, ['Note', shortDay(m.ts)].filter(Boolean).join(' · '), 'note',
        { alias: m.tags.join(' '), text: long ? m.text : rest.join(' '), href: `#/notes/${encodeURIComponent(m.id)}`, boost: recency(m.ts, now) });
    }),
    ...v.reports.map((d) => one(`report:${d.id}`, d.title, ['Fude', shortDay(d.at)].filter(Boolean).join(' · '), 'pen', { text: d.text, href: `#/homework/${encodeURIComponent(d.id)}`, boost: 6 + recency(d.at, now) })),
    ...v.resources.map((r) => {
      const url = r.url ?? '';
      return one(`link:${r.id}`, r.title, r.archived ? 'Shelf · archived' : 'Shelf', isWebLink(url) ? 'globe' : 'shelf',
        { alias: `${r.kind} ${url}`, code: url, text: r.note ?? '', boost: r.archived ? 0 : 6, ...(isWebLink(url) ? { run: () => { if (opensInWeb(url)) openInWeb(url); else window.open(url, '_blank', 'noopener'); } } : { href: `#/shelf/${encodeURIComponent(r.id)}` }) });
    }),
    ...v.threads.map((r) => one(`thread:${r.id}`, r.topic, `Closed thread · ${r.id}`, 'shelf', { code: r.id, href: `#/shelf/${encodeURIComponent(r.id)}` })),
    ...v.lines.map((l) => one(`line:${l.id}`, l.text, `On the list ${l.list}`, 'today', { alias: l.list, href: `#/kaji/lists/${encodeURIComponent(l.listId)}`, boost: 6 })),
  ];
}

/** One card from the server's index (CONTRACT 11.2). */
export interface HistoryRow { id: string; title: string; status: string; type: string; due: string; day: string; text: string }

/**
 * Everything the box searches. Open cards and drafts are the live ones in memory. The index adds the rest: a card it still
 * calls open but memory does not hold was closed since the index was written, so it is shown as done.
 */
export function buildItems(cards: Card[], drafts: Draft[], history: readonly HistoryRow[], doers: Doers, now: Date, saved: Saved = NOTHING): Item[] {
  const seen = new Set(cards.map((c) => c.id));
  // Two parts of the index read on either side of a rewrite can both hold the same card.
  const past = history.filter((r) => !seen.has(r.id) && seen.add(r.id)).map((r): Item => ({
    key: `card:${r.id}`, group: 'done', icon: 'done', title: r.title || r.id, sub: ['Done', r.day ? shortDay(r.day) : '', r.type].filter(Boolean).join(' · '),
    alias: `${r.type} ${r.id}`, code: r.id, text: r.text, href: `#/card/${encodeURIComponent(r.id)}`, boost: recency(r.day, now),
  }));
  const all = [...cards.map((c) => cardItem(c, now)), ...drafts.map(draftItem), ...savedItems(saved, now), ...screenItems(), ...actionItems(doers), ...past];
  for (const i of all) i.f = foldHay(i);
  return all;
}

/** What the Shelf shows: finished cards, saved links and files, closed threads. */
export const isShelf = (i: Item): boolean => i.group === 'done' || i.key.startsWith('link:') || i.key.startsWith('thread:');

export interface Section { group: Group; items: Item[]; total: number }

/** The results for a query: groups in the order of their best match, each cut to what fits unless it was opened in full. */
export function search(items: readonly Item[], query: string, full: ReadonlySet<Group> = new Set()): Section[] {
  const ts = tokens(query);
  if (ts.length === 0) return [];
  const whole = fold(query).trim().replace(/\s+/g, ' ');
  const by = new Map<Group, { i: Item; s: number }[]>();
  for (const i of items) {
    const s = score(i.f ?? foldHay(i), ts, whole);
    if (s <= 0) continue;
    const l = by.get(i.group);
    const e = { i, s: s + (i.boost ?? 0) };
    if (l) l.push(e); else by.set(i.group, [e]);
  }
  const secs = [...by.entries()].map(([group, l]) => {
    l.sort((a, b) => b.s - a.s || a.i.title.localeCompare(b.i.title));
    return { group, best: (l[0] as { s: number }).s, total: l.length, items: (full.has(group) ? l : l.slice(0, SHOWN[group])).map((e) => e.i) };
  });
  secs.sort((a, b) => b.best - a.best || ORDER.indexOf(a.group) - ORDER.indexOf(b.group));
  return secs.map(({ group, items: list, total }) => ({ group, items: list, total }));
}

/** What Enter means for a query whose list is not drawn yet. */
export const bestMatch = (items: readonly Item[], query: string): Item | undefined => search(items, query)[0]?.items[0];

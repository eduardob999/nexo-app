import { toSaved, withLive } from './saved';
import { describe, expect, it, vi } from 'vitest';
import type { Card, Draft } from '../types';
import { parseHead, parseRows, stale, FRESH_MS } from './history';
import { bestMatch, buildItems, isShelf, screenItems, search, type Doers, type HistoryRow } from './items';
import { parseHash } from '../useHash';
import { tabInHash } from '../modules/kaji';
import { revealId } from './reveal';
import { pushRecent } from '../recent';

const now = new Date('2026-12-23T12:00:00+09:00');
const doers: Doers = { newCard: vi.fn(), callNexo: vi.fn(), checkMail: vi.fn(), settings: { theme: 'auto', compact: false, start: 'today', sky: 'off', study: 30, desk: 'one' }, onSettings: vi.fn() };
const cards: Card[] = [
  { id: 'a', status: 'open', for: 'you', title: 'Reply to the housing office', last: { by: 'nexo', text: 'Draft ready', ts: '' } },
  { id: 'b', status: 'open', for: 'nexo', title: 'Call the clinic', place: '北駅' },
];
const drafts: Draft[] = [{ id: 'd1', status: 'drafted', to: ['tanaka@example.org'], subject: 'Re: Lease form', text: 'Dear Tanaka-san' }];
const hist: HistoryRow[] = [
  { id: 'a', title: 'Old copy of an open card', status: 'open', type: 'TASK', due: '', day: '2026-12-20', text: '' },
  { id: 'z', title: 'Housing contract signed', status: 'done', type: 'TASK', due: '', day: '2026-12-01', text: 'The key code is on the form' },
  { id: 'y', title: 'Closed after the index', status: 'open', type: '', due: '', day: '2026-12-23', text: '' },
];
const items = buildItems(cards, drafts, hist, doers, now);
const find = (q: string) => search(items, q).flatMap((s) => s.items.map((i) => i.key));

describe('what the search holds', () => {
  it('uses the live card over the index copy, and calls the rest done', () => {
    expect(items.filter((i) => i.key === 'card:a')).toHaveLength(1);
    expect(items.find((i) => i.key === 'card:a')?.group).toBe('open');
    expect(items.find((i) => i.key === 'card:y')?.group).toBe('done');
  });
  it('finds cards open and done, drafts by person, screens in three languages, and actions', () => {
    expect(find('housing').slice(0, 2)).toEqual(['card:a', 'card:z']);
    expect(find('tanaka')[0]).toBe('draft:d1');
    expect(find('北駅')).toContain('card:b');
    for (const q of ['money', 'dinero', '家計']) expect(find(q)[0]).toBe('go:#/kaji/money');
    expect(find('drafts')[0]).toBe('go:#/drafts');
    for (const q of ['notes', 'nota', 'what nexo knows', 'メモ']) expect(find(q)[0], q).toBe('go:#/notes');
    for (const [q, part] of [['theme', 'display'], ['dark', 'display'], ['compact', 'display'], ['sky', 'display'], ['study minutes', 'display'], ['start screen', 'display'], ['beside', 'display'], ['pause', 'pause'], ['notifications', 'notifications'], ['passwords', 'secrets'], ['secrets', 'secrets'], ['install', 'install'], ['version', 'version']]) expect(find(q as string), q).toContain(`go:#/settings/${part}`);
    expect(find('settings')[0]).toBe('go:#/settings');
    expect(find('kaji lists')[0]).toBe('go:#/kaji/lists');
    expect(find('new card')[0]).toBe('do:new');
    expect(find('check mail')[0]).toBe('do:mail');
    expect(find('jlpt')[0]).toBe('do:jlpt');
    expect(find('key code')).toContain('card:z');
  });
  it('lists a card once when two parts of the index both hold it', () => {
    const twice = buildItems([], [], [...hist, ...hist], doers, now);
    expect(twice.filter((i) => i.key === 'card:z')).toHaveLength(1);
  });
  it('opens what the field says, not the list drawn a letter earlier', () => {
    expect(bestMatch(items, 'housing')?.key).toBe('card:a');
    expect(bestMatch(items, 'nothing like this')).toBeUndefined();
  });
  it('cuts long groups and says how many there are', () => {
    const many = buildItems([], [], Array.from({ length: 50 }, (_, i) => ({ id: `q${i}`, title: `Receipt ${i}`, status: 'done', type: '', due: '', day: '', text: '' })), doers, now);
    const s = search(many, 'receipt 1').find((x) => x.group === 'done');
    expect(s?.items.length).toBeLessThan(s?.total as number);
    expect(search(many, 'receipt', new Set(['done']))[0]?.items).toHaveLength(50);
  });
  it('gives every screen an address the router knows', () => {
    for (const i of screenItems()) {
      const r = parseHash(i.href as string);
      if (i.href !== '#/') expect(r.name, i.href).not.toBe('today');
      const tab = /^#\/kaji\/(.+)$/.exec(i.href as string)?.[1];
      if (tab) expect(tabInHash(i.href as string)).toBe(tab);
    }
  });
  it('searches 1,500 rows well inside a frame', () => {
    const big = buildItems([], [], Array.from({ length: 1500 }, (_, i) => ({ id: `r${i}`, title: `家賃の支払い and the housing form ${i}`, status: 'done', type: 'TASK', due: '', day: '2026-12-01', text: 'The office confirmed the date and the room. 受付は2階です。'.repeat(4) })), doers, now);
    search(big, 'warm');
    const t = performance.now();
    for (const q of ['f', 'fo', 'form', 'form room', '支払']) search(big, q);
    expect((performance.now() - t) / 5).toBeLessThan(40);   // about 3 ms on the PC; the margin is for a busy machine
  });
});

describe('the server index', () => {
  it('reads good rows and skips anything malformed', () => {
    expect(parseRows('[["n1","T","done","TASK",null,"2026-12-01","x"],["n2"],[5],"no",null]')).toEqual([
      { id: 'n1', title: 'T', status: 'done', type: 'TASK', due: '', day: '2026-12-01', text: 'x' },
      { id: 'n2', title: '', status: '', type: '', due: '', day: '', text: '' },
    ]);
    expect(parseRows('{broken')).toEqual([]);
    expect(parseRows(undefined)).toEqual([]);
  });
  it('accepts only a head it understands', () => {
    expect(parseHead({ v: 1, updatedAt: 5, parts: 2 })).toEqual({ updatedAt: 5, parts: 2 });
    for (const x of [undefined, {}, { v: 2, parts: 1 }, { v: 1, parts: 0 }, { v: 1, parts: '2' }]) expect(parseHead(x)).toBeNull();
  });
  it('asks again after 30 minutes', () => {
    expect(stale(0, 1000)).toBe(true);
    expect(stale(1000, 1000 + FRESH_MS)).toBe(false);
    expect(stale(1000, 1001 + FRESH_MS)).toBe(true);
  });
});

describe('addresses and recents', () => {
  it('names the part of a screen to scroll to', () => {
    expect(revealId('#/drafts/d1')).toBe('draft-d1');
    expect(revealId('#/browse/usage')).toBe('browse-usage');
    // Links from before Settings had its own screen
    for (const [old, now] of [['settings', 'display'], ['pause', 'pause'], ['notifications', 'notifications'], ['secrets', 'secrets']]) {
      expect(revealId(`#/browse/${old}`)).toBe(`settings-${now}`);
      expect(revealId(`#/settings/${now}`)).toBe(`settings-${now}`);
      expect(parseHash(`#/browse/${old}`).name).toBe('settings');
    }
    expect([parseHash('#/browse').name, parseHash('#/browse/usage').name]).toEqual(['browse', 'browse']);
    expect(revealId('#/shelf/P-1')).toBe('shelf-P-1');
    expect(revealId('#/drafts')).toBeNull();
    expect(revealId('#/drafts/%E0')).toBe('draft-%E0');
  });
  it('keeps the last opened first, once each', () => {
    const r = (k: string) => ({ key: k, title: k, href: k });
    expect(pushRecent([r('a'), r('b')], r('b')).map((x) => x.key)).toEqual(['b', 'a']);
    expect(pushRecent([r('a'), r('b')], r('c'), 2).map((x) => x.key)).toEqual(['c', 'a']);
  });
});

describe('what he keeps outside the cards', () => {
  const saved = toSaved(
    [{ id: 'm1', text: 'Bakery near the station\nopens at seven', ts: '2026-12-01', tags: ['food'] }, { id: 'm2', text: 'Gone bakery', ts: '', tags: [], deleted: true }],
    [{ id: 'r1', title: 'Bakery map', kind: 'link', url: 'https://example.org/map' }, { id: 'r2', title: 'Scan', kind: 'file', url: '/home/me/a.pdf' }],
    [{ id: 'd1', title: 'Lecture report', text: 'Yeast and the bakery', updatedAt: '2026-12-02' }], [{ id: 'h1', title: 'Homework 3', items: { 1: { prompt: 'Describe a bakery' }, 2: null } }],
    [{ id: 'l1', title: 'Groceries' }], [{ id: 'i1', listId: 'l1', text: 'Bakery bread', done: false }, { id: 'i2', listId: 'l1', text: 'Bakery cake', done: true }, { id: 'i3', listId: 'gone', text: 'Bakery', done: false }]);
  const all = buildItems([], [], [], doers, now, saved);
  it('finds each by its words and leaves out what is deleted or bought', () => {
    const got = search(all, 'bakery', new Set(['saved'])).find((x) => x.group === 'saved')!.items;
    expect(got.map((i) => i.key).sort()).toEqual(['line:i1', 'link:r1', 'note:m1', 'report:d1', 'report:h1']);
  });
  it('opens the thing itself', () => {
    const by = (k: string) => all.find((i) => i.key === k)!;
    expect(by('note:m1').href).toBe('#/notes/m1');
    expect(by('report:h1').href).toBe('#/homework/h1');
    expect(by('line:i1').href).toBe('#/kaji/lists/l1');
    expect(by('link:r1').run).toBeTypeOf('function');
    expect(by('link:r2').href).toBe('#/shelf/r2');
  });
});

describe('the Shelf uses this search', () => {
  const done: Card[] = [{ id: 'nq7xk2', status: 'done', for: 'you', title: 'Renew the library card', doneAt: '2026-12-22T10:00:00Z' }];
  const resources = [{ id: 'r1', kind: 'link', title: 'Whiteboard slide', note: 'For the meeting', url: 'https://github.example/teamdocs/w' }, { id: 'r2', kind: 'file', title: 'Residence scan', url: '/home/me/docs/idcard.pdf', archived: true }];
  const relays = [{ id: 'P-011', topic: 'Driving test logistics' }, { id: 'P-012', topic: '' }];
  const saved = toSaved([], resources, [], [], [], [], relays);
  const all = buildItems([...cards, ...done], drafts, hist, doers, now, saved);
  /** What the Shelf's own box did: every word somewhere in these texts, in any order. */
  const fits = (q: string, ...t: string[]) => q.toLowerCase().split(/\s+/).every((w) => t.join(' ').toLowerCase().includes(w));
  it('finds all that the Shelf’s own box found', () => {
    const rows = [...done.map((c) => ({ key: `card:${c.id}`, t: [c.title as string, c.id] })), ...resources.map((r) => ({ key: `link:${r.id}`, t: [r.title, r.note ?? '', r.url] })), ...relays.map((r) => ({ key: `thread:${r.id}`, t: [r.id, r.topic] }))];
    for (const q of ['library', 'brary', 'card renew', 'q7xk', 'whiteboard meeting', 'slide github', 'hub.example', 'teamdocs', 'eamdoc', 'residence', 'idcard.pdf', 'P-011', 'driving', 'test P-011', 'P-012', '012']) {
      const want = rows.filter((r) => fits(q, ...r.t)).map((r) => r.key);
      const got = search(all, q, new Set(['done', 'saved'])).flatMap((x) => x.items.map((i) => i.key));
      expect(want.length, q).toBeGreaterThan(0);
      for (const k of want) expect(got, q).toContain(k);
    }
  });
  it('keeps to what is on the Shelf when asked there', () => {
    expect(all.filter(isShelf).map((i) => i.key).sort()).toEqual(['card:nq7xk2', 'card:y', 'card:z', 'link:r1', 'link:r2', 'thread:P-011', 'thread:P-012']);
  });
  it('takes what a screen already holds over what was read before', () => {
    const v = withLive(saved, { resources: [{ id: 'r9', kind: 'link', title: 'Saved just now' }, { id: 'r1', kind: 'link', title: 'New name' }], threads: [] });
    expect(v.resources.map((r) => r.title)).toEqual(['Saved just now', 'New name', 'Residence scan']);
    expect(v.threads).toHaveLength(2);
  });
});

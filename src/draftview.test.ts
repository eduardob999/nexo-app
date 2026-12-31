import { describe, expect, it } from 'vitest';
import { dropReplaced, keepSaved, refusedEdit, replacedText, foldAt, forget, gist, hasUnsent, openDraft, draftDiff, groupDrafts, lastChange, mergeDrafts, quickAsks, rememberAsk, sendBy, sendKey, USUAL_ASKS } from './draftview';
import { storeDraft } from './persist';
import type { Draft } from './types';

const NOW = Date.parse('2026-12-24T09:00:00Z');
const d = (id: string, extra: Partial<Draft> = {}): Draft => ({ id, status: 'drafted', ts: '2026-12-20T00:00:00Z', ...extra });

describe('mergeDrafts', () => {
  it('names a draft once while it changes lists, and keeps the list when there is nothing to add', () => {
    const waiting = [d('a'), d('b')];
    expect(mergeDrafts(waiting, [d('b', { status: 'sent' }), d('c', { status: 'sent' })]).map((x) => `${x.id} ${x.status}`)).toEqual(['a drafted', 'b drafted', 'c sent']);
    expect(mergeDrafts(waiting, [])).toBe(waiting);
  });
});

describe('groupDrafts', () => {
  it('sorts every draft by whose move it is', () => {
    const g = groupDrafts([d('ready'), d('asked', { sendRequestedAt: '2026-12-24T08:00:00Z' }), d('revise', { revise: { text: 'x', at: '2026-12-24T08:00:00Z' } }),
      d('need', { status: 'needs-info' }), d('answered', { status: 'needs-info', answeredAt: '2026-12-24T08:00:00Z' }), d('sent', { status: 'sent' })], NOW);
    expect(g.ready.map((x) => x.id)).toEqual(['ready']);
    expect(g.needs.map((x) => x.id)).toEqual(['need']);
    expect(g.waiting.map((x) => x.id)).toEqual(['asked', 'revise', 'answered']);
    expect(g.sent.map((x) => x.id)).toEqual(['sent']);
  });
  it('puts a draft back among the ready ones when a Send was never carried out', () => {
    expect(groupDrafts([d('old', { sendRequestedAt: '2026-12-24T01:00:00Z' })], NOW).ready).toHaveLength(1);
  });
  it('lists the last one sent first', () => {
    expect(groupDrafts([d('a', { status: 'sent', sentAt: '2026-12-01' }), d('b', { status: 'sent', sentAt: '2026-12-02' })], NOW).sent.map((x) => x.id)).toEqual(['b', 'a']);
  });
});

describe('order by time', () => {
  it('reads Z and offset stamps as moments, and puts an unreadable one last', () => {
    const s = (id: string, sentAt: string) => d(id, { status: 'sent', sentAt });
    expect(groupDrafts([s('bad', 'soon'), s('five', '2026-12-24T08:00:00Z'), s('half six', '2026-12-24T18:30:00+09:00'), s('noon', '2026-12-24T12:00:00+09:00')], NOW).sent.map((x) => x.id)).toEqual(['half six', 'five', 'noon', 'bad']);
  });
  it('puts the one to send soonest first, then the newest', () => {
    const by: Record<string, number> = { late: 1, soon: 2 };
    expect(groupDrafts([d('old'), d('new', { ts: '2026-12-23T00:00:00Z' }), d('soon'), d('late')], NOW, (x) => by[x.id]).ready.map((x) => x.id)).toEqual(['late', 'soon', 'new', 'old']);
  });
});

describe('send by', () => {
  const now = new Date(2026, 11, 31, 9).getTime();
  const at = (y: number, m: number, day: number, h: number) => new Date(y, m, day, h, 30).toISOString();
  it('names the day and hour of its card', () => {
    expect(sendBy(at(2027, 0, 5, 12), now)).toMatchObject({ text: 'Send by Tue 12:30', late: false });
    expect(sendBy(at(2026, 11, 31, 12), now)?.text).toBe('Send by today 12:30');
    expect(sendBy('2027-01-12', now)?.text).toBe('Send by Tue 12 Jan');
  });
  it('is late once the hour has gone, and a day only when it is over', () => {
    expect(sendBy(at(2026, 11, 31, 8), now)?.late).toBe(true);
    expect(sendBy('2026-12-31', now)?.late).toBe(false);
    expect(sendBy('2026-12-29', now)).toMatchObject({ text: 'Send by Tue 29 Dec', late: true });
  });
  it('is nothing without a date that can be read', () => { for (const x of [null, undefined, '', 'soon']) expect(sendBy(x, now)).toBeNull(); });
});

describe('the text before a revision', () => {
  const r = d('r', { text: 'new', revisedAt: '2026-12-22T10:00:00Z', revisions: [{ previous: 'first', revisedAt: '2026-12-21T10:00:00Z' }, { previous: 'second', revisedAt: '2026-12-22T10:00:00Z', instruction: 'shorter' }] });
  it('is the last one replaced, with what he asked', () => { expect(lastChange(r)).toEqual({ before: 'second', asked: 'shorter', at: '2026-12-22T10:00:00Z' }); });
  it('is not offered after he rewrote the draft, nor when nothing differs or nothing was kept', () => {
    expect(lastChange({ ...r, editedAt: '2026-12-22T11:00:00Z' })).toBeNull();
    expect(lastChange({ ...r, editedAt: '2026-12-22T09:00:00Z' })).not.toBeNull();
    expect(lastChange({ ...r, text: 'second' })).toBeNull();
    expect(lastChange(d('x', { text: 'a' }))).toBeNull();
    expect(lastChange(d('x', { text: 'a', revisions: 'broken' as never }))).toBeNull();
  });
});

describe('draftDiff', () => {
  it('marks the word that changed in a Japanese sentence, not the whole sentence', () => {
    const after = '入居日は2月10日を希望しております。よろしくお願いいたします。';
    const h = draftDiff('入居日は2月12日を希望しております。よろしくお願いいたします。', after);
    expect(h).toHaveLength(1);
    expect(h[0]?.removed.length).toBeLessThan(6);
    expect(after.slice(h[0]?.curStart, h[0]?.curEnd)).toContain('10');
  });
  it('compares by word in English', () => { expect(draftDiff('See you Monday then', 'See you Friday then').map((x) => [x.removed, x.added])).toEqual([['Monday ', 'Friday ']]); });
});

describe('one-tap changes', () => {
  it('offers his recent wordings first and nothing twice', () => {
    expect(quickAsks(['Say thanks first', 'shorter'])).toEqual(['Say thanks first', 'shorter', ...USUAL_ASKS.filter((x) => x !== 'Shorter')]);
  });
  it('keeps short single changes, the newest first', () => {
    expect(rememberAsk(['a', 'b'], '1. B')).toEqual(['B', 'a']);
    expect(rememberAsk(['a'], '1. one\n2. two')).toEqual(['a']);
    expect(rememberAsk(['a'], 'Shorter')).toEqual(['a']);
    expect(rememberAsk(['a'], 'x'.repeat(80))).toEqual(['a']);
  });
});

describe('the second tap on Send', () => {
  const m = d('a', { text: 'Hello', subject: 'S', to: ['a@example.org'] });
  it('counts only for the same text, subject, people and files', () => {
    expect(sendKey({ ...m, copiedAt: 'now', translation: 'x' })).toBe(sendKey(m));
    for (const x of [{ text: 'Hello!' }, { subject: 'T' }, { to: ['b@example.org'] }, { cc: ['b@example.org'] }, { bcc: ['b@example.org'] }, { attachments: [{ id: 'f', name: 'f.pdf' }] }] as Partial<Draft>[]) expect(sendKey({ ...m, ...x })).not.toBe(sendKey(m));
  });
});

describe('a long draft', () => {
  it('is cut only when it runs well past the limit', () => {
    expect(foldAt(10 * 24, 18, 24)).toBeUndefined();
    expect(foldAt(24 * 24, 18, 24)).toBeUndefined();
    expect(foldAt(25 * 24, 18, 24)).toBe(18 * 24);
  });
});

describe('the open draft', () => {
  it('is the only one, or the one he chose while it is there', () => {
    expect(openDraft([d('a')], undefined)).toBe('a');
    expect(openDraft([d('a'), d('b')], undefined)).toBeNull();
    expect(openDraft([d('a'), d('b')], 'b')).toBe('b');
    expect(openDraft([d('a')], 'b')).toBeNull();
    expect(openDraft([d('a')], null)).toBeNull();
  });
  it('keeps his words while the app is open even where storage is blocked', () => {
    storeDraft('edit-z', 'mine');           // no window here: storage throws
    expect(hasUnsent('z')).toBe(true);
    forget('z');
    expect(hasUnsent('z')).toBe(false);
  });
});

describe('gist', () => {
  it('leaves out the greeting and the name above it', () => {
    expect(gist('Dear Ana,\n\nThe room is free.\nSee you.')).toBe('The room is free. See you.');
    expect(gist('みどり不動産\n佐藤様\n\nお世話になっております。')).toBe('お世話になっております。');
    expect(gist('See you at 19:00')).toBe('See you at 19:00');
    expect(gist(undefined)).toBe('');
  });
});

describe('an edit that met a change of Nexo', () => {
  const at = '2026-12-31T10:00:00Z';
  it('shows the text it replaced until he keeps his, takes it, or Nexo writes again', () => {
    const x = d('r', { text: 'mine', replaced: { text: 'newer', at } });
    expect(replacedText(d('r', { text: 'mine' }))).toBeNull();
    expect(replacedText(x)).toBe('newer');
    expect(replacedText({ ...x, text: 'newer' })).toBeNull();
    expect(replacedText({ ...x, revisedAt: '2026-12-31T11:00:00Z' })).toBeNull();
    dropReplaced(x);
    expect(replacedText(x)).toBeNull();
    expect(replacedText({ ...x, replaced: { text: 'newer', at: '2026-12-31T12:00:00Z' } })).toBe('newer');
  });
  it('gives back a refused edit, and only that one', () => {
    const x = d('q', { text: 'true text', linkedNote: 'c1' });
    keepSaved('q', 'my edit', Date.parse(at));
    const fail = (more: object) => [{ kind: 'draft', cardId: 'c1', at: '2026-12-31T10:00:20Z', ...more }];
    expect(refusedEdit(x, undefined)).toBeNull();
    expect(refusedEdit(x, fail({}))).toBe('my edit');
    expect(refusedEdit({ ...x, text: 'my edit' }, fail({}))).toBeNull();
    expect(refusedEdit(x, fail({ kind: 'reply' }))).toBeNull();
    expect(refusedEdit(x, fail({ cardId: 'c2' }))).toBeNull();
    expect(refusedEdit(x, fail({ draftId: 'other' }))).toBeNull();
    expect(refusedEdit(x, fail({ at: '2026-12-31T09:00:00Z' }))).toBeNull();
    forget('q');
    expect(refusedEdit(x, fail({}))).toBeNull();
  });
});

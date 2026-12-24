import { describe, expect, it } from 'vitest';
import { foldAt, draftDiff, groupDrafts, lastChange, quickAsks, rememberAsk, sendKey, USUAL_ASKS } from './draftview';
import type { Draft } from './types';

const NOW = Date.parse('2026-12-24T09:00:00Z');
const d = (id: string, extra: Partial<Draft> = {}): Draft => ({ id, status: 'drafted', ts: '2026-12-20T00:00:00Z', ...extra });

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

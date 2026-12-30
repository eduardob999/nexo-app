import { describe, expect, it } from 'vitest';
import { draftChangedAt, liveDrafts } from './livedraft';
import type { Draft } from './types';

const d = (id: string, extra: Partial<Draft>): Draft => ({ id, linkedNote: 'c', status: 'drafted', ...extra });

describe('liveDrafts', () => {
  it('keeps only open drafts of this card, the latest change first', () => {
    const list = [
      d('old', { ts: '2026-12-21T10:00:00+09:00' }),
      d('revised', { ts: '2026-12-20T10:00:00+09:00', revisedAt: '2026-12-21T12:00:00+09:00' }),
      d('sent', { status: 'sent', ts: '2026-12-21T13:00:00+09:00' }),
      d('other', { linkedNote: 'x' }),
      d('need', { status: 'needs-info', ts: '2026-12-19T10:00:00+09:00' }),
    ];
    expect(liveDrafts(list, 'c').map((x) => x.id)).toEqual(['revised', 'old', 'need']);
  });
  it('compares offset and Z stamps as instants', () => {
    expect(draftChangedAt(d('a', { ts: '2026-12-21T10:00:00+09:00', editedAt: '2026-12-21T02:00:00.000Z' }))).toBe('2026-12-21T02:00:00.000Z');
    expect(draftChangedAt(d('b', {}))).toBe('');
  });  it('skips a date that cannot be read', () => {
    expect(draftChangedAt(d('a', { ts: '2026-12-21T02:00:00.000Z', revisedAt: 'yesterday' }))).toBe('2026-12-21T02:00:00.000Z');
    expect(draftChangedAt(d('b', { ts: 'soon' }))).toBe('');
  });
});

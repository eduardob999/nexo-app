import { describe, expect, it } from 'vitest';
import { clipOf, clipsAt, clipWhen, isShownPicture } from './nowclips';
import type { Card } from './types';

const card = (o: Partial<Card>): Card => ({ id: 'x', status: 'open', for: 'you', type: 'TASK', ...o });
const at = (s: string) => new Date(`${s}+09:00`);
const code = { id: 'f1', name: '7-Eleven barcode', type: 'image/png', where: 'inline' };
const rent = card({ id: 'rent', due: '2026-12-23T09:00:00+09:00', files: [code], keyFacts: [{ label: '7-Eleven number', value: '1111-22222-3333' }] });
const zoom = card({ id: 'zoom', due: '2026-12-23T13:15:00+09:00', dueEnd: '14:45', keyFacts: [{ label: 'Join', value: 'https://example.org/j' }, { label: 'Time', value: '13:15 to 14:45' }] });
const early = card({ id: 'early', due: '2026-12-23T11:00:00+09:00', keyFacts: [{ label: 'Code', value: '9' }] });
const ids = (cs: Card[], t: string) => clipsAt(cs, at(t)).shown.map((c) => c.card.id);

describe('when a card is on the clipboard', () => {
  it('shows tomorrow morning’s first card from 18:00 and keeps it past midnight', () => {
    expect(ids([early, rent, zoom], '2026-12-22T17:59')).toEqual([]);
    expect(ids([early, rent, zoom], '2026-12-22T18:00')).toEqual(['rent']);
    expect(ids([early, rent, zoom], '2026-12-23T01:00')).toEqual(['rent']);
  });
  it('shows a morning barcode the evening before even when another card comes first', () => {
    const first = card({ id: 'first', due: '2026-12-23T08:00:00+09:00', keyFacts: [{ label: 'Address', value: 'A' }] });
    const linkOnly = card({ id: 'link', due: '2026-12-23T07:00:00+09:00', last: { by: 'nexo', text: 'See https://example.org/a', ts: '' } });
    expect(ids([first, rent, linkOnly], '2026-12-22T20:00')).toEqual(['first', 'rent']);
  });
  it('shows a card from three hours before', () => {
    expect(ids([zoom], '2026-12-23T10:14')).toEqual([]);
    expect(ids([zoom], '2026-12-23T10:15')).toEqual(['zoom']);
  });
  it('keeps an unpaid card after its time, and drops one an hour after its stated end', () => {
    expect(ids([rent, zoom], '2026-12-23T15:44')).toEqual(['zoom', 'rent']);
    expect(ids([rent, zoom], '2026-12-23T15:46')).toEqual(['rent']);
    expect(ids([rent], '2026-12-26T09:01')).toEqual([]);
  });
  it('drops a closed card at once', () => { expect(ids([{ ...rent, status: 'done' }], '2026-12-23T09:00')).toEqual([]); });
  it('shows a card with a date and no time that day from 06:00', () => {
    const c = card({ due: '2026-12-23', keyFacts: [{ label: 'Code', value: '9' }] });
    expect(ids([c], '2026-12-22T20:00')).toEqual([]);
    expect(ids([c], '2026-12-23T06:00')).toEqual(['x']);
  });
  it('fetches pictures ahead of the time they are shown', () => {
    const p = clipsAt([rent], at('2026-12-22T09:00'));
    expect(p.shown).toEqual([]);
    expect(p.prefetch).toEqual(['rent']);
  });
});

describe('what a card puts there', () => {
  it('takes codes and tickets, not photos he sent', () => {
    expect(isShownPicture(code)).toBe(true);
    expect(isShownPicture({ id: 'a', name: 'concert ticket.jpg', type: 'image/jpeg' })).toBe(true);
    expect(isShownPicture({ id: 'a', name: '17979432284517730712.jpg', type: 'image/jpeg' })).toBe(false);
    expect(isShownPicture({ id: 'a', name: 'Screenshot_20261222.png', type: 'image/png' })).toBe(false);
  });
  it('leaves out times, repeated links, answer cards and cards with nothing to use', () => {
    const c = clipOf({ ...zoom, last: { by: 'nexo', text: 'Join https://example.org/j or see https://example.org/notes', ts: '' } });
    expect(c?.facts.map((f) => f.label)).toEqual(['Join']);
    expect(c?.links.map((l) => l.href)).toEqual(['https://example.org/notes']);
    expect(clipOf({ ...rent, type: 'ANSWER' })).toBeNull();
    expect(clipOf(card({ due: '2026-12-23T09:00:00+09:00' }))).toBeNull();
  });
  it('takes a card for its unfinished checklist, from three hours before', () => {
    const c = card({ id: 'shop', due: '2026-12-23T15:00:00+09:00', items: [{ id: 'a', text: 'Yeast', done: true }, { id: 'b', text: 'Raisins' }, { id: 'c', text: 'Old', deleted: true }] });
    expect(ids([c], '2026-12-23T11:59')).toEqual([]);
    expect(ids([c], '2026-12-23T12:00')).toEqual(['shop']);
    expect(clipOf(c)?.items).toEqual([{ id: 'a', t: 'Yeast', got: true }, { id: 'b', t: 'Raisins', got: false }]);
    const done = c.items!.map((i) => ({ ...i, done: !i.deleted }));
    expect(clipOf({ ...c, items: done })).toBeNull();
    expect(clipOf({ ...c, items: done, keyFacts: [{ label: 'Code', value: '9' }] })?.items).toHaveLength(2);
    expect(clipOf(card({ due: '2026-12-23T15:00:00+09:00', bring: [{ t: 'Passport' }] }))?.bring).toEqual([{ t: 'Passport', got: false }]);
  });
  it('names the time', () => {
    expect(clipWhen(clipOf(rent)!, at('2026-12-22T20:00'))).toBe('Tomorrow 09:00');
    expect(clipWhen(clipOf(rent)!, at('2026-12-23T08:00'))).toBe('Today 09:00');
  });
});

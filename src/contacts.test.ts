import { describe, expect, it } from 'vitest';
import { cardContacts, contactsIn, telHref } from './contacts';

describe('contacts in a card', () => {
  it('finds links, mail and Japanese phone numbers', () => {
    const c = contactsIn('Call 075-753-2500 or write to kokusai@mail2.adm.kyoto-u.ac.jp, form at https://example.jp/form. Mobile 090-1234-5678.');
    expect(c.map((x) => x.kind)).toEqual(['url', 'mail', 'tel', 'tel']);
    expect(c[0]!.href).toBe('https://example.jp/form');
    expect(c[2]!.href).toBe('tel:0757532500');
  });
  it('does not read dates, postal codes or times as phone numbers', () => {
    expect(contactsIn('Due 2026-12-15 16:12, 〒611-0011, room 123')).toEqual([]);
  });
  it('keeps the label of a markdown link and skips mail inside a link', () => {
    const c = contactsIn('[the form](https://a.jp/x?to=a@b.jp)');
    expect(c).toEqual([{ kind: 'url', text: 'the form', href: 'https://a.jp/x?to=a@b.jp' }]);
  });
  it('accepts +81 numbers', () => { expect(telHref('+81 75-123-4567')).toBe('tel:+81751234567'); expect(contactsIn('+81 75-123-4567')).toHaveLength(1); });
  it('collects across the card and entries once each', () => {
    const card = { id: 'x', title: 'Call 0774-38-3000', last: { by: 'nexo', text: 'Phone 0774-38-3000' } } as never;
    expect(cardContacts(card, [{ id: 'e', by: 'nexo', text: 'mail a@b.jp', ts: '' }]).map((c) => c.text)).toEqual(['0774-38-3000', 'a@b.jp']);
  });
});

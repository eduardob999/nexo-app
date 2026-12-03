import { describe, expect, it } from 'vitest';
import { balances } from './ledger';
import { confirmable, pendingSplits, splitCopy, splitLedgerLine, type SplitRequest } from './splits';

// The document relaunch/guest_actions.py writes for money.split.request, field for field.
const req = (x: Partial<SplitRequest> = {}): SplitRequest => ({
  id: 'ga-abc', kind: 'moneySplit', state: 'pending', amount: 3480, text: 'Dinner', paidBy: 'b', owes: 'a', by: 'b', at: 1_764_800_000_000, guestAction: 'abc', ...x,
});
const members = [{ uid: 'a' }, { uid: 'b' }];

describe('splitLedgerLine', () => {
  it('is an expense paid by the payer, wholly on the one who owes, dated when she asked, written by the confirmer', () => {
    expect(splitLedgerLine(req(), 'a')).toEqual({ at: 1_764_800_000_000, by: 'a', paidBy: 'b', amount: 3480, text: 'Dinner', kind: 'expense', split: { a: 1 } });
  });
  it('moves the balance by the full amount the way the request says', () => {
    const net = balances([{ id: 'x', ...splitLedgerLine(req(), 'a') }], members);
    expect(net).toEqual({ a: -3480, b: 3480 });
  });
  it('an empty text still gives the line a name', () => {
    expect(splitLedgerLine(req({ text: '  ' }), 'a').text).toBe('Split');
  });
});

describe('confirmable', () => {
  it('a well-formed pending request is', () => { expect(confirmable(req(), ['a', 'b'])).toBe(true); });
  it('not when the same person pays and owes, or one is not a member', () => {
    expect(confirmable(req({ owes: 'b' }), ['a', 'b'])).toBe(false);
    expect(confirmable(req({ owes: 'z' }), ['a', 'b'])).toBe(false);
  });
  it('not outside whole yen 1 to 1,000,000', () => {
    expect(confirmable(req({ amount: 0 }), ['a', 'b'])).toBe(false);
    expect(confirmable(req({ amount: 12.5 }), ['a', 'b'])).toBe(false);
    expect(confirmable(req({ amount: 1_000_001 }), ['a', 'b'])).toBe(false);
    expect(confirmable(req({ amount: 1_000_000 }), ['a', 'b'])).toBe(true);
  });
  it('not once decided', () => {
    expect(confirmable(req({ state: 'confirmed' }), ['a', 'b'])).toBe(false);
    expect(confirmable(req({ state: 'declined' }), ['a', 'b'])).toBe(false);
  });
});

describe('pendingSplits', () => {
  it('keeps only pending money splits, oldest first', () => {
    const rs = [req({ id: '2', at: 2 }), req({ id: 'c', state: 'confirmed', at: 0 }), req({ id: '1', at: 1 }), { ...req({ id: 'n' }), kind: 'notToday' } as unknown as SplitRequest];
    expect(pendingSplits(rs).map((r) => r.id)).toEqual(['1', '2']);
  });
});

describe('splitCopy', () => {
  it('has the three languages and falls back to English', () => {
    expect(splitCopy('es').confirm).toBe('Confirmar');
    expect(splitCopy('ja').confirm).toBe('確認');
    expect(splitCopy('fr').line('Eduardo', 'Carla', '¥3,480', 'Dinner')).toBe('Eduardo owes Carla ¥3,480 for Dinner');
  });
});

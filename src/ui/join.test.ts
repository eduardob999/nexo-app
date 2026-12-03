import { describe, expect, it } from 'vitest';
import type { Card, Draft } from '../types';
import { joinBlock } from './Confirm';

const cards: Card[] = [
  { id: 'a', status: 'open', for: 'you', title: 'Reply to the bookshop' },
  { id: 'b', status: 'open', for: 'you', title: 'Bookshop order' },
];
const drafts: Draft[] = [{ id: 'd1', linkedNote: 'b', status: 'drafted', to: ['orders@example.org'], subject: 'Re: order', text: 'Hello' }];
const pendingOf = (ds: Draft[]) => (id: string) => ds.filter((d) => d.linkedNote === id && (d.status === 'drafted' || d.status === 'needs-info')).map((d) => d.id);

describe('joinBlock', () => {
  it('lets a join through when no card has an unsent draft', () => {
    expect(joinBlock(cards, pendingOf([]), [])).toBeNull();
    expect(joinBlock(cards, pendingOf([{ ...drafts[0]!, status: 'sent' }]), drafts)).toBeNull();
  });
  it('refuses, naming the card and the recipient, when one card has an unsent draft', () => {
    expect(joinBlock(cards, pendingOf(drafts), drafts)).toBe('Not joined: Bookshop order has an unsent draft to orders@example.org. Send or discard it first.');
  });
});

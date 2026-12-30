import { describe, expect, it } from 'vitest';
import { foldCount, latestEntry } from './threadview';
import type { Card, Entry } from './types';

const card: Card = { id: 'x', status: 'open', for: 'you', title: 'Book the room' };
/** 'n' is Nexo, 'h' is him. */
const talk = (who: string): Entry[] => [...who].map((w, i) => ({ id: String(i), by: w === 'n' ? 'nexo' : 'eduardo', ts: '2026-11-01T10:00:00+09:00', text: `message ${i}` }));

describe('latestEntry', () => {
  it('is the last message, whoever wrote it', () => {
    expect(latestEntry(card, talk('hnh'))?.id).toBe('2');
    expect(latestEntry(card, [])).toBeNull();
  });
  it('does not repeat the title of a card he typed', () => {
    const own = [{ ...talk('h')[0]!, text: 'Book the room ' }];
    expect(latestEntry(card, own)).toBeNull();
    expect(latestEntry(card, [...own, ...talk('n')])?.by).toBe('nexo');
  });
});

describe('foldCount', () => {
  it('folds nothing up to six messages, then all but the last three', () => {
    expect(foldCount(card, talk('hnhnhn'))).toBe(0);
    expect(foldCount(card, talk('hnhnhnhnhnhnhnn'))).toBe(12);
  });
  it('keeps every message of his that has no answer yet', () => {
    expect(foldCount(card, talk('hnhnhnhhhhh'))).toBe(6);
  });
  it('keeps the message that holds the open question', () => {
    const es = talk('hnhnhnhnhn');
    es[3] = { ...es[3]!, text: 'Two rooms are free.  Which one do you want?' };
    expect(foldCount({ ...card, ask: 'Which one do you want?' }, es)).toBe(3);
    expect(foldCount({ ...card, ask: 'Which one do you want?', status: 'done' }, es)).toBe(7);
  });
  it('takes Nexo\'s last message as the question when the words differ', () => {
    expect(foldCount({ ...card, ask: 'Which?' }, talk('hnhnhhhhhh'))).toBe(3);
  });
  it('does not fold a single message', () => {
    const es = talk('hnhnhnhn');
    es[1] = { ...es[1]!, text: 'Which?' };
    expect(foldCount({ ...card, ask: 'Which?' }, es)).toBe(0);
  });
});

import { describe, expect, it } from 'vitest';
import { parseHash } from './useHash';

describe('parseHash', () => {
  it('survives a cut-off link', () => {
    expect(parseHash('#/card/%E0%A4%A')).toEqual({ name: 'card', id: '%E0%A4%A' });
    expect(parseHash('#/kaji/%')).toEqual({ name: 'kaji', id: '%' });
  });
  it('defaults to today', () => {
    expect(parseHash('')).toEqual({ name: 'today' });
    expect(parseHash('#/')).toEqual({ name: 'today' });
  });
  it('reads tabs and cards', () => {
    expect(parseHash('#/drafts')).toEqual({ name: 'drafts' });
    expect(parseHash('#/nexo')).toEqual({ name: 'nexo' });
    expect(parseHash('#/chat')).toEqual({ name: 'chat' });
    expect(parseHash('#/web')).toEqual({ name: 'web' });
    expect(parseHash('#/upcoming')).toEqual({ name: 'upcoming' });
    expect(parseHash('#/browse')).toEqual({ name: 'browse' });
    expect(parseHash('#/search')).toEqual({ name: 'search' });
    expect(parseHash('#/shelf')).toEqual({ name: 'shelf' });
    expect(parseHash('#/trips')).toEqual({ name: 'upcoming' });
    expect(parseHash('#/notes')).toEqual({ name: 'notes' });
    expect(parseHash('#/money')).toEqual({ name: 'kaji', id: 'money' });
    expect(parseHash('#/card/n-abc')).toEqual({ name: 'card', id: 'n-abc' });
  });
  it('ignores a card route with no id', () => {
    expect(parseHash('#/card')).toEqual({ name: 'today' });
  });
});

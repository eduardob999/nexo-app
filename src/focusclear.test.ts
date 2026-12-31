import { describe, expect, it } from 'vitest';
import { buttonsAway } from './AddButtons';
import { GAP, nudge } from './focusclear';

describe('a field under a bar that stays put', () => {
  it('comes up from under a Save row or a reply area', () => {
    expect(nudge({ top: 373, bottom: 417 }, { top: 340, bottom: 420 }, 210)).toBe(77 + GAP);
  });
  it('comes down from under a header', () => {
    expect(nudge({ top: 40, bottom: 84 }, { top: 0, bottom: 62 }, 210)).toBe(-22 - GAP);
  });
  it('stays when nothing covers it', () => {
    expect(nudge({ top: 100, bottom: 144 }, { top: 340, bottom: 420 }, 210)).toBe(0);
  });
});

describe('the round buttons on Today', () => {
  it('step aside on the way down and come back on the way up', () => {
    expect(buttonsAway(false, 300, 340, 2000)).toBe(true);
    expect(buttonsAway(true, 340, 300, 2000)).toBe(false);
  });
  it('are there at the top and at the end, and a trembling finger changes nothing', () => {
    expect(buttonsAway(true, 60, 20, 2000)).toBe(false);
    expect(buttonsAway(true, 1900, 1995, 2000)).toBe(false);
    expect(buttonsAway(true, 300, 296, 2000)).toBe(true);
  });
});

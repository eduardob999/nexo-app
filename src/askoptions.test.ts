import { describe, expect, it } from 'vitest';
import { askChoices, choiceText, toggleChoice } from './askoptions';
import type { Card } from './types';

const base: Card = { id: 'c', status: 'open', for: 'you', title: 't', ask: 'Which days?' } as Card;

describe('askChoices', () => {
  it('returns the options with their mode', () => {
    expect(askChoices({ ...base, askOptions: { mode: 'multi', options: ['Mon', 'Tue'] } })).toEqual({ mode: 'multi', options: ['Mon', 'Tue'] });
    expect(askChoices({ ...base, askOptions: { mode: 'single', options: ['Yes', 'No'] } })?.mode).toBe('single');
  });
  it('treats an unknown mode as single', () => {
    expect(askChoices({ ...base, askOptions: { mode: 'x' as 'single', options: ['A', 'B'] } })?.mode).toBe('single');
  });
  it('trims, drops blanks and duplicates', () => {
    expect(askChoices({ ...base, askOptions: { mode: 'single', options: [' A ', '', 'A', 'B'] } })?.options).toEqual(['A', 'B']);
  });
  it('shows nothing without an ask, with under two options, or after he replied', () => {
    expect(askChoices({ id: 'c', status: 'open', for: 'you', askOptions: { mode: 'single', options: ['A', 'B'] } } as Card)).toBeNull();
    expect(askChoices({ ...base, askOptions: { mode: 'single', options: ['A'] } })).toBeNull();
    expect(askChoices(base)).toBeNull();
    expect(askChoices({ ...base, askOptions: { mode: 'single', options: ['A', 'B'] }, last: { by: 'eduardo', text: 'A', ts: 'x' } })).toBeNull();
  });
});

describe('multi choice text', () => {
  it('toggles on and off', () => {
    expect(toggleChoice([], 'A')).toEqual(['A']);
    expect(toggleChoice(['A', 'B'], 'A')).toEqual(['B']);
  });
  it('joins in the listed order with ", "', () => {
    expect(choiceText(['Mon', 'Tue', 'Wed'], ['Wed', 'Mon'])).toBe('Mon, Wed');
    expect(choiceText(['Mon'], [])).toBe('');
  });
});

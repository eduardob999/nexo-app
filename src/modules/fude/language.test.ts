import { describe, expect, it } from 'vitest';
import { languageOnCard } from './Flow';

describe('the language an assignment card names', () => {
  it('is a guess when it says so, and nothing while it is to fill', () => {
    expect(languageOnCard('Japanese (assumed)')).toEqual({ name: 'Japanese', sure: false });
    expect(languageOnCard('English')).toEqual({ name: 'English', sure: true });
    expect(languageOnCard('日本語')).toEqual({ name: 'Japanese', sure: true });
    for (const v of ['to fill', '', undefined, 'Japanese or English']) expect(languageOnCard(v)).toBeNull();
  });
});

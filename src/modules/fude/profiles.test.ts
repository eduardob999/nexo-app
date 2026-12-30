import { describe, expect, it } from 'vitest';
import { countChars, countWords, lintText, profileById, withLab } from './profiles';

describe('profiles and lint', () => {
  const report = profileById('report-en');
  it('counts words and characters', () => {
    expect(countWords("It's a 7-day trial, isn't it?")).toBe(6);
    expect(countChars('私は 音楽 が\n好き')).toBe(7);
  });
  it('flags a decimal percentage as an error and an em dash as a warning', () => {
    const l = lintText('The rise was 7.9 percent — small.', report);
    expect(l.hits.map((h) => [h.rule, h.sev, h.match])).toEqual([['r1', 'error', '7.9 percent'], ['em-dash', 'warn', '—']]);
  });
  it('flags claims about what you did', () => {
    expect(lintText('I performed the assay.', report).hits[0]?.rule).toBe('r4');
    expect(lintText('The team performed the assay.', report).hits).toEqual([]);
  });
  it('reports over and under budget but not for empty text', () => {
    const long = Array.from({ length: 300 }, () => 'word').join(' ');
    expect(lintText(long, report, { unit: 'words', min: 240, max: 290 }).over).toBe(true);
    expect(lintText('short text', report, { unit: 'words', min: 240, max: 290 }).under).toBe(true);
    expect(lintText('', report, { unit: 'words', min: 240, max: 290 }).under).toBe(false);
    expect(lintText(long, report, { unit: 'words', max: 400 }).over).toBe(false);
  });
  it('summary profile flags the voice slips and nothing in plain teacher prose', () => {
    const p = profileById('summary-en');
    expect(p.id).toBe('summary-en');
    const bad = lintText('We tested it. However, the model, enabling speed, was crucial — John agreed.', p).hits.map((h) => h.rule).sort();
    expect(bad).toEqual(['conn', 'em-dash', 'filler', 'mood', 'names', 'part', 'we'].sort());
    expect(lintText('The model starts from the cheap energy because the gap is small.', p).hits).toEqual([]);
  });
  it('free writing has no rules and no budget; unknown profile falls back to it', () => {
    expect(lintText('7.9 percent —', profileById('free')).hits).toEqual([]);
    expect(profileById('nope').id).toBe('free');
  });
  it('the professor of ME.md is a name a summary must not hold', () => {
    const p = profileById('summary-en');
    const hits = (me?: string) => lintText('Mori asked for a table.', withLab(p, me)).hits.filter((h) => h.rule === 'names').length;
    expect(hits('ME. Alex Rivera, student, Data Science Center (Mori laboratory), Example University.')).toBe(1);
    expect(hits('')).toBe(0);
    expect(withLab(profileById('email'), '(Mori laboratory)')).toBe(profileById('email'));
  });
});

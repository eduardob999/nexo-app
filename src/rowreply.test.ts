import { describe, expect, it } from 'vitest';
import { cutText, LAST_CUT } from './RowReply';

describe('a last message the list had to cut', () => {
  it('ends on a whole word and never on half a link', () => {
    expect(cutText('short https://example.org/a')).toBe('short https://example.org/a');
    const t = `${'word '.repeat(44)}https://example.org/a/long/path/that/is/cut`.slice(0, LAST_CUT);
    expect(cutText(t)).toBe(`${'word '.repeat(44).trim()} \u2026`);
  });
});

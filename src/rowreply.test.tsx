import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { cutText, LAST_CUT, RowAnswers } from './RowReply';
import type { Card } from './types';

describe('a last message the list had to cut', () => {
  it('ends on a whole word and never on half a link', () => {
    expect(cutText('short https://example.org/a')).toBe('short https://example.org/a');
    const t = `${'word '.repeat(44)}https://example.org/a/long/path/that/is/cut`.slice(0, LAST_CUT);
    expect(cutText(t)).toBe(`${'word '.repeat(44).trim()} \u2026`);
  });
});

describe('the answers on an open row', () => {
  const card: Card = { id: 'q', status: 'open', for: 'you', type: 'QUESTION', title: 'Bill', ask: 'Where will you pay it?', last: { by: 'nexo', text: 'Both take it.', ts: '2026-11-01T10:00:00+09:00' } };
  const draw = (c: Card) => renderToStaticMarkup(<RowAnswers card={c} onSend={() => {}} />);
  it('are the options Nexo attached, before any guessed reply', () => {
    const html = draw({ ...card, askOptions: { mode: 'single', options: ['Post office', 'Convenience store'] } });
    expect(html).toContain('>Post office</button>');
    expect(html).not.toContain('Your call');
  });
  it('can be ticked and sent when several apply', () => {
    const html = draw({ ...card, askOptions: { mode: 'multi', options: ['Mon', 'Tue'] } });
    expect(html).toContain('aria-pressed="false"');
    expect(html).toContain('Send</button>');
  });
  it('are the guessed ones when none is attached', () => {
    expect(draw(card)).toContain('Your call');
  });
});

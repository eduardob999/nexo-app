import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { WakeSuggestion } from './WakeSuggestion';
import type { Card } from './types';

const c = (id: string, extra: Partial<Card>): Card => ({ id, status: 'open', for: 'you', title: id, ...extra });

describe('the sleep card after midnight', () => {
  it('speaks of this morning, not of the next one', () => {
    const cards = [c('call', { due: '2027-01-01T07:00:00', type: 'CALL', place: 'Online' }), c('visit', { due: '2027-01-02T07:00:00', type: 'CALL', place: 'Old Town' })];
    for (const now of [new Date(2026, 11, 31, 23, 55), new Date(2027, 0, 1, 0, 5)]) {
      const html = renderToStaticMarkup(<WakeSuggestion cards={cards} now={now} wake={null} />);
      expect(html, String(now)).toContain('07:00 call');
      expect(html, String(now)).toContain('45 min');
    }
  });
});

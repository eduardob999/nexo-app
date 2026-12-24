import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Today } from './Today';
import type { Card } from './types';

const trip: Card = { id: 't', title: 'Leave 16:30', status: 'open', for: 'you', type: 'TRIP', kind: 'trip', due: '2026-12-24T16:35:00+09:00' } as Card;
const draw = (c: Card) => renderToStaticMarkup(<Today cards={[c]} now={new Date('2026-12-24T16:20:00+09:00')} fromCache={false} onDone={() => {}} onLater={() => {}} onReady={() => {}} onCallNexo={() => {}} />);

describe('a trip and Ready', () => {
  it('has a Ready button on the trip panel', () => {
    const html = draw(trip);
    expect(html).toContain('trip-alarm');
    expect(html).toContain('>Ready</button>');
  });
  it('moves to In progress once Ready', () => {
    const html = draw({ ...trip, ready: { at: '2026-12-24T16:20:00+09:00' } });
    expect(html).not.toContain('trip-alarm');
    expect(html).toContain('In progress');
    expect(html).toContain('Leave 16:30');
  });
});

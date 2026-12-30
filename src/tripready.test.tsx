import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Today } from './Today';
import type { Card } from './types';

const trip: Card = { id: 't', title: 'Leave 16:30', status: 'open', for: 'you', type: 'TRIP', kind: 'trip', due: '2026-12-24T16:35:00+09:00' } as Card;
const draw = (c: Card, at = '2026-12-24T16:20:00+09:00') => renderToStaticMarkup(<Today cards={[c]} now={new Date(at)} fromCache={false} onDone={() => {}} onLater={() => {}} onReady={() => {}} onCallNexo={() => {}} />);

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
  it('is only a name and a Finished button once its day is over', () => {
    const today = draw(trip, '2026-12-24T22:00:00+09:00');
    expect(today).toContain('Trip finished</button>');
    const later = draw(trip, '2026-12-26T09:00:00+09:00');
    expect(later).toContain('ta-over');
    expect(later).toContain('>Finished</button>');
    expect(later).not.toContain('>Ready</button>');
  });
  it('counts only what the bring list shows', () => {
    const packed = { ...trip, bring: [{ t: 'Signed form', got: true }, { t: 'Laptop', got: true }, { t: 'Phone' }, { t: 'Wallet' }] };
    const soon: Card = { id: 'c', title: 'Lecture', status: 'open', for: 'you', type: 'CLASS', due: '2026-12-24T09:05:00+09:00' };
    const html = renderToStaticMarkup(<Today cards={[packed, soon]} now={new Date('2026-12-24T09:00:00+09:00')} fromCache={false} onDone={() => {}} onLater={() => {}} onCallNexo={() => {}} />);
    expect(html).toContain('Bring 2 of 2');
  });
  it('puts one tap to tomorrow on an overdue task and not on a class', () => {
    const old = (id: string, type: string): Card => ({ id, title: id, status: 'open', for: 'you', type, due: '2026-12-22' });
    const html = renderToStaticMarkup(<Today cards={[old('tape', 'TASK'), old('book', 'TASK'), old('seminar', 'CLASS')]} now={new Date('2026-12-24T09:00:00+09:00')} fromCache={false} onDone={() => {}} onLater={() => {}} onTomorrow={() => {}} onCallNexo={() => {}} />);
    expect(html).toContain('Move to tomorrow: tape');
    expect(html).not.toContain('Move to tomorrow: seminar');
  });
});

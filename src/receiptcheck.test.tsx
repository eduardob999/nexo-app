import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Money } from './Money';
import type { Receipt } from './types';

const no = () => {};
const rec = (n: number, x: Partial<Receipt> = {}): Receipt => ({ id: `r${n}`, amount: 100 + n, cat: 'food', vendor: `Shop ${n}`, ts: new Date(Date.now() - n * 1000).toISOString(), ...x });
const draw = (receipts: Receipt[]) => renderToStaticMarkup(<Money embedded ready allocations={[]} onAdd={no} onToggle={no} onEdit={no} onRepeat={no} onSeed={no} receipts={receipts} onAttachReceipt={async () => {}} watchPhotos={() => no} />);

describe('a receipt whose photo could not be read', () => {
  it('says why and asks for a clearer photo, also when it is further down than the first 25', () => {
    const html = draw([...Array.from({ length: 30 }, (_, n) => rec(n)), rec(40, { needsCheck: 'The total is cut off.' })]);
    expect(html).toContain('31, 1 needs a clearer photo');
    expect(html).toContain('Photo not read. The total is cut off.');
    expect(html).toContain('<summary>Add a clearer photo</summary>');
  });
  it('says nothing about the others', () => { expect(draw([rec(1)])).not.toContain('clearer photo'); });
});

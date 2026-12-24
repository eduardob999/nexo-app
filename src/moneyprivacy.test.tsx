import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { Money } from './Money';
import { kajiFixture } from './modules/kaji/fixture';
import type { Receipt } from './types';

const { reads } = vi.hoisted(() => ({ reads: [] as string[] }));
vi.mock('./OwnerMoney', () => ({ OwnerMoney: ({ uid }: { uid: string }) => { reads.push(`owner:${uid}`); return <p>OWNER MONEY</p>; } }));
vi.mock('./GuestMoney', () => ({ GuestMoney: ({ uid }: { uid: string }) => { reads.push(`guest:${uid}`); return <p>GUEST MONEY</p>; } }));
import { MoneyTab } from './modules/kaji/MoneyScreen';

const now = new Date().toISOString();
const rec = (id: string, amount: number, vendor: string): Receipt => ({ id, amount, cat: 'food', vendor, ts: now });
const nothing = () => {};
const draw = (receipts: Receipt[], shared?: { title: string; market: null; receipts: Receipt[] }, ready = true) => renderToStaticMarkup(
  <Money embedded ready={ready} allocations={[]} onAdd={nothing} onToggle={nothing} onEdit={nothing} onRepeat={nothing} onSeed={nothing} receipts={receipts} shared={shared} />);

describe('who sees whose money', () => {
  it('gives each account its own Money and never the other one', () => {
    const { data } = kajiFixture();
    expect(renderToStaticMarkup(<MoneyTab data={{ ...data, me: 'a' }} lang="en" />)).toContain('OWNER MONEY');
    expect(renderToStaticMarkup(<MoneyTab data={{ ...data, me: 'b' }} lang="en" />)).toContain('GUEST MONEY');
    expect(reads).toEqual(['owner:a', 'guest:b']);
  });
  it('builds the overview from her own receipts, with the shared ones only in their read-only fold', () => {
    const html = draw([rec('mine', 111, 'Bakery')], { title: 'Shared to read', market: null, receipts: [rec('his', 77_777, 'HisShop')] });
    const [own, fold] = [html.slice(0, html.indexOf('Shared to read')), html.slice(html.indexOf('Shared to read'))];
    expect(own).toContain('¥111');
    expect(own).not.toContain('HisShop');
    expect(own).not.toContain('77,7');
    expect(fold).toContain('HisShop');
  });
  it('shows no shared fold and no figure from one when nothing is shared', () => {
    expect(draw([rec('mine', 111, 'Bakery')])).not.toContain('read only');
  });
  it('shows no figure before the entries have been read', () => {
    const html = draw([], undefined, false);
    expect(html).toContain('Loading');
    expect(html.slice(0, html.indexOf('Set aside'))).not.toContain('¥');
  });
});

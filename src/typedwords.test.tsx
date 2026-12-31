import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { Checklists } from './Checklists';
import { Money } from './Money';
import { keepOwn } from './persist';
import { kajiFixture } from './modules/kaji/fixture';
import { ListsScreen } from './modules/kaji/ListsScreen';
import type { Card } from './types';

const box = new Map<string, string>();
beforeEach(() => {
  box.clear();
  const localStorage = { getItem: (k: string) => box.get(k) ?? null, setItem: (k: string, v: string) => { box.set(k, v); }, removeItem: (k: string) => { box.delete(k); } };
  vi.stubGlobal('localStorage', localStorage);
  vi.stubGlobal('window', { localStorage, location: { hash: '' }, matchMedia: () => ({ matches: false }) });
});
const kept = (key: string) => { box.set(`nexo-draft-${key}`, 'typed before'); };
const none = () => {};

describe('words typed and not sent are there after a reload', () => {
  it('in the Money boxes', () => {
    for (const key of ['money-line', 'market-item', 'receipt-vendor']) {
      box.clear(); kept(key);
      const html = renderToStaticMarkup(<Money allocations={[]} onAdd={none} onToggle={none} onEdit={none} onRepeat={none} onSeed={none} onAddItem={none} onReceipt={none} market={{ items: [], log: [] }} />);
      expect(html, key).toContain('value="typed before"');
    }
  });
  it('in a card checklist, which opens for them', () => {
    kept('item-c1');
    const html = renderToStaticMarkup(<Checklists card={{ id: 'c1', status: 'open' } as Card} onBring={none} onItem={none} onAdd={none} />);
    expect(html).toContain('value="typed before"');
  });
  it('in a shared list', () => {
    kept('kaji-list-item');
    const { data } = kajiFixture();
    const html = renderToStaticMarkup(<ListsScreen data={data} lang="en" preview={{ lists: [{ id: 'l', title: 'Shopping', at: 1, by: 'a' }], items: [] }} />);
    expect(html).toContain('typed before</textarea>');
  });
});

describe('two tabs of one box', () => {
  const sent = (own: string) => { box.clear(); keepOwn('chat', own, { key: 'nexo-draft-chat', oldValue: 'sent from there', newValue: null }); return box.get('nexo-draft-chat'); };
  it('keeps what this one still shows when the other sends, and does not bring back what was sent', () => {
    expect(sent('still being typed here')).toBe('still being typed here');
    expect(sent('sent from there')).toBeUndefined();
  });
});

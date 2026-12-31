import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Card, Draft } from './types';

const box = new Map<string, string>();
const win = { localStorage: { getItem: (k: string) => box.get(k) ?? null, setItem: (k: string, v: string) => { box.set(k, v); }, removeItem: (k: string) => { box.delete(k); } }, matchMedia: () => ({ matches: false }), location: { hash: '' } };
vi.stubGlobal('window', win);
vi.mock('./firebase', () => ({ db: {}, auth: {}, app: {} }));
vi.mock('./drive', () => ({ driveReady: () => false, connectDrive: async () => {} }));
const { Drafts } = await import('./Drafts');

const no = () => {};
const show = (d: Partial<Draft>, card?: Partial<Card>) => renderToStaticMarkup(<Drafts drafts={[{ id: 'd1', status: 'drafted', linkedNote: 'c1', to: ['a@example.org'], subject: 'Hello', text: 'New text.', ...d }]}
  cards={[{ id: 'c1', status: 'open', for: 'you', title: 'A card', ...card } as Card]} onCopied={no} onSent={no} onDiscard={no} onSend={no} onEdit={no} onRevise={no} onAnswer={no} />);
beforeEach(() => box.clear());

describe('what he typed on a draft', () => {
  it('is still in the answer box when he comes back', () => {
    box.set('nexo-draft-answer-d1', 'It is 1234');
    expect(show({ status: 'needs-info', need: 'the number' })).toMatch(/<textarea[^>]*>It is 1234<\/textarea>/);
  });
  it('is shown when the draft no longer asks for it', () => {
    box.set('nexo-draft-answer-d1', 'It is 1234');
    const h = show({});
    expect(h).toContain('It is 1234');
    expect(h).toContain('Ask for it as a change');
  });
  it('is back in the change box', () => {
    box.set('nexo-draft-revise-d1', 'Shorter');
    expect(show({})).toMatch(/<textarea[^>]*>Shorter<\/textarea>/);
  });
  it('is there again when the draft is opened again, and its row says so while it is closed', () => {
    const two = (id: string | undefined) => renderToStaticMarkup(<Drafts asked={{ ...(id ? { id } : {}) }} drafts={[{ id: 'd1', status: 'drafted', text: 'One.' }, { id: 'd2', status: 'drafted', text: 'Two.' }]} cards={[]}
      onCopied={no} onSent={no} onDiscard={no} onSend={no} onEdit={no} onRevise={no} onAnswer={no} />);
    box.set('nexo-draft-edit-d1', 'My words'); box.set('nexo-draft-editbase-d1', 'One.');
    expect(two('d2')).not.toContain('My words');
    expect(two('d2')).toContain('You started writing here');
    expect(two('d1')).toMatch(/<textarea[^>]*>My words<\/textarea>/);
  });
  it('is not saved over a text that arrived meanwhile until he has chosen', () => {
    box.set('nexo-draft-edit-d1', 'Old text. My line.'); box.set('nexo-draft-editbase-d1', 'Old text.');
    const h = show({ revisedAt: '2026-12-31T00:00:00Z' });
    expect(h).toContain('new text arrived while you were editing');
    expect(h).toMatch(/<button[^>]*disabled=""[^>]*>Save<\/button>/);
    box.set('nexo-draft-editbase-d1', 'New text.');
    expect(show({})).not.toContain('while you were editing');
    expect(show({})).toMatch(/<button class="copy-main">Save<\/button>/);
  });
});

describe('send by', () => {
  it('comes from the linked card, marked when past, and not on a sent one', () => {
    expect(show({}, { due: '2020-01-07' })).toContain('Send by Tue 7 Jan, past');
    expect(show({}, { due: 'soon' })).not.toContain('Send by');
    expect(show({ status: 'sent', sentAt: '2026-12-01T00:00:00Z' }, { due: '2020-01-07' })).not.toContain('Send by');
  });
});

describe('the list', () => {
  const many = (asked?: { id?: string }, n = 3) => renderToStaticMarkup(<Drafts asked={asked} drafts={[1, 2, 3].slice(0, n).map((i): Draft => ({ id: `d${i}`, status: 'drafted', to: [`p${i}@example.org`], subject: `Subject ${i}`, text: `Dear Ana,\n\nBody ${i}.` }))} cards={[]}
    onCopied={no} onSent={no} onDiscard={no} onSend={no} onEdit={no} onRevise={no} onAnswer={no} />);
  const sends = (h: string) => h.split('>Send</button>').length - 1;
  it('shows a row for each and opens none of several', () => {
    const h = many();
    expect(h.split('class="d-row"').length - 1).toBe(3);
    expect(sends(h)).toBe(0);
    expect(h).toContain('>Body 2.<');
  });
  it('opens the one a link asks for, and only that', () => {
    const h = many({ id: 'd2' });
    expect(sends(h)).toBe(1);
    expect(h).toMatch(/data-pick="d2" aria-expanded="true"/);
  });
  it('opens the only one', () => { expect(sends(many(undefined, 1))).toBe(1); });
  it('keeps the rest behind More', () => {
    const h = many({ id: 'd1' });
    expect(h).toContain('>More</button>');
    expect(h).not.toContain('>Discard<');
  });
});

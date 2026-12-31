import { renderToStaticMarkup } from 'react-dom/server';
import { beforeAll, describe, expect, it, vi } from 'vitest';

let hid: string | null | undefined;
vi.mock('./index', () => ({ initialLang: () => 'en', useKaji: () => ({ hid, data: null, actions: null }) }));
vi.mock('./useSharedSleep', () => ({ useSharedSleep: () => [] }));
vi.mock('../../sky/useSky', () => ({ useSky: () => null }));
beforeAll(() => { vi.stubGlobal('window', { location: { hash: '#/', origin: '', pathname: '/' } }); });

describe('her app while the household is on its way', () => {
  it('offers to create one only when there is none', async () => {
    const { GuestApp } = await import('./GuestApp');
    const draw = (h: string | null | undefined) => { hid = h; return renderToStaticMarkup(<GuestApp uid="b" />); };
    expect(draw('h1')).not.toContain('Create our household');
    expect(draw('h1')).toContain('Getting your chores');
    expect(draw(undefined)).not.toContain('Create our household');
    expect(draw(null)).toContain('Create our household');
  });
});

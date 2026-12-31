import { renderToStaticMarkup } from 'react-dom/server';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { GuestApp } from './GuestApp';

const at = vi.hoisted(() => ({ hid: undefined as string | null | undefined }));
vi.mock('./index', () => ({ initialLang: () => 'en', useKaji: () => ({ hid: at.hid, data: null, actions: null }) }));
vi.mock('./useSharedSleep', () => ({ useSharedSleep: () => [] }));
vi.mock('../../sky/useSky', () => ({ useSky: () => null }));
beforeAll(() => { vi.stubGlobal('window', { location: { hash: '#/', origin: '', pathname: '/' } }); });

describe('her app while the household is on its way', () => {
  it('offers to create one only when there is none', () => {
    const draw = (h: string | null | undefined) => { at.hid = h; return renderToStaticMarkup(<GuestApp uid="b" />); };
    expect(draw('h1')).not.toContain('Create our household');
    expect(draw('h1')).toContain('Getting your chores');
    expect(draw(undefined)).not.toContain('Create our household');
    expect(draw(null)).toContain('Create our household');
  });
});

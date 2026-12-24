import { afterEach, describe, expect, it, vi } from 'vitest';
import { matches } from './WebExtras';
import { canKeep, keep, nameFor, pick, readName } from './webkept';
import { ownAt } from './websession';
import { clientText, Joiner } from './webdirect';

const places = [
  { name: 'KULASIS', url: 'https://www.k.kyoto-u.ac.jp/student/la/top' }, { name: 'City of Kyoto', url: 'https://city.kyoto.lg.jp/' },
  { name: 'Shop', url: 'https://shop.example/a' }, { name: 'Again', url: 'http://shop.example/a' },
];

describe('the address bar', () => {
  it('lists each page once, the ones that begin with the words first', () => {
    expect(matches(places, '').map((p) => p.name)).toEqual(['KULASIS', 'City of Kyoto', 'Shop']);
    expect(matches(places, 'kyoto').map((p) => p.name)).toEqual(['KULASIS', 'City of Kyoto']);
    expect(matches(places, 'City').map((p) => p.name)).toEqual(['City of Kyoto']);
    expect(matches(places, 'zzz')).toEqual([]);
  });
});

describe('a part that moves by itself', () => {
  it('is the innermost one under the finger', () => {
    const own: [number, number, number, number, number][] = [[0, 0, 390, 600, 2], [0, 100, 390, 80, 1]];
    expect([ownAt(own, 10, 120), ownAt(own, 10, 300), ownAt(own, 10, 700), ownAt(undefined, 1, 1)]).toEqual([1, 2, 0, 0]);
  });
});

describe('saved passwords', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('names the site, also when the user name has the same mark', () => {
    expect(readName(nameFor('bank.example', 'a · b'))).toEqual({ user: 'a · b', site: 'bank.example' });
    expect(readName('someone')).toBeNull();
  });
  it('is off where the phone has no password manager for it', () => expect(canKeep()).toBe(false));
  it('keeps one, gives it back for its site, and refuses another site', async () => {
    let kept: unknown = null;
    vi.stubGlobal('PasswordCredential', class { constructor(d: object) { Object.assign(this, d); } });
    vi.stubGlobal('navigator', { credentials: { store: async (c: unknown) => { kept = c; }, get: async () => kept } });
    expect(canKeep()).toBe(true);
    expect(await pick('bank.example')).toBe('No saved password was chosen.');
    await keep('bank.example', 'ann', 'pw');
    expect(await pick('bank.example')).toEqual({ user: 'ann', password: 'pw' });
    expect(await pick('evil.example')).toContain('bank.example');
  });
});

describe('the direct line', () => {
  it('joins the pieces of a document, and writes one as text', () => {
    const j = new Joiner();
    const head = new TextEncoder().encode('{"k":"pc","n":3}');
    const raw = new Uint8Array([0, head.length, ...head, 7, 8, 9]);
    expect(j.add(new Uint8Array([0, ...raw.slice(0, 5)]).buffer)).toBeNull();
    const d = j.add(new Uint8Array([1, ...raw.slice(5)]).buffer);
    expect(d).toMatchObject({ k: 'pc', n: 3, d: new Uint8Array([7, 8, 9]) });
    expect(JSON.parse(clientText({ sid: 's', q: [{ n: 1, d: new Uint8Array([1, 2]) }] } as never)).q).toEqual([{ n: 1, d: 'AQI=' }]);
  });
});

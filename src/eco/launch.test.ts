import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseHash } from '../useHash';
import { takeAddFlag } from './launch';

const root = resolve(import.meta.dirname, '../..');

describe('New card shortcut', () => {
  it('opens the Add sheet once and clears the flag', () => {
    expect(takeAddFlag({ pathname: '/nexo-app/', search: '?add=1', hash: '' })).toEqual({ add: true, url: '/nexo-app/' });
    expect(takeAddFlag({ pathname: '/nexo-app/', search: '?add=1&x=2', hash: '#/' })).toEqual({ add: true, url: '/nexo-app/?x=2#/' });
    expect(takeAddFlag({ pathname: '/nexo-app/', search: '', hash: '#/drafts' }).add).toBe(false);
    expect(takeAddFlag({ pathname: '/nexo-app/', search: '?add=voice', hash: '' })).toEqual({ add: false, voice: true, url: '/nexo-app/' });
  });
});

describe('manifests', () => {
  const nexo = JSON.parse(readFileSync(resolve(root, 'public/manifest.webmanifest'), 'utf8'));
  const fude = JSON.parse(readFileSync(resolve(root, 'public/fude.webmanifest'), 'utf8'));
  it('use the page ground colour (--bg) for the status bar and splash', () => {
    expect(nexo.theme_color).toBe('#f3f4f1');
    expect(nexo.background_color).toBe('#f3f4f1');
    const html = readFileSync(resolve(root, 'index.html'), 'utf8');
    expect(html).toContain('content="#f3f4f1" media="(prefers-color-scheme: light)"');
    expect(html).toContain('content="#0f1114" media="(prefers-color-scheme: dark)"');
    expect(fude.theme_color).toBe('#0f1114');
  });
  it('carry the required install fields', () => {
    for (const m of [nexo, fude]) {
      for (const k of ['name', 'short_name', 'start_url', 'scope', 'display', 'icons']) expect(m[k], k).toBeTruthy();
      expect(m.icons.some((i: { sizes: string }) => i.sizes === '512x512')).toBe(true);
    }
  });
  it('has shortcuts for Voice note, New card, Drafts and Fude that route to the right screen', () => {
    const by = Object.fromEntries(nexo.shortcuts.map((s: { name: string; url: string }) => [s.name, s.url]));
    expect(Object.keys(by)).toEqual(['Voice note', 'New card', 'Drafts', 'Fude']);
    const u = (x: string) => new URL(x, 'https://eduardob999.github.io/nexo-app/');
    expect(takeAddFlag(u(by['New card'])).add).toBe(true);
    expect(parseHash(u(by.Drafts).hash)).toEqual({ name: 'drafts' });
    expect(parseHash(u(by.Fude).hash)).toEqual({ name: 'homework' });
    for (const s of nexo.shortcuts) for (const i of s.icons) expect(readFileSync(resolve(root, 'public', i.src)).length).toBeGreaterThan(0);
  });
});

describe('what the side button heard', () => {
  const at = (hash: string, search = '?add=1') => takeAddFlag({ pathname: '/nexo-app/', search, hash });
  it('is put in the sheet, and leaves the address', () => {
    expect(at('#say=buy%20milk%20%E7%89%9B%E4%B9%B3')).toEqual({ add: true, say: 'buy milk 牛乳', url: '/nexo-app/' });
  });
  it('is nothing when broken or empty, and any other fragment stays', () => {
    expect(at('#say=%E7')).toEqual({ add: true, url: '/nexo-app/' });
    expect(at('#say=')).toEqual({ add: true, url: '/nexo-app/' });
    expect(at('#/chat')).toEqual({ add: true, url: '/nexo-app/#/chat' });
  });
});

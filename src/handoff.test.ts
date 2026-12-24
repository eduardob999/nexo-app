import { describe, expect, it } from 'vitest';
import { mailLink } from './handoff';
import type { Draft } from './types';

const d = (x: Partial<Draft>) => ({ id: 'd', status: 'drafted', text: 'Hello\nthere & all', ...x }) as Draft;

describe('a draft opened in his mail app', () => {
  it('carries address, copies, subject and text', () => {
    const l = mailLink(d({ to: ['Ann Lee <ann@example.org>', 'b+c@example.org'], cc: ['x@example.org'], subject: 'Re: 鍵 & key' }))!;
    expect(l.paste).toBe(false);
    expect(l.href.startsWith('mailto:ann@example.org,b%2Bc@example.org?cc=x@example.org&subject=')).toBe(true);
    const q = new URLSearchParams(l.href.split('?')[1]!.replace(/\+/g, '%2B'));
    expect([q.get('subject'), q.get('body')]).toEqual(['Re: 鍵 & key', 'Hello\r\nthere & all']);
  });
  it('leaves the text to be pasted when it is too long for the computer, not on a phone', () => {
    const long = d({ to: ['a@example.org'], subject: 'S', text: '長い'.repeat(400) });
    expect(mailLink(long)).toEqual({ href: 'mailto:a@example.org?subject=S', paste: true });
    expect(mailLink(long, Infinity)!.paste).toBe(false);
  });
  it('is nothing without a mail address', () => {
    expect(mailLink(d({ to: ['LINE'] }))).toBeNull();
    expect(mailLink(d({}))).toBeNull();
  });
});

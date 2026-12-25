import { describe, expect, it } from 'vitest';
import { linkify, oneLine } from './linkify';

describe('linkify', () => {
  it('leaves plain text alone', () => {
    expect(linkify('no links here')).toEqual([{ kind: 'text', text: 'no links here' }]);
  });
  it('links a bare https address and keeps the full stop out of it', () => {
    expect(linkify('See https://example.org/a.')).toEqual([
      { kind: 'text', text: 'See ' }, { kind: 'link', text: 'https://example.org/a', href: 'https://example.org/a' }, { kind: 'text', text: '.' }]);
  });
  it('links a markdown link by its label', () => {
    expect(linkify('Open [the form](https://example.org/f) now')).toEqual([
      { kind: 'text', text: 'Open ' }, { kind: 'link', text: 'the form', href: 'https://example.org/f' }, { kind: 'text', text: ' now' }]);
  });
  it('never links http, javascript or other schemes', () => {
    expect(linkify('http://a.org javascript:alert(1) [x](javascript:alert(1))').every((s) => s.kind === 'text')).toBe(true);
  });
});

describe('oneLine', () => {
  it('reads as words: link labels, site names, no bold marks, one line', () => {
    expect(oneLine('Ready: [install it](https://example.com/a/b?c=1).\n\n**Two** steps, `x`')).toBe('Ready: install it. Two steps, x');
    expect(oneLine('See https://www.example.com/long/path, then go')).toBe('See example.com, then go');
    expect(oneLine('Ready: [install it](https://exam')).toBe('Ready: install it');
    expect(oneLine('2 * 3 * 4 and [a note]')).toBe('2 * 3 * 4 and [a note]');
  });
});

import { expect, it } from 'vitest';
import { titleOf } from './title';
import { parseHash } from './useHash';

it('every screen has its own name in the browser tab', () => {
  const all = ['#/', '#/nexo', '#/drafts', '#/upcoming', '#/browse', '#/settings', '#/shelf', '#/new', '#/plans', '#/notes', '#/chat', '#/web', '#/sleep', '#/study', '#/homework', '#/kaji/money'].map((h) => titleOf(parseHash(h)));
  expect(new Set(all).size).toBe(all.length);
  expect(all[0]).toBe('Today · Nexo');
  expect(titleOf(parseHash('#/notes/m1'))).toBe('What Nexo knows about you · Nexo');
  expect(titleOf(parseHash('#/card/x'), 'Lab meeting')).toBe('Lab meeting · Nexo');
  expect(titleOf(parseHash('#/card/x'))).toBe('Card · Nexo');
});

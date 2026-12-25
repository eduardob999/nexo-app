import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

// A strip in the Web tab once took the sign-in page's class name and turned the whole page blue (2026-12-24).
it('one class name is not given two different boxes at the top level of the stylesheet', () => {
  const css = readFileSync(new URL('./styles.css', import.meta.url), 'utf8');
  const boxes = new Map<string, number>();
  for (const [, name, body] of css.matchAll(/^\.([a-z][a-z0-9-]*) \{([^}]*)\}/gm)) if (/(^|[; ])background:/.test(body!) && /(^|[; ])padding(-[a-z]+)?:/.test(body!)) boxes.set(name!, (boxes.get(name!) ?? 0) + 1);
  expect([...boxes].filter(([, n]) => n > 1).map(([k]) => k)).toEqual([]);
  expect(css.match(/^\.signin \{/gm)).toHaveLength(1);
});

import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { Today } from './Today';
import { notRead } from './CardsComing';

const noop = () => {};
const at = (fromCache: boolean) => renderToStaticMarkup(<Today cards={[]} now={new Date('2026-11-10T09:00:00+09:00')} fromCache={fromCache} onDone={noop} onLater={noop} onCallNexo={noop} />);

describe('before any card has been read', () => {
  it('Today says it is getting them and claims nothing about the day', () => {
    const html = at(true);
    expect(html).toContain('Getting your cards');
    for (const claim of ['Nothing needs you', '0 LEFT', 'not recorded']) expect(html).not.toContain(claim);
  });
  it('an empty answer from the server is an empty day', () => {
    expect(at(false)).toContain('Nothing needs you');
    expect([notRead([], true), notRead([], false), notRead([{}], true)]).toEqual([true, false, false]);
  });
});

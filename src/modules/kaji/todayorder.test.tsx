import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { kajiFixture } from './fixture';
import { TodayScreen } from './TodayScreen';

/** The order of the parts of Today, by the text each one starts with. */
const order = (me: string) => {
  const { data, actions } = kajiFixture();
  const html = renderToStaticMarkup(<TodayScreen data={{ ...data, me }} actions={actions} lang="en" onFood={() => {}} askPreview={[]} />);
  const parts = { chores: 'Your chores', food: 'food-strip', ask: 'Call Nexo', doItNow: 'Do it now', home: 'Who is home', theirs: 'Their chores', recent: 'Done recently' };
  const at = Object.entries(parts).map(([k, s]) => [k, html.indexOf(s)] as const);
  return { shown: at.filter(([, i]) => i >= 0).sort((a, b) => a[1] - b[1]).map(([k]) => k), html };
};

describe('the order of Today', () => {
  it('opens on her own chores in the guest app, with every other part still there', () => {
    expect(order('b').shown).toEqual(['chores', 'food', 'ask', 'doItNow', 'home', 'theirs', 'recent']);
  });
  it('leaves the owner his own order', () => {
    expect(order('a').shown).toEqual(['food', 'chores', 'home', 'theirs', 'recent']);
  });
});

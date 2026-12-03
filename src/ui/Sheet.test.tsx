import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { dragCloses } from './Sheet';
import { Confirm, doneDecision, draftRecipient } from './Confirm';
import { pendingDraftsOf } from '../cards';
import type { Card, Draft } from '../types';

describe('dragCloses', () => {
  it('closes past 30% of the height', () => {
    expect(dragCloses(181, 600, 2000)).toBe(true);
    expect(dragCloses(179, 600, 2000)).toBe(false);
  });
  it('closes on a fast flick even when short', () => {
    expect(dragCloses(60, 600, 100)).toBe(true); // 0.6 px/ms
    expect(dragCloses(40, 600, 100)).toBe(false); // 0.4 px/ms
  });
  it('a tap or an upward drag never closes', () => {
    expect(dragCloses(0, 600, 10)).toBe(false);
    expect(dragCloses(-200, 600, 50)).toBe(false);
    expect(dragCloses(10, 600, 5)).toBe(false); // fast but under 24 px: a jittery tap
  });
});

const card: Card = { id: 'b', status: 'open', for: 'you', type: 'TASK', title: 'Reply to the housing office' };
const drafts: Draft[] = [
  { id: 'd1', linkedNote: 'b', status: 'drafted', to: ['housing@example.org'], subject: 'Re: Lease' },
  { id: 'd2', linkedNote: 'b', status: 'sent', to: ['housing@example.org'] },
  { id: 'd3', linkedNote: 'x', status: 'drafted', to: ['other@example.org'] },
  { id: 'd4', linkedNote: 'n', status: 'needs-info', topic: 'Reply about the bike' },
  { id: 'd5', linkedNote: 'n', status: 'discarded', to: ['a@example.org'] },
];

describe('doneDecision', () => {
  it('no unsent draft: Done acts at once and discards nothing', () => {
    const d = doneDecision({ ...card, id: 'z' }, pendingDraftsOf('z', drafts), drafts);
    expect(d.confirm).toBeUndefined();
    expect(d.discarding).toEqual([]);
  });
  it('a sent or discarded draft does not ask', () => {
    const only: Draft[] = [drafts[1] as Draft, drafts[4] as Draft];
    expect(doneDecision(card, pendingDraftsOf('b', only), only).confirm).toBeUndefined();
  });
  it('one unsent draft asks, naming who it goes to, and carries the id to discard', () => {
    const d = doneDecision(card, pendingDraftsOf('b', drafts), drafts);
    expect(d.discarding).toEqual(['d1']);
    expect(d.confirm?.claim).toBe('Close and discard the unsent draft to housing@example.org?');
    expect(d.confirm?.body).toContain('Reply to the housing office');
  });
  it('a needs-info draft counts as unsent, named by its topic', () => {
    const d = doneDecision({ ...card, id: 'n' }, pendingDraftsOf('n', drafts), drafts);
    expect(d.discarding).toEqual(['d4']);
    expect(d.confirm?.claim).toBe('Close and discard the unsent draft to Reply about the bike?');
  });
  it('several drafts are counted', () => {
    const two: Draft[] = [...drafts, { id: 'd6', linkedNote: 'b', status: 'drafted', contact: 'LINE: Tanaka' }];
    const d = doneDecision(card, pendingDraftsOf('b', two), two);
    expect(d.discarding).toEqual(['d1', 'd6']);
    expect(d.confirm?.claim).toBe('Close and discard 2 unsent drafts, the first to housing@example.org?');
  });
});

describe('draftRecipient', () => {
  it('prefers the address, then the contact, then the subject or topic', () => {
    expect(draftRecipient({ id: '1', status: 'drafted', to: ['a@x.org', 'b@x.org'] })).toBe('a@x.org and 1 more');
    expect(draftRecipient({ id: '1', status: 'drafted', to: [' '], contact: 'LINE: Tanaka' })).toBe('LINE: Tanaka');
    expect(draftRecipient({ id: '1', status: 'drafted', subject: 'Re: Rent' })).toBe('Re: Rent');
    expect(draftRecipient({ id: '1', status: 'drafted' })).toBe('its recipient');
  });
});

describe('Confirm markup', () => {
  it('safe choice first and marked to take focus; destructive in its own class', () => {
    const html = renderToStaticMarkup(<Confirm claim="Close and discard the unsent draft to a@x.org?" body="It will not be sent." keepLabel="Keep open" actLabel="Close and discard" onKeep={() => {}} onAct={() => {}} />);
    expect(html).toContain('<dialog');
    expect(html).toContain('role="alertdialog"');
    const keep = html.indexOf('Keep open');
    const act = html.indexOf('Close and discard<');
    expect(keep).toBeGreaterThan(0);
    expect(act).toBeGreaterThan(keep);
    expect(html).toMatch(/class="nx-confirm-safe" data-autofocus=""/);
    expect(html).toContain('class="nx-confirm-danger"');
  });
});

import { useState } from 'react';
import { outboxLine, type OutboxInfo } from './outbox';

const KEY = 'nexo.outboxSeen';
const read = () => { try { return localStorage.getItem(KEY) ?? ''; } catch { return ''; } };

/** One line when a change he made was set aside, or has waited over ten minutes. Opening it clears a failure from view. */
export function OutboxLine({ info, now }: { info: OutboxInfo | null; now: number }) {
  const [seen, setSeen] = useState(read);
  const line = outboxLine(info, now, seen);
  if (!line) return null;
  const { failedAt, card, draft } = line;
  const open = () => { if (failedAt) { try { localStorage.setItem(KEY, failedAt); } catch { /* shown again next time */ } setSeen(failedAt); } };
  return (
    <p className="sync-warn outbox-line" role="status">{line.text}
      {draft !== undefined ? <a href={draft ? `#/drafts/${encodeURIComponent(draft)}` : '#/drafts'} onClick={open}>Open Drafts</a> : card ? <a href={`#/card/${encodeURIComponent(card)}`} onClick={open}>Open the card</a> : failedAt ? <button type="button" onClick={open}>Hide</button> : null}
    </p>
  );
}

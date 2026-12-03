import { Sheet } from './Sheet';
import type { Card, Draft } from '../types';

interface Props {
  /** One line: what is about to happen, as a question. */
  claim: string;
  /** The consequence, in plain words. */
  body?: string;
  /** The safe choice. Focused when the sheet opens, and what Escape, Back and the backdrop also mean. */
  keepLabel: string;
  /** The destructive choice, drawn in error-coloured text, never a filled red button. */
  actLabel: string;
  onKeep: () => void;
  onAct: () => void;
}

/** DESIGN 4 Confirm: a sheet whose default is the safe choice. Only an explicit tap on the second button acts. */
export function Confirm({ claim, body, keepLabel, actLabel, onKeep, onAct }: Props) {
  return (
    <Sheet label={claim} onClose={onKeep} role="alertdialog" className="nx-confirm-sheet">
      <div className="nx-confirm">
        <p className="nx-confirm-claim">{claim}</p>
        {body ? <p className="nx-confirm-body">{body}</p> : null}
        <div className="nx-confirm-actions">
          <button type="button" className="nx-confirm-safe" data-autofocus="" onClick={onKeep}>{keepLabel}</button>
          <button type="button" className="nx-confirm-danger" onClick={onAct}>{actLabel}</button>
        </div>
      </div>
    </Sheet>
  );
}

/** Who a draft goes to, in a few words: the first address or contact, else its topic. */
export function draftRecipient(d: Draft): string {
  const to = d.to?.find((x) => x.trim());
  if (to) return d.to && d.to.length > 1 ? `${to.trim()} and ${d.to.length - 1} more` : to.trim();
  if (d.contact?.trim()) return d.contact.trim();
  return d.subject?.trim() || d.topic?.trim() || 'its recipient';
}

export interface DoneDecision {
  /** Drafts Done would discard. Empty: Done is safe and acts at once. */
  discarding: string[];
  /** Set when a confirm must be asked first. */
  confirm?: { claim: string; body: string };
}

/**
 * Done on a card: with unsent drafts (drafted or needs-info) linked to it, ask first; otherwise act at once.
 * `pending` is the ids pendingDraftsOf returns, so the rule for what counts as unsent stays in one place.
 */
export function doneDecision(card: Card, pending: string[], drafts: Draft[]): DoneDecision {
  if (pending.length === 0) return { discarding: [] };
  const first = drafts.find((d) => d.id === pending[0]);
  const who = first ? draftRecipient(first) : 'its recipient';
  const claim = pending.length === 1 ? `Close and discard the unsent draft to ${who}?` : `Close and discard ${pending.length} unsent drafts, the first to ${who}?`;
  const title = card.title?.trim() || 'This card';
  const body = `${title} will be marked done and ${pending.length === 1 ? 'the draft' : 'the drafts'} will not be sent. Reopening the card does not bring ${pending.length === 1 ? 'it' : 'them'} back.`;
  return { discarding: pending, confirm: { claim, body } };
}

/**
 * Join refused before anything is written when a card in it has an unsent draft. The sync refuses such a join
 * (relaunch/sync_core.py `_join`, CONTRACT 8) and leaves the board as it was, so writing the joined card here first
 * would leave a joined card on the phone that Nexo does not have. `pending` is pendingDraftsOf. Returns the message
 * to show, or null when the join may go ahead.
 */
export function joinBlock(cards: Card[], pending: (cardId: string) => string[], drafts: Draft[]): string | null {
  const held = cards.find((c) => pending(c.id).length > 0);
  if (!held) return null;
  const first = drafts.find((d) => d.id === pending(held.id)[0]);
  const who = first ? draftRecipient(first) : 'its recipient';
  return `Not joined: ${held.title?.trim() || 'a card'} has an unsent draft to ${who}. Send or discard it first.`;
}

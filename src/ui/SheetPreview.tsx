import { useState } from 'react';
import { AddSheet } from '../AddSheet';
import { RestSheet } from '../RestSheet';
import { ShareSheet } from '../ShareSheet';
import { SleepFeedback } from '../SleepFeedback';
import { Today } from '../Today';
import { pendingDraftsOf } from '../cards';
import type { Card, Draft } from '../types';
import { Confirm, doneDecision } from './Confirm';

/**
 * Preview harness for N4 (dev only, invented data): `#/preview/sheets-<name>` puts an Open button on Today that opens the
 * real sheet with real state, so Escape, Back and the backdrop can be tested for closing and for focus going back.
 * `#/preview/sheets-done` is Today with a card that has unsent drafts: its Done opens the confirm.
 */
export function SheetPreview({ which, cards, drafts, now }: { which: string; cards: Card[]; drafts: Draft[]; now: Date }) {
  const [open, setOpen] = useState(!which.endsWith('-closed'));
  const [log, setLog] = useState<string[]>([]);
  const [confirm, setConfirm] = useState<{ card: Card; claim: string; body: string } | null>(null);
  const name = which.replace(/^sheets-/, '').replace(/-closed$/, '');
  const close = () => setOpen(false);
  const say = (s: string) => setLog((l) => [...l, s]);
  const onDone = (c: Card) => {
    const d = doneDecision(c, pendingDraftsOf(c.id, drafts), drafts);
    if (d.confirm) setConfirm({ card: c, ...d.confirm });
    else say(`done ${c.id}`);
  };
  const rest = { date: '2026-11-01', kind: 'full' as const, wellbeing: null, performance: null };
  const sleep = { night: '2026-11-01', bed: '2026-11-01T23:40:00+09:00', wake: '2026-11-02T07:10:00+09:00', rating: null, factors: {}, note: '' };
  return (
    <>
      <Today cards={cards} now={now} fromCache={false} onDone={onDone} onLater={() => {}} onCallNexo={() => {}} withDraft={new Set(drafts.filter((d) => d.linkedNote).map((d) => d.linkedNote as string))} />
      {name !== 'done' ? <button type="button" id="sheet-opener" className="chip-btn" style={{ position: 'fixed', top: 12, right: 12, zIndex: 40 }} onClick={() => setOpen(true)}>Open {name}</button> : null}
      <output id="sheet-log" hidden>{log.join('|')}</output>
      {open && name === 'add' ? <AddSheet onAdd={() => say('add')} onClose={close} /> : null}
      {open && name === 'share' ? <ShareSheet shared={{ text: 'Menu https://example.org/menu', files: [] }} cards={cards} busy="" onNew={() => say('new')} onAttach={() => say('attach')} onClose={close} /> : null}
      {open && name === 'rest' ? <RestSheet rec={rest} ask="wellbeing" onSave={() => { say('rest'); close(); }} onClose={close} /> : null}
      {open && name === 'sleep' ? <SleepFeedback rec={sleep} onSave={() => { say('sleep'); close(); }} onClose={close} /> : null}
      {confirm ? <Confirm claim={confirm.claim} body={confirm.body} keepLabel="Keep open" actLabel="Close and discard"
        onKeep={() => { setConfirm(null); say('kept'); }} onAct={() => { say(`discarded ${confirm.card.id}`); setConfirm(null); }} /> : null}
    </>
  );
}

import { useState } from 'react';
import { AddSheet } from '../AddSheet';
import { flash } from '../toast';
import type { Card } from '../types';
import { Sheet } from '../ui/Sheet';
import type { NewCard } from '../addmodel';
import type { VoiceNote } from './core';
import { shortTitle } from './spoken';
import { fixVoice } from './store';

/** Correct what was heard. A card goes through the add sheet, so its day and place are read again; a reply is only text. */
export function VoiceEdit({ uid, note, cards, onClose }: { uid: string; note: VoiceNote; cards: Card[]; onClose: () => void }) {
  const [text, setText] = useState(note.text ?? '');
  const save = (t: string, c?: NewCard) => {
    void fixVoice(uid, note, t, c).catch(() => flash('The correction was not saved', 'warn'));
    flash('Corrected');
  };
  if (note.kind === 'card') {
    return <AddSheet cards={cards.filter((c) => c.id !== note.cardId)} day={note.day} fix={{ text: note.text ?? '', ...(note.hand ? { hand: note.hand } : {}) }} onAdd={(c) => save(c.text, { ...c, title: shortTitle(c.title) })} onClose={onClose} />;
  }
  return (
    <Sheet label="Correct the reply" onClose={onClose}>
      <form className="sheet" onSubmit={(e) => { e.preventDefault(); if (!text.trim()) return; save(text.trim()); onClose(); }}>
        <label className="sheet-title" htmlFor="vx-fix">Correct the reply</label>
        <textarea id="vx-fix" className="relay-answer" rows={4} autoFocus value={text} onChange={(e) => setText(e.target.value)} />
        <div className="sheet-foot"><button type="button" className="chip-btn" onClick={onClose}>Cancel</button><button type="submit" className="chip-btn primary" disabled={!text.trim()}>Save</button></div>
      </form>
    </Sheet>
  );
}

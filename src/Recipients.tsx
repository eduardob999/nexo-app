import { useState } from 'react';
import { boxKey } from './draftview';
import { usePersisted } from './persist';
import type { Draft } from './types';

export type Lists = { to: string[]; cc: string[]; bcc: string[] };
const FIELDS = [['to', 'To'], ['cc', 'Cc'], ['bcc', 'Bcc']] as const;
const ADDRESS = /^[^@\s,;<>]+@[^@\s,;<>]+\.[^@\s,;<>]+$/;

/** Addresses used on any draft, the most used first: the suggestions, so nothing has to be typed twice. */
export function knownAddresses(drafts: Draft[]): string[] {
  const n = new Map<string, number>();
  for (const d of drafts) for (const a of [...(d.to ?? []), ...(d.cc ?? []), ...(d.bcc ?? [])]) n.set(a, (n.get(a) ?? 0) + 1);
  return [...n.keys()].sort((a, b) => (n.get(b) ?? 0) - (n.get(a) ?? 0) || a.localeCompare(b));
}

/** The panel under the To line: take an address off, add one, or move to Cc and Bcc. */
export function Recipients({ draft, known, onSave, onClose }: { draft: Draft; known: string[]; onSave: (lists: Lists) => void; onClose: () => void }) {
  const [field, setField] = useState<keyof Lists>(draft.to?.length ? 'cc' : 'to');
  const [text, setText] = usePersisted(boxKey.to(draft.id));
  const lists: Lists = { to: draft.to ?? [], cc: draft.cc ?? [], bcc: draft.bcc ?? [] };
  const used = new Set([...lists.to, ...lists.cc, ...lists.bcc]);
  const q = text.trim().toLowerCase();
  const suggestions = known.filter((a) => !used.has(a) && a.toLowerCase().includes(q)).slice(0, 5);
  const add = (a: string) => { if (!used.has(a)) onSave({ ...lists, [field]: [...lists[field], a] }); setText(''); };
  const remove = (f: keyof Lists, a: string) => onSave({ ...lists, [f]: lists[f].filter((x) => x !== a) });
  const typed = text.trim();
  return (
    <section className="d-recipients-edit" aria-label="Recipients">
      {FIELDS.flatMap(([f, label]) => lists[f].map((a) => (
        <button type="button" key={f + a} className="chip-btn small d-addr" aria-label={`Remove ${a} from ${label}`} onClick={() => remove(f, a)}>{label}: {a} ✕</button>
      )))}
      <div className="draft-more" role="group" aria-label="Where to add">
        {FIELDS.map(([f, label]) => <button type="button" key={f} className="chip-btn small" aria-pressed={field === f} onClick={() => setField(f)}>{label}</button>)}
        <button type="button" className="chip-btn small d-right" onClick={() => { setText(''); onClose(); }}>Close</button>
      </div>
      <form className="d-addr-row" onSubmit={(e) => { e.preventDefault(); if (ADDRESS.test(typed)) add(typed); else if (suggestions[0] && q) add(suggestions[0]); }}>
        <input className="relay-answer" type="text" inputMode="email" autoCapitalize="none" autoCorrect="off" aria-label="Name or address"
          placeholder="Name or address" value={text} onChange={(e) => setText(e.target.value)} />
        <button type="submit" className="chip-btn small" disabled={!ADDRESS.test(typed) && !(q && suggestions.length)}>Add</button>
      </form>
      {suggestions.map((a) => <button type="button" key={a} className="chip-btn small d-addr" onClick={() => add(a)}>+ {a}</button>)}
    </section>
  );
}

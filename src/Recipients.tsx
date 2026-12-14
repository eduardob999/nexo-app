import { useState } from 'react';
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

export function Recipients({ draft, known, onSave }: { draft: Draft; known: string[]; onSave: (lists: Lists) => void }) {
  const [open, setOpen] = useState(false);
  const [field, setField] = useState<keyof Lists>('cc');
  const [text, setText] = useState('');
  const lists: Lists = { to: draft.to ?? [], cc: draft.cc ?? [], bcc: draft.bcc ?? [] };
  const used = new Set([...lists.to, ...lists.cc, ...lists.bcc]);
  const q = text.trim().toLowerCase();
  const suggestions = known.filter((a) => !used.has(a) && a.toLowerCase().includes(q)).slice(0, 5);
  const add = (a: string) => { if (!used.has(a)) onSave({ ...lists, [field]: [...lists[field], a] }); setText(''); };
  const remove = (f: keyof Lists, a: string) => onSave({ ...lists, [f]: lists[f].filter((x) => x !== a) });
  const typed = text.trim();
  return (
    <div className="d-recipients">
      {lists.cc.length ? <span className="who">CC · {lists.cc.join(', ')}</span> : null}
      {lists.bcc.length ? <span className="who">BCC · {lists.bcc.join(', ')}</span> : null}
      <button type="button" className="chip-btn small" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Done' : 'To, Cc, Bcc'}</button>
      {open ? (
        <div className="d-recipients-edit">
          {FIELDS.flatMap(([f, label]) => lists[f].map((a) => (
            <button type="button" key={f + a} className="chip-btn small d-addr" aria-label={`Remove ${a} from ${label}`} onClick={() => remove(f, a)}>{label}: {a} ✕</button>
          )))}
          <div className="draft-more" role="group" aria-label="Where to add">
            {FIELDS.map(([f, label]) => <button type="button" key={f} className="chip-btn small" aria-pressed={field === f} onClick={() => setField(f)}>{label}</button>)}
          </div>
          <form className="d-addr-row" onSubmit={(e) => { e.preventDefault(); if (ADDRESS.test(typed)) add(typed); else if (suggestions[0] && q) add(suggestions[0]); }}>
            <input className="relay-answer" type="text" inputMode="email" autoCapitalize="none" autoCorrect="off" aria-label="Name or address"
              placeholder="Name or address" value={text} onChange={(e) => setText(e.target.value)} />
            <button type="submit" className="chip-btn small" disabled={!ADDRESS.test(typed) && !(q && suggestions.length)}>Add</button>
          </form>
          {suggestions.map((a) => <button type="button" key={a} className="chip-btn small d-addr" onClick={() => add(a)}>+ {a}</button>)}
        </div>
      ) : null}
    </div>
  );
}

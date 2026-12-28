import { describe, expect, it } from 'vitest';
import { assemble, composeProgress, isMine, ownText, type Compose, type Piece } from './compose';
import { before, changedSlots, countRows, isGeneral, nextDraft, pasteCheck, roomText, setWords, takeWords, turnSlot, undoOne, undoPatch, type Turn } from './talk';

const base = (): Compose => ({ v: 3, talk: true, keep: [], pieces: {}, yours: {}, turns: {}, current: 'a', slots: [
  { id: 'h', kind: 'heading', text: 'Lecture' }, { id: 'a', kind: 'para', text: 'Draft a.' }, { id: 'b', kind: 'para', text: 'Draft b.' }, { id: 'c', kind: 'para', text: 'Draft c.' }] });
/** What Firestore does with a dotted patch. */
function put(c: Compose, patch: Record<string, unknown>): Compose {
  const out = JSON.parse(JSON.stringify(c)) as Record<string, unknown>;
  for (const [k, v] of Object.entries(patch)) {
    const path = k.split('.');
    let at = out;
    for (const p of path.slice(0, -1)) at = (at[p] ??= {}) as Record<string, unknown>;
    if (v === undefined) delete at[path[path.length - 1] as string]; else at[path[path.length - 1] as string] = v;
  }
  return out as unknown as Compose;
}
const turn = (t: Partial<Turn>): Turn => ({ id: 't', order: 1, said: 'x', status: 'ready', at: '', ...t });

describe('a note from the source check', () => {
  it('stays out of the report until he writes the paragraph', () => {
    const c = base();
    c.slots!.push({ id: 'n', kind: 'para', text: 'From your sources: the date (“1931”)' });
    expect(assemble(c)).not.toContain('From your sources');
    c.keep = ['n'];
    expect(assemble(c)).not.toContain('From your sources');
    expect(isMine(c, c.slots![4]!)).toBe(false);
    c.yours = { n: 'It began in 1931.' };
    expect(assemble(c)).toContain('It began in 1931.');
  });
});

describe('the text in Talk', () => {
  it('keeps what he skipped in the draft wording, and says it is not his yet', () => {
    const c = put(base(), setWords(base(), 'b', ' My b. '));
    expect(assemble(c)).toBe('Lecture\n\nDraft a.\n\nMy b.\n\nDraft c.');
    expect(composeProgress(c).done).toBe(1);
    expect(isMine(c, c.slots![1]!)).toBe(false);
  });
  it('without Talk an untouched paragraph is left out, as before', () => {
    expect(assemble({ ...base(), talk: false })).toBe('Lecture');
  });
  it('moves on to the next draft paragraph, going round once', () => {
    const c = put(base(), setWords(base(), 'c', 'Mine.'));
    expect(nextDraft(c, 'c')).toBe('a');
    expect(nextDraft({ ...c, keep: ['a', 'b'] }, 'c')).toBeUndefined();
  });
});

describe('taking a version and undoing it', () => {
  it('goes back exactly, pieces and all, also after two changes to one paragraph', () => {
    const p: Piece = { id: 'p', slot: 'a', order: 1, heard: 'said a', clean: 'Said a.', status: 'accepted' };
    let c = put({ ...base(), pieces: { p } }, { 'turns.t': turn({ suggest: { slot: 'a', text: 'Offered.' } }) });
    c = put(c, takeWords(c, c.turns!.t!, 'a', 'Offered.'));
    expect([ownText(c, 'a'), c.current, c.turns!.t!.suggest!.used, c.pieces!.p!.status]).toEqual(['Offered.', 'b', true, 'merged']);
    c = put(c, takeWords(c, c.turns!.t!, 'a', 'Offered twice.'));
    const back = put(c, undoPatch(c, c.turns!.t!)!);
    expect([ownText(back, 'a'), back.pieces!.p!.status, back.yours!.a, back.turns!.t!.undone]).toEqual(['Said a.', 'accepted', undefined, true]);
  });
  it('brings back a removed paragraph in its place and takes out an added one', () => {
    const b = base();
    const c: Compose = { ...b, slots: [b.slots![0]!, b.slots![1]!, { id: 'n', kind: 'para', text: '' }, b.slots![3]!], yours: { n: 'New.' }, keep: ['c'] };
    const t = turn({ changes: [{ op: 'insert', slot: 'n', now: 'New.' }, { op: 'remove', slot: 'b', was: 'Draft b.', before: { slot: b.slots![2]!, index: 3 } }, { op: 'approve', slot: 'c' }] });
    const back = put({ ...c, turns: { t } }, undoPatch(c, t)!);
    expect([back.slots!.map((s) => s.id), back.keep, back.yours]).toEqual([['h', 'a', 'b', 'c'], [], {}]);
  });
  it('is not offered when he edited the paragraph since', () => {
    const c = { ...base(), yours: { a: 'Edited.' } };
    expect(undoPatch(c, turn({ changes: [{ op: 'set', slot: 'a', now: 'Other.' }] }))).toBeNull();
  });
  it('shows an answer under a paragraph that still exists', () => {
    expect(turnSlot(base(), turn({ slot: 'b', changes: [{ op: 'remove', slot: 'gone' }] }))).toBe('b');
  });
});

describe('a change over the report', () => {
  const short = turn({ changes: [{ op: 'draft', slot: 'a', was: 'Draft a.', now: 'A.', before: { text: 'Draft a.' } }, { op: 'set', slot: 'b', was: 'My b.', now: 'B.', before: { yours: 'My b.', keep: false, pieces: [] } }] });
  const after = (): Compose => ({ ...base(), current: 'b', yours: { b: 'B.' }, slots: base().slots!.map((s) => (s.id === 'a' ? { ...s, text: 'A.' } : s)), turns: { t: short } });
  it('leaves the draft the draft, lists what changed, and goes back whole or one at a time', () => {
    const c = after();
    expect([isGeneral(short), changedSlots(c, short), isMine(c, c.slots![1]!)]).toEqual([true, ['a', 'b'], false]);
    expect([before(c, short, 'a'), before(c, short, 'b'), before(c, short, 'c')]).toEqual(['Draft a.', 'My b.', undefined]);
    const all = put(c, undoPatch(c, short)!);
    expect([assemble(all), all.current]).toEqual(['Lecture\n\nDraft a.\n\nMy b.\n\nDraft c.', 'b']);
    const one = put(c, undoOne(c, short, 'a')!);
    expect(assemble(one)).toBe('Lecture\n\nDraft a.\n\nB.\n\nDraft c.');
    expect([one.turns!.t!.changes!.length, one.turns!.t!.undone]).toEqual([1, undefined]);
  });
  it('puts moved borders back only while nothing else moved', () => {
    const b = { ...base(), yours: { a: 'One. Two.' }, keep: ['b'] };
    const slots = [b.slots![0]!, b.slots![1]!, { id: 'n', kind: 'para' as const, text: 'Two. Draft b.' }, b.slots![3]!];
    const c: Compose = { ...b, slots, yours: { a: 'One.' }, keep: [], current: 'n' };
    const t = turn({ changes: [{ op: 'layout', slot: 'a', touched: ['a', 'n'], now: [{ id: 'h', text: 'Lecture' }, { id: 'a', text: 'One.' }, { id: 'n', text: 'Two. Draft b.' }, { id: 'c', text: 'Draft c.' }], before: { slots: b.slots!, yours: { a: 'One. Two.' }, keep: ['b'], pieces: [] } }] });
    const back = put({ ...c, turns: { t } }, undoPatch(c, t)!);
    expect([assemble(back), back.keep, back.current]).toEqual([assemble(b), ['b'], 'a']);
    expect(undoPatch({ ...c, yours: { a: 'Edited.' } }, t)).toBeNull();
    expect(before(c, t, 'a')).toBeUndefined();
  });
  it('is not what one paragraph is', () => { expect(isGeneral(turn({ changes: [{ op: 'set', slot: 'a', now: 'x' }] }))).toBe(false); });
});

describe('the last step', () => {
  it('counts a Japanese text the ways a course may', () => {
    expect(countRows('【講義内容】\n\n講義は DFT だ。').map((r) => r.n)).toEqual([14, 18, 8]);
  });
  it('finds the text inside a pasted page, and where it differs', () => {
    const t = '【講義内容】\n\n講義は、製薬業界における医薬品開発の説明から始まった。';
    expect(pasteCheck(t, `提出\n${t}\n添付はありません`).same).toBe(true);
    const bad = pasteCheck(t, `提出\n${t.replace('説明', '話')}`);
    expect(bad.same).toBe(false);
    expect(bad.ours).toContain('説明');
    expect(bad.theirs).toContain('話');
  });
  it('says how much room is left', () => {
    expect(roomText(371, { max: 320 })).toEqual({ text: '371 words · 51 over', over: true });
    expect(roomText(300, { max: 320 }).text).toBe('300 words · 20 left');
  });
});

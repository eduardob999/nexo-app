import { describe, expect, it } from 'vitest';
import { abbreviations, applyOptions, assemble, budgetFor, composeProgress, currentSlot, fixSegments, headingOf, insertSlot, isHeading, localChecks, pieceWords, repeats, slotText, requirementsLine, splitDraft, withComposer, wordRange, type Compose, type Piece, prepareSection, requestState } from './compose';

const seq = () => { let n = 0; return () => `s${++n}`; };

describe('splitDraft', () => {
  it('keeps headings as their own slots and blank lines as paragraph breaks', () => {
    const slots = splitDraft('1. Lecture Content\n\nFirst para line one.\nline two.\n\nSecond para.\n\n2. Discussion\n\nThird.', seq());
    expect(slots.map((s) => [s.kind, s.text])).toEqual([
      ['heading', '1. Lecture Content'], ['para', 'First para line one. line two.'], ['para', 'Second para.'], ['heading', '2. Discussion'], ['para', 'Third.'],
    ]);
  });
  it('keeps a list as one paragraph with a line for each item', () => {
    const text = (d: string) => splitDraft(d, seq()).map((s) => `${s.kind}|${s.text}`);
    expect(text('It has three steps:\n- first one\n- second one\n  that goes on\nAll of them are slow.\n\nNext.')).toEqual(['para|It has three steps:\n- first one\n- second one that goes on\nAll of them are slow.', 'para|Next.']);
    expect(text('1. Mix it\n2. Heat it\n3. Wait')).toEqual(['para|1. Mix it\n2. Heat it\n3. Wait']);
    expect(text('手順：\n・混ぜる\n・温める')).toEqual(['para|手順：\n・混ぜる\n・温める']);
    expect(text('1. Lecture Content\nIt began in the old city of Kyoto\nand ended there.')).toEqual(['heading|1. Lecture Content', 'para|It began in the old city of Kyoto and ended there.']);
    expect(text('In that winter the water fell to\n-5 degrees.')).toEqual(['para|In that winter the water fell to -5 degrees.']);
  });
  it('recognises Japanese bracket headings and markdown', () => {
    expect(isHeading('【講義内容】')).toBe(true);
    expect(isHeading('## Discussion')).toBe(true);
    expect(isHeading('The lecture began with the history of virus research.')).toBe(false);
  });
});

const piece = (p: Partial<Piece> & { id: string; slot: string; order: number }): Piece => ({ heard: '', status: 'accepted', ...p });

describe('building the text', () => {
  const c: Compose = {
    v: 3,
    slots: [{ id: 'h', kind: 'heading', text: '1. Lecture Content' }, { id: 'a', kind: 'para', text: 'Draft A.' }, { id: 'b', kind: 'para', text: 'Draft B.' }, { id: 'c', kind: 'para', text: 'Draft C.' }],
    pieces: {
      p2: piece({ id: 'p2', slot: 'a', order: 2, clean: 'Second sentence.' }),
      p1: piece({ id: 'p1', slot: 'a', order: 1, clean: 'On the other side, it works.', options: [{ id: 'o1', find: 'On the other side', suggest: 'On the other hand', kind: 'idiom', note: '' }] }),
      p3: piece({ id: 'p3', slot: 'a', order: 3, clean: 'Not yet.', status: 'ready' }),
      p4: piece({ id: 'p4', slot: 'b', order: 4, clean: 'Gone.', status: 'discarded' }),
    },
    keep: ['c'],
  };
  it('joins accepted pieces in order, keeps his words where he did not accept an option', () => {
    expect(slotText(c, c.slots![1]!)).toBe('On the other side, it works. Second sentence.');
    expect(assemble(c)).toBe('1. Lecture Content\n\nOn the other side, it works. Second sentence.\n\nDraft C.');
  });
  it('counts progress and opens the first paragraph without his words', () => {
    expect(composeProgress(c)).toEqual({ done: 2, total: 3, waiting: 0, review: 1 });
    expect(currentSlot(c)?.id).toBe('b');
    expect(headingOf(c, 'b')).toBe('1. Lecture Content');
  });
  it('applies only accepted options, and his own edit wins', () => {
    const opts = [{ id: 'o1', find: 'On the other side', suggest: 'On the other hand', kind: 'idiom' as const, note: '', decision: 'accept' as const }];
    expect(applyOptions('On the other side, yes.', opts)).toBe('On the other hand, yes.');
    expect(applyOptions('On the other side, yes.', [{ ...opts[0]!, decision: 'reject' }])).toBe('On the other side, yes.');
    expect(pieceWords(piece({ id: 'x', slot: 'a', order: 1, clean: 'a', text: 'his edit' }))).toBe('his edit');
  });
  it('inserts a paragraph the draft did not have', () => {
    expect(insertSlot(c.slots!, 'a', { id: 'n', kind: 'para', text: '' }).map((s) => s.id)).toEqual(['h', 'a', 'n', 'b', 'c']);
  });
});

describe('fixSegments', () => {
  it('marks each fixed run with its fix', () => {
    const segs = fixSegments('The main point was Marchetti.', [{ from: 'main pain', to: 'main point', why: 'slip', note: '' }, { from: 'Marketti', to: 'Marchetti', why: 'slip', note: '' }]);
    expect(segs.map((s) => [s.text, !!s.fix])).toEqual([['The ', false], ['main point', true], [' was ', false], ['Marchetti', true], ['.', false]]);
  });
});

describe('local checks', () => {
  it('abbreviations spelled out at first use', () => {
    const a = abbreviations('cryo-electron microscopy, or cryo-EM, uses EM. The respiratory syncytial virus (RSV) and DFT and DNA.');
    expect(a).toEqual([{ abbr: 'cryo-EM', defined: true }, { abbr: 'EM', defined: false }, { abbr: 'RSV', defined: true }, { abbr: 'DFT', defined: false }, { abbr: 'DNA', defined: true }]);
    expect(abbreviations('the work of Marchetti et al.')).toEqual([]);
  });
  it('em dashes, length and repeated openers', () => {
    const checks = localChecks('The lecture said one thing — then another and more words here.\n\nThe lecture said more things than that to all of us here.', { min: 10, max: 15 }, 1);
    const by = Object.fromEntries(checks.map((c) => [c.key, c]));
    expect(by.dashes?.ok).toBe(false);
    expect(by.length?.ok).toBe(false);
    expect(by.dictated?.label).toBe('1 paragraph still in the draft\'s wording');
    expect(by.repeats?.detail[0]).toBe('2 paragraphs open with “the lecture”');
  });
  it('ticks nothing before something is written', () => {
    for (const x of ['', ' \n ']) expect(localChecks(x, { min: 300 }).map((c) => [c.label, c.ok])).toEqual([['Nothing written yet', false]]);
  });
  it('does not read a range of numbers as a dash', () => {
    const dashes = (x: string) => localChecks(x).find((c) => c.key === 'dashes')?.detail.length;
    expect(dashes('It was kept at 10–20 °C from 2019–2021 and at 5 – 6 bar.')).toBe(0);
    expect(dashes('It was kept at 10–20 °C – which is cold.')).toBe(1);
  });
  it('does not read a list as dashes', () => {
    expect(localChecks('Three steps:\n- first\n- second').find((c) => c.key === 'dashes')?.ok).toBe(true);
    expect(localChecks('One thing - then another.').find((c) => c.key === 'dashes')?.ok).toBe(false);
  });
  it('word range from the course guide when the lecture was in Japanese', () => {
    expect(wordRange({ budget: { unit: 'words', min: 300, max: 500 } })).toEqual({ min: 300, max: 500 });
    expect(wordRange({ requirements: '1000〜2000字程度', flow: { lectureLanguage: 'ja' } })).toBeTruthy();
    expect(wordRange({ requirements: 'no limit' })).toBeUndefined();
    const en = { lang: 'en' as const };
    expect(budgetFor({ requirements: '1000〜2000字程度', flow: { lectureLanguage: 'ja' } }, en)).toEqual({ unit: 'words', min: 330, max: 640 });
    expect(budgetFor({ requirements: '1000〜2000字程度' }, en)).toBeUndefined();
    expect(budgetFor({ budget: { unit: 'chars', max: 400 } }, en)).toEqual({ unit: 'chars', max: 400 });
  });
  it('runs on a finished report without noise', () => {
    const text = `1. Lecture Content

The lecture showed how electron microscopy at low temperature (cryo-EM) reads the shape of a protein (Marchetti et al., 2030). The sample is frozen quickly, so the water around it does not form crystals. Many pictures of the same protein are then sorted by the angle it was seen from.

2. Discussion

I found the sorting step the most interesting one, because it decides what the final map can show. A model that predicts reactions has the same need for clean examples. In my own work a wrong label moves the result as much as a blurred picture does here.`;
    const by = Object.fromEntries(localChecks(text).map((c) => [c.key, c]));
    expect(by.dashes?.ok).toBe(true);
    expect(by.abbr?.detail.join(' ')).not.toContain('Marchetti');
    expect(by.abbr?.detail.join(' ')).not.toContain('cryo-EM');
    expect(repeats(text).length).toBeLessThanOrEqual(8);
    expect(splitDraft(text).filter((x) => x.kind === 'heading').map((x) => x.text)).toEqual(['1. Lecture Content', '2. Discussion']);
  });
});

describe('requestState', () => {
  const list = '1) the instructions, to paste here; 2) submit inline';
  it('does not call a list that waits for the instructions filled in', () => {
    expect(requestState({ requirements: ' ' })).toBe('empty');
    expect(requestState({ requirements: list, fromCard: { requirements: list } })).toBe('waiting');
    expect(requestState({ requirements: `${list}\n\nSummarise the lecture.`, fromCard: { requirements: list } })).toBe('filled');
    expect(requestState({ requirements: 'Summarise the lecture.' })).toBe('filled');
    const early = 'Paste the instructions here when you are logged in. Checklist: 1) report in English; 2) submit inline.';
    expect(requestState({ requirements: early, fromCard: { requirements: early } })).toBe('waiting');
    const old = 'The site shows only the title, so paste that page onto this card.';
    expect(requestState({ requirements: old, fromCard: { requirements: '' } })).toBe('waiting');
    expect(requestState({ requirements: `${old}\n\nFive slides on a town you like, in Japanese.`, fromCard: { requirements: '' } })).toBe('filled');
  });
});

describe('prepareSection', () => {
  const base = { hasDraft: false, hasRequest: true, sources: 2, ownMissing: 0 };
  it('opens the first section that is not properly done', () => {
    expect(prepareSection({ ...base, hasRequest: false })).toBe(1);
    expect(prepareSection({ ...base, sources: 0 })).toBe(2);
    expect(prepareSection({ ...base, ownMissing: 1 })).toBe(2);
    expect(prepareSection(base)).toBe(4);
    expect(prepareSection({ ...base, hasRequest: false, hasDraft: true })).toBe(4);
  });
});

describe('which screen an assignment opens in', () => {
  it('is the composer while nothing is written, and never for one that is begun, handed in or sent back', () => {
    const composer = (d: Parameters<typeof withComposer>[0]) => withComposer(d).compose;
    expect(composer({ flow: {}, text: ' ' })).toEqual({ v: 3, stage: 'prepare' });
    expect(composer({ flow: {}, text: 'A line.' })).toBeUndefined();
    expect(composer({ flow: { submittedAt: 'x' }, text: '' })).toBeUndefined();
    expect(composer({ text: '' })).toBeUndefined();
    expect(composer({ flow: {}, text: '', compose: { v: 3, off: true } })?.off).toBe(true);
  });
});

describe('the requirements line before handing in', () => {
  const ready = (...items: string[]) => ({ status: 'ready', text: 'A.', items: items.map((status) => ({ status })) });
  it('is ticked only for a check of this very text with every part met', () => {
    expect(requirementsLine(ready('met', 'met'), 'A. ').ok).toBe(true);
    expect(requirementsLine(ready('met', 'partial', 'missing'), 'A.')).toMatchObject({ ok: false, label: '2 requirements not fully met' });
    expect(requirementsLine(ready('met'), 'A changed.')).toMatchObject({ ok: false, label: 'The text changed after the requirements check' });
    expect(requirementsLine(ready(), 'A.').ok).toBe(false);
    expect(requirementsLine(undefined, 'A.')).toMatchObject({ ok: false, label: 'Requirements not checked' });
    expect(requirementsLine({ status: 'error' }, 'A.').ok).toBe(false);
    expect(requirementsLine({ status: 'working' }, 'A.').ok).toBe(false);
  });
});

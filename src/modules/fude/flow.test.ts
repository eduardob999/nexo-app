import { describe, expect, it } from 'vitest';
import { compactResearch, ownInputNeeds, ownInputTitle, missingOwnInput, defaultHeader, headerFor, jaBudgetOf, LECTURE_STYLE, GENERAL_STYLE, styleFor, submitLang, decodeText, chosenContext, compileContext, currentStep, LAST_STEP, STEPS, SUBMIT_STEP, draftPrompt, factSheet, firstOpenStep, meBlock, meJaRule, researchPrompt, stepDone, type FlowDoc, type ContextItem } from './flow';

const item = (o: Partial<ContextItem>): ContextItem => ({ id: 'a', source: 'gmail', title: 'Nov 11 notes', text: 'x', on: true, ...o });
const base: FlowDoc = { title: '星野 report', text: '' };
const ME = 'ME. Alex, master student.';

describe('context', () => {
  it('keeps only ticked, non-empty items', () => {
    const f = { contextItems: [item({ id: '1' }), item({ id: '2', on: false }), item({ id: '3', text: '  ' })] };
    expect(chosenContext(f).map((i) => i.id)).toEqual(['1']);
  });
  it('labels each piece with its source', () => {
    expect(compileContext({ contextItems: [item({ text: 'hello', from: 'me', date: '11 Nov' })] })).toBe('[Gmail: Nov 11 notes, me, 11 Nov]\nhello');
  });
  it('the research prompt carries the outline of a long transcript, the draft prompt the whole text', () => {
    const f = { contextItems: [item({ text: 'FULL TRANSCRIPT TEXT', brief: 'SHORT OUTLINE' })] };
    expect(compileContext(f)).toContain('FULL TRANSCRIPT TEXT');
    expect(compileContext(f, true)).toContain('SHORT OUTLINE');
    expect(compileContext(f, true)).not.toContain('FULL TRANSCRIPT TEXT');
    expect(compileContext({ contextItems: [item({ text: 'plain' })] }, true)).toContain('plain');
    const base = { title: 'T', request: 'R', context: compileContext(f), contextBrief: compileContext(f, true), me: 'ME' };
    expect(researchPrompt(base)).toContain('SHORT OUTLINE');
    expect(researchPrompt(base)).not.toContain('FULL TRANSCRIPT TEXT');
    expect(draftPrompt(base)).toContain('SHORT OUTLINE');
    expect(draftPrompt(base)).not.toContain('FULL TRANSCRIPT TEXT');
    expect(researchPrompt({ title: 'T', request: 'R', context: compileContext(f), me: 'ME' })).toContain('FULL TRANSCRIPT TEXT');
  });
  it('builds the fact sheet from context then research', () => {
    const s = factSheet({ contextItems: [item({ text: 'notes' })], research: 'found' });
    expect(s.indexOf('CONTEXT')).toBeLessThan(s.indexOf('RESEARCH'));
    expect(factSheet(undefined)).toBe('');
  });
});

describe('opinion with no notes', () => {
  it('asks for a provisional discussion with a CONFIRM list instead of stopping at NEED', () => {
    const p = draftPrompt({ title: 'T', request: '【考察】 your own opinion about the lecture', context: 'facts', me: 'ME' });
    expect(p).toContain('provisional');
    expect(p).toContain('CONFIRM');
    expect(p).not.toContain('write NEED: and ask me for it');
    const q = draftPrompt({ title: 'T', request: 'r', context: 'facts', me: 'ME', ownNeeds: ['Your own opinion'] });
    expect(q).toContain('Write these parts anyway');
  });
});

describe('compactResearch', () => {
  const answer = [
    'I must write a university report. DO THIS, IN ORDER ... (the prompt echoed back)',
    '## 1. Requirements', 'long line-by-line check '.repeat(50),
    '## 2. Verification of your material', 'CORRECT: x [1][2]', '### Verification conclusion', 'Two items are WRONG: the figure and the date. [3]',
    '## 3. Background', 'a lot of background '.repeat(50),
    '## 4. Compact fact sheet', '- [R1] Sawai is in Osaka.[4]', '- [R3] The accelerated test is 40°C/75% RH.[5][6]', '',
    'Citations:', '[1] Source one https://example.org/a', '[2] Source two https://example.org/b',
  ].join('\n');
  it('keeps the verdict and the fact sheet, and drops the echo, the long checks, the citation numbers and the source list', () => {
    const c = compactResearch(answer);
    expect(c).toContain('Two items are WRONG');
    expect(c).toContain('- [R1] Sawai is in Osaka.');
    expect(c).not.toContain('Osaka.[4]');
    expect(c).not.toContain('example.org');
    expect(c).not.toContain('line-by-line');
    expect(c).not.toContain('prompt echoed');
    expect(c).not.toContain('a lot of background');
    expect(c.length).toBeLessThan(answer.length / 3);
  });
  it('falls back to the answer without the echo when there is no fact sheet', () => {
    const c = compactResearch('echo\n## 1. Findings\nSome facts.[1]\n[1] Src https://x.org');
    expect(c).toBe('## 1. Findings\nSome facts.');
  });
});

describe('steps', () => {
  it('step 1 needs the request, step 2 needs context or a skip', () => {
    expect(stepDone(base, 1)).toBe(false);
    expect(stepDone({ ...base, requirements: 'r' }, 1)).toBe(true);
    expect(stepDone({ ...base, flow: {} }, 2)).toBe(false);
    expect(stepDone({ ...base, flow: { contextSkipped: true } }, 2)).toBe(true);
    expect(stepDone({ ...base, flow: { passed: [3, 5] } }, 3)).toBe(true);
    expect(stepDone({ ...base, flow: { passed: [3, 5] } }, 4)).toBe(false);
    expect(stepDone({ ...base, flow: { passed: [10] } }, 10)).toBe(false);
    expect(stepDone({ ...base, flow: { contextItems: [item({})] } }, 2)).toBe(true);
  });
  it('the writing step is done only when the assignment check judged this exact text', () => {
    const d: FlowDoc = { ...base, text: 'abc', assignmentCheck: { status: 'ready', text: 'abc' } };
    expect(stepDone(d, 6)).toBe(true);
    expect(stepDone({ ...d, text: 'abcd' }, 6)).toBe(false);
  });
  it('translation steps are done by skipping', () => {
    expect(stepDone({ ...base, flow: { skipTranslation: true } }, 8)).toBe(true);
    expect(stepDone({ ...base, flow: { skipTranslation: true } }, 9)).toBe(true);
    expect(stepDone(base, 9)).toBe(false);
  });
  it('the naturalize step is done when he passes it', () => {
    expect(stepDone({ ...base, flow: {} }, 7)).toBe(false);
    expect(stepDone({ ...base, flow: { naturalizeDone: true } }, 7)).toBe(true);
    expect(stepDone({ ...base, flow: {} }, 3)).toBe(false);
  });
  it('lands on the first step that is not done', () => {
    expect(firstOpenStep({ ...base, flow: {} })).toBe(1);
    expect(firstOpenStep({ ...base, requirements: 'r', flow: {} })).toBe(2);
    expect(firstOpenStep({ ...base, requirements: 'r', flow: { contextSkipped: true } })).toBe(3);
  });
  it('a submitted document opens on the last step, the feedback, and a bad stored step is clamped', () => {
    expect(currentStep({ ...base, flow: { submittedAt: 'now', step: 2 } })).toBe(11);
    expect(currentStep({ ...base, flow: { step: 99 } })).toBe(1);
    expect(currentStep({ ...base, flow: { step: 4 } })).toBe(4);
  });
  it('a step stored before the naturalize step existed means the same step one place later', () => {
    expect(currentStep({ ...base, flow: { step: 7 } })).toBe(8);
    expect(currentStep({ ...base, flow: { step: 9 } })).toBe(10);
    expect(currentStep({ ...base, flow: { step: 6 } })).toBe(6);
    expect(currentStep({ ...base, flow: { step: 7, v: 2 } })).toBe(7);
  });
});

describe('prompts', () => {
  const i = { title: '星野 report', request: '1) Summary\n2) Relate to your research', context: '[Gmail: notes]\nlecture facts', me: ME, due: 'Tue 17 Nov 17:00', budget: { unit: 'words' as const, min: 240, max: 290 } };
  it('the research prompt carries the request verbatim, the context and ME, and does not ask for the report', () => {
    const p = researchPrompt(i);
    expect(p).toContain('1) Summary\n2) Relate to your research');
    expect(p).toContain('lecture facts');
    expect(p).toContain(ME);
    expect(p).toContain('do not write the report');
    expect(p).not.toContain('—');
  });
  it('the draft prompt uses only the sheet, names every requirement and the length', () => {
    const p = draftPrompt({ ...i, research: 'verified fact' });
    expect(p).toContain('verified fact');
    expect(p).toContain('NEED:');
    expect(p).toContain('240 to 290 words');
    expect(p).toContain('CHECK:');
  });
  it('an empty sheet tells the model to ask for facts', () => {
    expect(draftPrompt({ ...i, context: '' })).toContain('(none yet');
  });
});

describe('ME.md', () => {
  const file = '# ME\n\nintro\n\n## The block\n\nME. Alex.\nSecond line.\n\n## Facts about the research\n\nz\n\n## Language rule for Japanese output\n\n**His instruction, 2026-11-16:** "keep it." Keep DFT.\n';
  it('extracts the block and the Japanese rule', () => {
    expect(meBlock(file)).toBe('ME. Alex.\nSecond line.');
    expect(meJaRule(file)).toBe('"keep it." Keep DFT.');
    expect(meJaRule('nothing')).toBe('');
  });
});

describe('decodeText', () => {
  const buf = (bytes: number[]) => new Uint8Array(bytes).buffer;
  it('reads UTF-16 with a BOM, UTF-8 with and without, and falls back to Shift-JIS', () => {
    expect(decodeText(buf([0xff, 0xfe, 0x42, 0x30, 0x41, 0x00]))).toBe('あA');
    expect(decodeText(buf([0xfe, 0xff, 0x30, 0x42]))).toBe('あ');
    expect(decodeText(buf([0xef, 0xbb, 0xbf, 0x41]))).toBe('A');
    expect(decodeText(new TextEncoder().encode('こんにちは').buffer as ArrayBuffer)).toBe('こんにちは');
    expect(decodeText(buf([0x82, 0xa0]))).toBe('あ');
  });
});

describe('the lecture-report workflow', () => {
  const i = { title: '星野 report', request: 'Lecture report. 各テーマを1000〜2000字程度にまとめること。 【講義内容】【考察】', context: '[Gmail: transcript]\nfacts', me: ME };
  it('reads the Japanese character range from the assignment text', () => {
    expect(jaBudgetOf({ requirements: i.request })).toEqual({ min: 1000, max: 2000 });
    expect(jaBudgetOf({ requirements: 'Write about it.' })).toBeUndefined();
  });
  it('a lecture in Japanese means the draft is in English for translation, sized to the character range', () => {
    const p = draftPrompt({ ...i, submitLang: submitLang({ lectureLanguage: 'ja' }), jaBudget: { min: 1000, max: 2000 } });
    expect(p).toContain('submitted in Japanese');
    expect(p).toContain('translates cleanly');
    expect(p).toMatch(/Length: about \d+ to \d+ words/);
    expect(p).toContain('1000 to 2000 characters');
    expect(submitLang({ lectureLanguage: 'en' })).toBeUndefined();
  });
  it('the lecture style carries the rules he gave: chronology, the lecturer, explained terms, long sentences', () => {
    const p = draftPrompt(i);
    for (const k of ['chronological order', 'Then the lecturer talked about', 'the lecturer', 'Explain every abbreviation', 'long, flowing sentences', 'No em dashes']) expect(p).toContain(k);
    expect(styleFor(undefined, i.request)).toBe(LECTURE_STYLE);
    expect(styleFor(undefined, 'Write a summary of the paper')).toBe(GENERAL_STYLE);
    expect(styleFor('Only this.', i.request)).toBe('Only this.');
  });
  it('his opinion notes go in the prompt, and an assignment that asks for an opinion without notes asks for them', () => {
    expect(draftPrompt({ ...i, opinion: 'It struck me that methods decide what we see.' })).toContain('methods decide what we see');
    expect(draftPrompt({ ...i, request: 'Write your own opinion (考察).' })).toContain('write NEED:');
    expect(draftPrompt({ ...i, request: 'Summarise.' })).not.toContain('MY OPINION NOTES');
  });
  it('the header defaults to the Japanese report header and can be emptied', () => {
    expect(headerFor(undefined, 'H')).toBe('H');
    expect(headerFor({ header: '' }, 'H')).toBe('');
  });
  it('takes his name and affiliation from ME.md, else from his newest document with both, else leaves them to fill in', () => {
    const blank = defaultHeader();
    expect(blank.split('\n').slice(2)).toEqual(['氏名：〇〇', '所属：〇〇']);
    const who = (h: string) => h.split('\n').slice(2).join('|');
    const old = { createdAt: '2030-01-01', facts: 'A lecture\n氏名：Old Name\n所属：Old Lab\nmore' };
    const used = { createdAt: '2030-02-01', flow: { header: '2030年2月1日 星野先生の講義レポート\n講義題目：X\n氏名：Alex Rivera\n所属：データ科学センター 森研究室' } };
    const newest = { createdAt: '2030-03-01', flow: { header: blank }, translationDraft: '氏名：only a name' };
    expect(who(defaultHeader('', [old, newest, used]))).toBe('氏名：Alex Rivera|所属：データ科学センター 森研究室');
    expect(who(defaultHeader('ME. Alex.', [old]))).toBe('氏名：Old Name|所属：Old Lab');
    expect(who(defaultHeader('## Header\n\n氏名：A B\n所属：C D\n', [used]))).toBe('氏名：A B|所属：C D');
  });
});

describe('own input at step 2 and the length gate at step 9', () => {
  const req = 'Report.\n\nRequirements checklist:\n1. What I learned in the class.\n2. What I thought from it.\n3. My impressions of the class.\n4. 1,000 characters or fewer IN TOTAL (1,000字以内).';
  it('finds the requirement lines that need something only he has', () => {
    expect(ownInputNeeds(req)).toEqual(['What I thought from it.', 'My impressions of the class.']);
    expect(ownInputNeeds('Summarise the paper.')).toEqual([]);
    expect(ownInputNeeds(undefined)).toEqual([]);
  });
  it('the context step stays open until each need has his own words', () => {
    const d: FlowDoc = { ...base, requirements: req, flow: { contextItems: [item({ id: 'a' })] } };
    expect(stepDone(d, 2)).toBe(false);
    expect(missingOwnInput(d)).toHaveLength(2);
    const items = [item({ id: 'a' }), ...ownInputNeeds(req).map((n, k) => item({ id: `o${k}`, source: 'paste', title: ownInputTitle(n), text: 'my words' }))];
    expect(stepDone({ ...d, flow: { contextItems: items } }, 2)).toBe(true);
    expect(stepDone({ ...d, flow: { contextItems: [], contextSkipped: true } }, 2)).toBe(true);
  });
  it('the draft prompt lists the needs and forbids inventing them', () => {
    const p = draftPrompt({ title: 't', request: req, context: '', me: ME, ownNeeds: ownInputNeeds(req) });
    expect(p).toContain('NEEDS FROM ME');
    expect(p).toContain('My impressions of the class.');
    expect(p).toContain('write NEED:');
  });
  it('step 9 is not done while the Japanese is over the limit', () => {
    const d: FlowDoc = { ...base, requirements: '全体で1,000字以内にまとめて', translationCheck: { status: 'ready', japanese: 'x' }, translationDraft: 'あ'.repeat(1022) };
    expect(stepDone(d, 9)).toBe(false);
    expect(stepDone({ ...d, translationDraft: 'あ'.repeat(955) }, 9)).toBe(true);
    expect(stepDone({ ...d, requirements: 'no limit named' , translationDraft: 'あ'.repeat(5000) }, 9)).toBe(true);
  });
});


describe('feedback step', () => {
  it('is the last step and does not move the submit button', () => {
    expect(LAST_STEP).toBe(11);
    expect(STEPS[10]?.key).toBe('feedback');
    expect(SUBMIT_STEP).toBe(10);
    expect(STEPS[SUBMIT_STEP - 1]?.key).toBe('submit');
  });
  it('is done by sending feedback or saying there is none, never by moving on', () => {
    expect(stepDone({ ...base, flow: {} }, 11)).toBe(false);
    expect(stepDone({ ...base, flow: { passed: [11] } }, 11)).toBe(false);
    expect(stepDone({ ...base, flow: { feedbackNone: true } }, 11)).toBe(true);
    expect(stepDone({ ...base, flow: { feedback: [{ id: 'a', at: 'x', step: 7, kind: 'idea', text: 't' }] } }, 11)).toBe(true);
  });
  it('a submitted document opens on the feedback step', () => {
    expect(currentStep({ ...base, flow: { submittedAt: '2026-11-24T05:00:00Z' } })).toBe(11);
  });
});

/**
 * Profiles: what differs between one kind of writing and another. A document points at a profile; the editor,
 * the counters and the reviewer read the profile and nothing else about the purpose.
 * The rules of `report-en` are ported from report-system/tools/suggest-ui/suggest.py (DEFAULT_RULES r1, r2, r4).
 */
export type Sev = 'info' | 'warn' | 'error';
export interface Rule { id: string; pattern: string; flags?: string; sev: Sev; msg: string }
export interface Budget { unit: 'words' | 'chars'; min?: number; max?: number }
export interface Profile { id: string; name: string; hint: string; lang: 'en' | 'ja' | 'any'; budget?: Budget; rules: Rule[]; /** Ask the reviewer to be thorough and to give a fix for every note. */ strict?: boolean; /** Style instructions the reviewer reads with the rules. */ reviewNotes?: string }

const NO_EM_DASH: Rule = { id: 'em-dash', pattern: '—', sev: 'warn', msg: 'Em dash (house style: no em dashes in prose).' };

export const PROFILES: Profile[] = [
  {
    id: 'report-en', name: 'Lecture report (English)', hint: 'Word budget, no decimals in percentages, no claims about what you did', lang: 'en',
    // No length here: every course sets its own, and a report without one was measured against an old report's 240 to 290 words.
    rules: [
      { id: 'r1', pattern: '\\d+\\.\\d+\\s?(%|percent)', flags: 'i', sev: 'error', msg: 'Decimal in a percentage (rule: no decimals in percentages).' },
      NO_EM_DASH,
      { id: 'r4', pattern: '\\bI (did|performed|ran|used|built|made)\\b', sev: 'warn', msg: 'A claim about what you did: only allowed if you confirmed it.' },
    ],
  },
  {
    id: 'summary-en', name: 'Meeting summary (English)', hint: 'Teacher voice: short sentences, reasons with because and so, no "we", no names, no filler', lang: 'en',
    strict: true,
    reviewNotes: 'Voice: a science teacher explaining to a bright class. One idea per sentence (12 to 22 words). Say what a thing does, in the order the reader meets it, and why, with "because" and "so". Flag definition chains ("X is a Y that Z, enabling W"), stacked appositions, trailing participle clauses, and sentences whose only verb is "is" when a real verb would explain better. Impersonal, no "we". Placeholders like {cite:key} and {ref:key} are references: never change or flag them. The fix must keep the facts, numbers and citations exactly and only change the wording.',
    budget: { unit: 'words', min: 1500, max: 2600 },
    rules: [
      NO_EM_DASH,
      { id: 'we', pattern: '\\b(we|our|ours|us)\\b', flags: 'i', sev: 'warn', msg: 'Authorial "we": write the subject (the model, the table, the comment).' },
      { id: 'conn', pattern: '\\b(Thus|However|Moreover|Furthermore|Additionally|Notably|Importantly|Interestingly)\\b', sev: 'warn', msg: 'Connective the summaries do not use: use so, because, but, or start a new sentence.' },
      { id: 'again', pattern: '\\b(in other words|put differently|that is to say|in short)\\b', flags: 'i', sev: 'warn', msg: 'A second wording of the same point: keep the better one.' },
      { id: 'hedge', pattern: '\\b(perhaps|presumably|arguably|it seems|strictly speaking)\\b', flags: 'i', sev: 'warn', msg: 'Hedge that shows deliberation: state what is known.' },
      { id: 'filler', pattern: '\\b(key|crucial|pivotal|notable|remarkable|robust|seamless|comprehensive|promising|significant|powerful|interesting)\\b', flags: 'i', sev: 'info', msg: 'Adjective of importance: show the consequence instead.' },
      { id: 'mood', pattern: '\\b(heated|agreed|objected|mentioned)\\b', flags: 'i', sev: 'warn', msg: 'Mood or reporting verb: state the comment and its outcome, no names, no mood.' },
      { id: 'names', pattern: '\\b(Prof\\.?|Professor|John|sensei)\\b', sev: 'error', msg: 'No names of people in the summary.' },
      { id: 'part', pattern: ',\\s+(enabling|allowing|making|providing|ensuring)\\b', sev: 'info', msg: 'Trailing participle clause: make it its own sentence with because or so.' },
    ],
  },
  { id: 'email', name: 'Email', hint: 'No em dashes; the register is set when the reviewer reads it', lang: 'any', rules: [NO_EM_DASH] },
  { id: 'free', name: 'Free writing', hint: 'No rules, just the counters', lang: 'any', rules: [] },
];

/** The professor's surname, read from ME.md ("… (Name laboratory)"), joins the names a meeting summary must not hold. */
export function withLab(p: Profile, me = ''): Profile {
  const lab = /\(([A-Z][A-Za-z-]+) (?:lab|laboratory|group)\)/.exec(me)?.[1];
  return lab && p.rules.some((r) => r.id === 'names') ? { ...p, rules: p.rules.map((r) => (r.id === 'names' ? { ...r, pattern: r.pattern.replace('\\b(', `\\b(${lab}|`) } : r)) } : p;
}

export const profileById = (id: string): Profile => PROFILES.find((p) => p.id === id) ?? (PROFILES[PROFILES.length - 1] as Profile);

export interface Hit { rule: string; sev: Sev; msg: string; match: string; index: number }
export interface Lint { words: number; chars: number; budget?: Budget; over: boolean; under: boolean; hits: Hit[] }

export function countWords(text: string): number {
  return (text.match(/[A-Za-z0-9][A-Za-z0-9'’-]*/g) ?? []).length;
}
export const countChars = (text: string): number => Array.from(text.replace(/\s+/g, '')).length;

export function lintText(text: string, profile: Profile, budget: Budget | undefined = profile.budget): Lint {
  const words = countWords(text);
  const chars = countChars(text);
  const hits: Hit[] = [];
  for (const r of profile.rules) {
    const re = new RegExp(r.pattern, `${r.flags ?? ''}g`);
    for (const m of text.matchAll(re)) hits.push({ rule: r.id, sev: r.sev, msg: r.msg, match: m[0], index: m.index ?? 0 });
  }
  hits.sort((a, b) => a.index - b.index);
  const n = budget?.unit === 'chars' ? chars : words;
  return {
    words, chars, ...(budget ? { budget } : {}), hits,
    over: !!budget?.max && n > budget.max,
    under: !!budget?.min && text.trim() !== '' && n < budget.min,
  };
}

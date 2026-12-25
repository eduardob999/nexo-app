import type { LogEvent, TaskType } from './model';

/** Says that something else was done too. Without it, a chore named in a comment is only talked about. */
const TOO = /\b(also|too|as well|plus|including|and then|tambi[eé]n|adem[aá]s|igual|incluyendo|incluso)\b/i;
/** The words each chore goes by in a comment, in English and Spanish, by the ids of the catalogue. */
const WORDS: Record<string, RegExp> = {
  aspirar: /vacuum|hoover|aspir[aéo]/i,
  basura: /trash|rubbish|garbage|basura/i,
  bento: /bento|(?:prepared|packed|made|prepar\S*|hice)\b.{0,20}\b(?:lunch|almuerzo)/i,
  cena: /(?:made|cooked|prepared|hice|prepar\S*|cocin\S*)\b.{0,15}\b(?:dinner|cena)/i,
  desayuno: /(?:made|cooked|prepared|hice|prepar\S*)\b.{0,15}\b(?:breakfast|desayuno)/i,
  doblar: /fold|dobl[aéo]/i,
  guindar: /h[au]ng\b.{0,20}\b(?:clothes|laundry)|guind[aéo]|tend[ií]/i,
  mercado: /shopping|groceries|supermarket|mercado|compras/i,
  ordenar: /tid(?:y|ied)|orden[eé]/i,
  poceta: /toilet|poceta/i,
  polvo: /dust(?:ed|ing)?\b|polvo/i,
  recoger: /dish\s?rack|dishes rack|put away the dishes|recog\S* los platos/i,
  ropa: /(?:did|washed|started) (?:the )?(?:laundry|clothes)|lav[eé] (?:la )?ropa/i,
  sabanas: /(?:washed|changed) the sheets|lav[eé] las s[aá]banas/i,
  lavamanos: /bathroom sink|lavamanos/i,
  panos: /towels|cloths|pa[ñn]os/i,
};
const DISHES = /(?:washed|did|lav[eé])\b.{0,12}\b(?:dishes|platos)/i;
const COMMON = new Set(['clean', 'deep', 'wash', 'make', 'the', 'and', 'put', 'back', 'for', 'made', 'limpiar', 'hacer', 'lavar', 'una']);
const words = (s: string): string[] => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').split(/[^a-z0-9]+/).filter((w) => w.length > 2 && !COMMON.has(w));

/** A chore he added himself is known by its name: every telling word of it has to be there. */
function named(note: string, task: TaskType): boolean {
  const said = new Set(words(note));
  return [task.names.en, task.names.es].some((n) => { const w = words(n ?? ''); return w.length > 0 && w.every((x) => said.has(x)); });
}

/** `now` is when the chore with the comment was done, so what he writes a day later is held against that evening. Chores a comment says were done as well, to be offered and never logged by themselves. At most three. */
export function alsoDone(note: string | undefined, tasks: readonly TaskType[], current: string, log: readonly LogEvent[], me: string, now: number): TaskType[] {
  if (!note || !TOO.test(note)) return [];
  const just = new Set(log.filter((e) => e.uid === me && e.kind === 'done' && Math.abs(now - e.at) < 4 * 3_600_000).map((e) => e.taskId));
  return tasks.filter((x) => x.active && x.id !== current && !just.has(x.id)
    && ((WORDS[x.id]?.test(note) ?? false) || (x.id.startsWith('platos') && DISHES.test(note)) || named(note, x))).slice(0, 3);
}

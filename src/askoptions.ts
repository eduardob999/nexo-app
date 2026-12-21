import type { Card } from './types';

/**
 * Options Nexo attached to a question (`askOptions`), shown as buttons under it. His words, card nmxxc3m2qpqn: "the
 * option selection features from Claude chat, there's multiple choice answers and single choice with implemented
 * buttons". Pure, so the choices and the text they send are tested on their own.
 */

export interface AskChoices { mode: 'single' | 'multi'; options: string[] }

/** The options to show, or null: no ask, no usable options, or he has already spoken since the question. */
export function askChoices(card: Card): AskChoices | null {
  const a = card.askOptions;
  if (!card.ask || !a || !Array.isArray(a.options)) return null;
  if (card.last?.by === 'eduardo') return null;
  const seen = new Set<string>();
  const options: string[] = [];
  for (const o of a.options) {
    const t = typeof o === 'string' ? o.trim() : '';
    if (t && !seen.has(t)) { seen.add(t); options.push(t); }
  }
  if (options.length < 2) return null;
  return { mode: a.mode === 'multi' ? 'multi' : 'single', options };
}

/** One tap on a chip: add it, or take it off when it is already chosen. */
export function toggleChoice(selected: readonly string[], option: string): string[] {
  return selected.includes(option) ? selected.filter((s) => s !== option) : [...selected, option];
}

/** The reply a multiple choice sends: the chosen options in the order they are listed, joined by ", ". */
export function choiceText(options: readonly string[], selected: readonly string[]): string {
  return options.filter((o) => selected.includes(o)).join(', ');
}

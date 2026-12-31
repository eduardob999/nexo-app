import { diffWords, type Hunk } from './modules/fude/diff';
import { listItems } from './modules/fude/edits';
import { newestFirst } from './draftorder';
import type { OutboxInfo } from './outbox';
import { storeDraft, storedDraft } from './persist';
import type { Draft } from './types';

/** How long a pressed Send counts as asked. */
export const SEND_VALID_MS = 6 * 3600_000;
export const sendAsked = (d: Draft, now = Date.now()): boolean => !!d.sendRequestedAt && now - Date.parse(d.sendRequestedAt) < SEND_VALID_MS;

/** Everything that goes out when he presses Send. The second tap counts only for the mail the first one was for. */
export const sendKey = (d: Draft): string => JSON.stringify([d.text ?? '', d.subject ?? '', d.to ?? [], d.cc ?? [], d.bcc ?? [], (d.attachments ?? []).map((f) => f.id)]);

export interface DraftGroups { ready: Draft[]; needs: Draft[]; waiting: Draft[]; sent: Draft[] }

/** Milliseconds of a stored time, or `none` when it is missing or cannot be read. Stamps come both as Z and as +09:00, so they are never compared as text. */
const ms = (s: string | null | undefined, none: number): number => { const n = Date.parse(s ?? ''); return Number.isNaN(n) ? none : n; };

export interface SendBy { at: number; text: string; late: boolean }
/** By when a draft has to go out, from the date of the card it belongs to. A day with no hour runs to its end. */
export function sendBy(due: string | null | undefined, now = Date.now()): SendBy | null {
  if (typeof due !== 'string') return null;
  const whole = due.length <= 10;
  const at = ms(whole ? `${due}T23:59:59` : due, NaN);
  if (Number.isNaN(at)) return null;
  const d = new Date(at);
  const n = new Date(now);
  const days = Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime() - new Date(n.getFullYear(), n.getMonth(), n.getDate()).getTime()) / 86_400_000);
  const day = days === 0 ? 'today' : d.toLocaleDateString('en-GB', { weekday: 'short', ...(days > 0 && days < 7 ? {} : { day: 'numeric', month: 'short' }) }).replace(',', '');
  return { at, late: at < now, text: `Send by ${day}${whole ? '' : ` ${d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`}` };
}

/** Two lists of drafts as one. A draft that is in both, while it changes from waiting to sent, is taken from the first. */
export function mergeDrafts(first: Draft[], more: Draft[]): Draft[] {
  if (!more.length) return first;
  const have = new Set(first.map((d) => d.id));
  return [...first, ...more.filter((d) => !have.has(d.id))];
}

/** Whose move it is: ready to go, missing something only he has, or with Nexo. The ones with a day to send by come first, soonest first, then the newest; sent ones by when. */
export function groupDrafts(drafts: Draft[], now = Date.now(), dueOf: (d: Draft) => number | undefined = () => undefined): DraftGroups {
  const g: DraftGroups = { ready: [], needs: [], waiting: [], sent: [] };
  for (const d of newestFirst(drafts.filter((x) => x.status !== 'sent'))) {
    if (d.status === 'needs-info') (d.answeredAt ? g.waiting : g.needs).push(d);
    else (d.revise?.at || sendAsked(d, now) ? g.waiting : g.ready).push(d);
  }
  const by = new Map(drafts.map((d) => [d.id, dueOf(d) ?? Number.MAX_SAFE_INTEGER]));
  for (const list of [g.ready, g.needs]) list.sort((a, b) => (by.get(a.id) as number) - (by.get(b.id) as number));
  g.sent = drafts.filter((d) => d.status === 'sent').sort((a, b) => ms(b.sentAt, 0) - ms(a.sentAt, 0));
  return g;
}

/** The height to cut a text at, or undefined to show it whole. A text that runs over by a few lines is not worth a button. */
export const foldAt = (height: number, lines: number, line: number): number | undefined => (height > (lines + 6) * line ? lines * line : undefined);

const CJK = /[\u3040-\u30ff\u3400-\u9fff]/;
/** Japanese has no spaces, so whole paragraphs would count as one changed word. Its words come from the browser. */
function jaWords(s: string): string[] {
  try { return [...new Intl.Segmenter('ja', { granularity: 'word' }).segment(s)].map((x) => x.segment); } catch { return [...s]; }
}
export function draftDiff(before: string, after: string): Hunk[] {
  return CJK.test(before + after) ? diffWords(before, after, jaWords) : diffWords(before, after);
}

export interface LastChange { before: string; asked?: string | undefined; at?: string | undefined }
/** What the text was before Nexo's last revision and what he had asked for. Null when he has rewritten it himself since. */
export function lastChange(d: Draft): LastChange | null {
  const r = Array.isArray(d.revisions) ? d.revisions[d.revisions.length - 1] : undefined;
  if (!r || typeof r.previous !== 'string' || !r.previous || r.previous === d.text) return null;
  if (d.editedAt && Date.parse(d.editedAt) > Date.parse(r.revisedAt ?? d.revisedAt ?? '')) return null;
  return { before: r.previous, asked: r.instruction, at: r.revisedAt };
}

/** Changes offered as one tap. */
export const USUAL_ASKS = ['Shorter', 'More polite', 'Simpler words', 'Warmer'];
const MAX_ASK = 48;
/** His own recent wordings first, then the usual ones. A long or many-part list is about one mail and is not offered again. */
export function quickAsks(recent: readonly string[]): string[] {
  const seen = new Set<string>();
  return [...recent.slice(0, 4), ...USUAL_ASKS].filter((a) => { const k = a.toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; });
}
export function rememberAsk(recent: readonly string[], list: string): string[] {
  const items = listItems(list);
  const one = (items[0] ?? '').trim();
  if (items.length !== 1 || !one || one.length > MAX_ASK || USUAL_ASKS.some((u) => u.toLowerCase() === one.toLowerCase())) return [...recent];
  return [one, ...recent.filter((r) => r.toLowerCase() !== one.toLowerCase())].slice(0, 6);
}
const KEY = 'nexo-draft-asks';
export function loadAsks(): string[] {
  try { const v: unknown = JSON.parse(window.localStorage.getItem(KEY) ?? '[]'); return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []; } catch { return []; }
}
export function keepAsk(list: string): void {
  try { window.localStorage.setItem(KEY, JSON.stringify(rememberAsk(loadAsks(), list))); } catch { /* storage blocked */ }
}

/** The boxes of one draft, as kept on this device until they are sent. `base` is the text his edit started from. */
export const boxKey = { answer: (id: string) => `answer-${id}`, edit: (id: string) => `edit-${id}`, base: (id: string) => `editbase-${id}`, revise: (id: string) => `revise-${id}`, changes: (id: string) => `changes-${id}`, saved: (id: string) => `saved-${id}`, to: (id: string) => `to-${id}` };
export const forget = (id: string): void => { for (const k of Object.values(boxKey)) storeDraft(k(id), ''); };
/** Words of his are waiting in one of its boxes. */
export const hasUnsent = (id: string): boolean => Object.entries(boxKey).some(([k, key]) => k !== 'base' && k !== 'saved' && storedDraft(key(id), '').trim() !== '');

/** Which draft is open. `picked` is what he chose, null when he closed it and undefined before he chose: then the only one there is opens. One that is gone leaves the list closed. With the message `beside` the list there is always one. */
export function openDraft(list: readonly Draft[], picked: string | null | undefined, beside = false): string | null {
  if (typeof picked === 'string' && list.some((d) => d.id === picked)) return picked;
  return beside || (picked === undefined && list.length === 1) ? list[0]?.id ?? null : null;
}

/** How a mail begins, for one line of a list: the greeting and the name above it say nothing there. */
export function gist(text: string | undefined): string {
  const lines = (text ?? '').split('\n').map((l) => l.trim()).filter(Boolean);
  let from = 0;
  while (from < lines.length - 1 && from < 4 && (lines[from] as string).length <= 40 && !/[.。!！?？]$/.test(lines[from] as string)) from += 1;
  return lines.slice(from).join(' ').slice(0, 160);
}

/** The newer text of Nexo's that his edit replaced unseen, while it still says something the draft does not. */
export function replacedText(d: Draft): string | null {
  const r = d.replaced;
  if (!r || typeof r.text !== 'string' || !r.text.trim() || r.text.trim() === (d.text ?? '').trim()) return null;
  if (ms(d.revisedAt, 0) > ms(r.at, 0)) return null;                      // Nexo has written it again since
  return storedDraft(`seen-replaced-${d.id}`, '') === r.at ? null : r.text;
}
export const dropReplaced = (d: Draft): void => storeDraft(`seen-replaced-${d.id}`, d.replaced?.at ?? '');

/** The edit he saved last is kept here until his next act on the draft, because one that is refused is gone from the draft. */
export const keepSaved = (id: string, text: string, now = Date.now()): void => storeDraft(boxKey.saved(id), JSON.stringify({ text, at: now }));
/** That edit, when the PC says it did not take it. */
export function refusedEdit(d: Draft, failed: OutboxInfo['failed']): string | null {
  let kept: { text?: unknown; at?: unknown };
  try { kept = JSON.parse(storedDraft(boxKey.saved(d.id), '') || '{}') as typeof kept; } catch { return null; }
  if (typeof kept.text !== 'string' || typeof kept.at !== 'number' || kept.text.trim() === (d.text ?? '').trim()) return null;
  const at = kept.at - 60_000;                                            // the two clocks may differ a little
  return (failed ?? []).some((f) => f.kind === 'draft' && ms(f.at, 0) >= at && (f.draftId ? f.draftId === d.id : (f.cardId ?? '') === (d.linkedNote ?? ''))) ? kept.text : null;
}

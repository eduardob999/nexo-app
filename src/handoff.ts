import type { Draft } from './types';

/** A draft he sends himself, handed to his own mail app with everything in place. Nothing here sends. */

const ADDR = /[^\s<>,;"'()]+@[^\s<>,;"'()]+\.[^\s<>,;"'()]+/;
const addresses = (l?: string[]): string[] => (l ?? []).map((t) => ADDR.exec(t)?.[0] ?? '').filter(Boolean);
/** Windows cuts or refuses a longer address. A phone takes far more. */
export const MAX_LINK = 1900;

export interface MailLink { href: string; /** The text did not fit and has to be pasted. */ paste: boolean }

/** Null when the draft has no mail address. `limit` is Infinity where the length does not matter. */
export function mailLink(d: Draft, limit: number = MAX_LINK): MailLink | null {
  const to = addresses(d.to);
  if (!to.length) return null;
  const enc = (l: string[]) => l.map((a) => encodeURIComponent(a).replace(/%40/g, '@')).join(',');
  const cc = addresses(d.cc), bcc = addresses(d.bcc);
  const head = [cc.length ? `cc=${enc(cc)}` : '', bcc.length ? `bcc=${enc(bcc)}` : '', d.subject ? `subject=${encodeURIComponent(d.subject)}` : ''].filter(Boolean);
  const make = (parts: string[]) => `mailto:${enc(to)}${parts.length ? `?${parts.join('&')}` : ''}`;
  const full = make([...head, `body=${encodeURIComponent((d.text ?? '').replace(/\r?\n/g, '\r\n'))}`]);
  return full.length <= limit ? { href: full, paste: false } : { href: make(head), paste: true };
}

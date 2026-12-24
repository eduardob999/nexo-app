import type { Card, Entry } from './types';

/**
 * Links, mail addresses and phone numbers found in a card, each made into something to tap. His words on
 * nmxnv6fs46nk: "there are some details that could be added like urls and clickable mails or phone numbers etc,
 * most of that info should also be visible from the menu when clicking a card without having to open it".
 */
export interface Contact { kind: 'url' | 'mail' | 'tel'; text: string; href: string }

const URL_RE = /\[([^\]\n]{1,200})\]\((https:\/\/[^\s)<>"']+)\)|(https:\/\/[^\s<>"')\]）」]+)/g;
const MAIL_RE = /(?<![\w.+-])[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}(?![\w-])/g;
// Japanese numbers with separators (075-123-4567, 090-1234-5678, 0774(38)1234, +81 75 123 4567). Separators are
// required, so a date (2026-12-15) or a postal code (611-0011) never reads as a phone number.
const TEL_RE = /(?<![\d\w+-])(?:\+81[-\s]?\d{1,4}|0\d{1,4})[-\s(（]\d{1,4}[-\s)）]\d{3,4}(?![\d-])/g;

/** The number as a tel: link: digits and a leading plus only. */
export function telHref(raw: string): string {
  const d = raw.replace(/[^\d+]/g, '');
  return `tel:${d}`;
}

const digits = (s: string) => s.replace(/\D/g, '').length;

/** What a run of text carries, in the order found. Markdown links keep their label. */
export function contactsIn(text: string): Contact[] {
  const out: Contact[] = [];
  const t = text ?? '';
  for (const m of t.matchAll(URL_RE)) {
    if (m[2]) out.push({ kind: 'url', text: m[1] ?? m[2], href: m[2] });
    else { const u = (m[3] ?? '').replace(/[.,;:!?。、]+$/, ''); if (u) out.push({ kind: 'url', text: u, href: u }); }
  }
  // Mail and phone are looked for outside the links, so an address inside a URL is not offered twice.
  const bare = t.replace(URL_RE, ' ');
  for (const m of bare.matchAll(MAIL_RE)) out.push({ kind: 'mail', text: m[0], href: `mailto:${m[0]}` });
  for (const m of bare.replace(MAIL_RE, ' ').matchAll(TEL_RE)) {
    const n = digits(m[0]);
    if (n >= 10 && n <= 13) out.push({ kind: 'tel', text: m[0].trim(), href: telHref(m[0]) });
  }
  return out;
}

/** Room for a link's label on a phone, in characters. */
const LABEL = 30;

/** A short label for a link chip: what it is where the address says so, else the host and as much of the path as fits. */
export function shortUrl(c: Contact): string {
  if (c.kind !== 'url' || c.text !== c.href) return c.text;
  try {
    const u = new URL(c.href);
    const host = u.hostname.replace(/^www\./, '');
    if (host === 'drive.google.com') return u.pathname.includes('/folders/') ? 'Drive folder' : 'Drive file';
    if (host === 'docs.google.com') return u.pathname.startsWith('/spreadsheets') ? 'Google sheet' : u.pathname.startsWith('/forms') ? 'Google form' : 'Google document';
    const path = u.pathname.length > 1 ? u.pathname : '';
    if (/^\/nexo-app\//.test(path)) return 'Open in Nexo';
    const room = Math.max(0, LABEL - host.length);
    return `${host}${path.length <= room ? path : room > 6 ? `${path.slice(0, room)}…` : '/…'}`;
  } catch { return c.text; }
}

/** The labels of several chips together: a file on the card by its name, and links that would read the same are numbered. */
export function chipLabels(items: Contact[], files: readonly { driveId?: string; name?: string }[] = []): string[] {
  const base = items.map((c) => {
    if (c.kind !== 'url') return c.text;
    const file = files.find((f) => f.driveId && f.name && c.href.includes(f.driveId));
    return c.text === c.href && file?.name ? file.name : shortUrl(c);
  });
  const nth = new Map<string, number>();
  return base.map((b) => {
    if (base.filter((x) => x === b).length < 2) return b;
    nth.set(b, (nth.get(b) ?? 0) + 1);
    return `${b} ${nth.get(b)}`;
  });
}

/**
 * Everything on a card worth a tap, without duplicates: title, place, the question, the newest line, the trip's notes
 * and map link, and, when the thread is open, every entry from the newest back. The Maps link for the place is drawn by the pin already.
 */
export function cardContacts(card: Card, entries: Entry[] = []): Contact[] {
  const texts: string[] = [card.title ?? '', card.place ?? '', card.ask ?? '', card.last?.text ?? '', ...(card.plan?.know ?? []), card.plan?.maps ?? '', ...((card as { contacts?: string[] }).contacts ?? [])];
  for (const e of [...entries].reverse()) texts.push(e.text ?? '');
  const seen = new Set<string>();
  const out: Contact[] = [];
  for (const t of texts) for (const c of contactsIn(t)) {
    const k = c.kind === 'tel' ? c.href : c.href.toLowerCase();
    // a link to the app he is already in leads nowhere new
    if (seen.has(k) || /\/nexo-app\/?$/.test(k)) continue;
    seen.add(k); out.push(c);
  }
  // Mail addresses are mostly his own and the sender's, so they come after what there is to open or call.
  return [...out.filter((c) => c.kind !== 'mail'), ...out.filter((c) => c.kind === 'mail')];
}

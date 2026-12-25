export type Segment = { kind: 'text'; text: string } | { kind: 'link'; text: string; href: string };

/**
 * Splits text into plain runs and links. Two forms become links, as in the old board: a bare https address and
 * a markdown link [label](https://address). Only https: text that comes from mail or a page nobody here wrote
 * must not be able to carry a javascript: or http: address.
 */
export function linkify(text: string): Segment[] {
  const out: Segment[] = [];
  const re = /\[([^\]\n]{1,200})\]\((https:\/\/[^\s)<>"']+)\)|(https:\/\/[^\s<>"')\]]+)/g;
  let at = 0;
  for (let m = re.exec(text); m; m = re.exec(text)) {
    if (m.index > at) out.push({ kind: 'text', text: text.slice(at, m.index) });
    if (m[2]) out.push({ kind: 'link', text: m[1] ?? '', href: m[2] });
    else {
      // A trailing full stop or comma belongs to the sentence, not the address.
      const url = (m[3] ?? '').replace(/[.,;:!?]+$/, '');
      out.push({ kind: 'link', text: url, href: url });
      if (url.length < (m[3] ?? '').length) out.push({ kind: 'text', text: (m[3] ?? '').slice(url.length) });
    }
    at = m.index + m[0].length;
  }
  if (at < text.length) out.push({ kind: 'text', text: text.slice(at) });
  return out;
}

/** One line of a message for a list, where nothing can be tapped: a link is its label, a bare address its site, and the marks for bold are gone. */
export function oneLine(text: string): string {
  // The list's copy is cut at 240 characters, sometimes inside a link.
  return linkify(text.replace(/\[([^\]\n]{1,200})\]\((?:https?:[^\s)]*)?$/, '$1')).map((s) => {
    if (s.kind === 'text') return s.text.replace(/\*\*([^*\n]+)\*\*/g, '$1').replace(/`([^`\n]+)`/g, '$1');
    if (s.text !== s.href) return s.text;
    try { return new URL(s.href).hostname.replace(/^www\./, ''); } catch { return s.text; }
  }).join('').replace(/\s+/g, ' ').trim();
}

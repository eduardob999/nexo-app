/** What a tap adds to a message he is writing. A tap may add to his words, never replace them. */

/** A quick reply under text he has typed goes on its own line. A second chip replaces the first when only a chip is there. */
export function withChip(text: string, chip: string, chips: readonly string[] = []): string {
  const t = text.trimEnd();
  return !t.trim() || t === chip || chips.includes(t) ? chip : `${t}\n${chip}`;
}

/** The clipboard joined to what is in the box when it answers, which may be more than when he pressed Paste. */
export async function pasteOnto(read: Promise<{ files: File[]; text: string }>, current: () => string, sep = '\n'): Promise<{ files: File[]; text: string | null }> {
  const { files, text } = await read;
  if (files.length > 0 || !text) return { files, text: null };
  const now = current();
  return { files, text: now ? `${now}${sep}${text}` : text };
}

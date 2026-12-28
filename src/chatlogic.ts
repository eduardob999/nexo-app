export type ChatStatus = 'new' | 'working' | 'done' | 'error';

export interface ChatFile { name: string; type: string; data: string }

export interface ChatMsg {
  id: string;
  by: 'you' | 'nexo';
  text: string;
  ts: string;
  status?: ChatStatus;
  route?: 'answer' | 'act' | 'call';
  did?: string[];
  files?: ChatFile[];
  /** What Nexo is doing right now, on the message it is working on. */
  note?: string;
}

/** Oldest first, newest at the bottom. Messages with the same time keep their id order so the list does not shuffle. */
export function sortChat(msgs: ChatMsg[]): ChatMsg[] {
  return [...msgs].sort((a, b) => {
    const t = Date.parse(a.ts) - Date.parse(b.ts);
    if (Number.isNaN(t) || t === 0) return a.id.localeCompare(b.id, undefined, { numeric: true });
    return t;
  });
}

/** What the typing area should show, decided from his latest message. */
export function chatState(msgs: ChatMsg[]): 'thinking' | 'error' | 'idle' {
  for (let i = msgs.length - 1; i >= 0; i -= 1) {
    const m = msgs[i] as ChatMsg;
    if (m.by !== 'you') continue;
    if (m.status === 'new' || m.status === 'working') return 'thinking';
    if (m.status === 'error') return 'error';
    return 'idle';
  }
  return 'idle';
}

/** A message is one Firestore document, which holds about 1 MB, so its attachments must fit together. */
export const CHAT_FILES_LIMIT = 950_000;
export function filesFit(files: ChatFile[]): boolean {
  return files.reduce((n, f) => n + f.data.length + f.name.length, 0) <= CHAT_FILES_LIMIT;
}

/** What Nexo says it is doing for the message still in progress, if anything. */
export function chatNote(msgs: ChatMsg[]): string {
  return [...msgs].reverse().find((m) => m.by === 'you' && m.status === 'working')?.note ?? '';
}

/** The text to send, or null when there is nothing worth sending. */
export function outgoing(text: string): string | null {
  const t = text.trim();
  return t ? t : null;
}

export const CHAT_SUGGESTIONS = ['What is left today?', 'Add a task: ', 'When do I need to leave tomorrow?'] as const;

/**
 * The files a paste or a drop brought: `files`, or the file items where a browser only fills those. Text copied from a
 * document often carries a picture of itself, so pictures beside plain text are left alone and the text is pasted.
 */
export function incomingFiles(data: Pick<DataTransfer, 'files' | 'items' | 'getData'> | null | undefined): File[] {
  if (!data) return [];
  let files = Array.from(data.files ?? []);
  if (files.length === 0) files = Array.from(data.items ?? []).filter((i) => i.kind === 'file').map((i) => i.getAsFile()).filter((f): f is File => !!f);
  if (files.every((f) => f.type.startsWith('image/')) && data.getData('text/plain').trim()) return [];
  return files;
}

/** How close to the end still counts as reading the newest message. */
export const NEAR_END_PX = 80;
export const nearEnd = (scrollY: number, viewport: number, height: number): boolean => height - scrollY - viewport <= NEAR_END_PX;

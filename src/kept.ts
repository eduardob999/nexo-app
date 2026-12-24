/**
 * Waits for a save without waiting for ever. With no signal the server never answers, yet the write is already kept on this
 * phone and goes out by itself, so a screen that waited would stay on "sending" and invite a second press that sends it twice.
 * Gives true when the server has it, false when it is only on the phone so far. A refusal while waiting is thrown as usual.
 */
export async function kept(save: Promise<unknown>, ms = navigator.onLine ? 3000 : 0): Promise<boolean> {
  let left = false;
  save.catch((e: unknown) => { if (left) console.error('[kept] Refused after the screen moved on.', e); });
  let timer: ReturnType<typeof setTimeout> | undefined;
  const wait = new Promise<false>((ok) => { timer = setTimeout(() => { left = true; ok(false); }, ms); });
  try { return await Promise.race([save.then(() => true), wait]); } finally { clearTimeout(timer); }
}

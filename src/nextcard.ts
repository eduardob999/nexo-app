/** The card after this one in his queue, so he goes from one to the next without passing by Today. */

/**
 * `order` is the queue as it stood when he left Today: a card he has just answered goes to Nexo and leaves the queue, and its place is
 * still needed. `live` is what needs him now. After the last one it starts again from the top. Pure.
 */
export function nextInQueue(order: readonly string[], current: string, live: readonly string[]): string | null {
  const at = order.indexOf(current);
  if (at < 0) return null;
  const on = new Set(live);
  const round = [...order.slice(at + 1), ...order.slice(0, at)];
  return round.find((id) => on.has(id)) ?? live.find((id) => id !== current) ?? null;
}

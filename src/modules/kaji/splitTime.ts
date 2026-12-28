/** Shares `total` whole minutes by weight, at least one each, always adding up to the total. */
export function splitTime(total: number, weights: number[]): number[] {
  const n = weights.length;
  if (!n) return [];
  const free = Math.max(0, Math.round(total) - n);
  const sum = weights.reduce((a, w) => a + Math.max(0, w), 0);
  const exact = weights.map((w) => (sum ? (free * Math.max(0, w)) / sum : free / n));
  const out = exact.map(Math.floor);
  let left = free - out.reduce((a, b) => a + b, 0);
  const byRest = exact.map((x, i) => ({ i, rest: x - out[i]! })).sort((a, b) => b.rest - a.rest);
  for (const { i } of byRest) { if (left <= 0) break; out[i]! += 1; left -= 1; }
  return out.map((m) => m + 1);
}

/** One share set by hand; the others keep their proportions in what is left. */
export function setShare(shares: number[], index: number, minutes: number): number[] {
  const total = shares.reduce((a, b) => a + b, 0);
  const rest = shares.filter((_, i) => i !== index);
  if (!rest.length) return shares;
  const mine = Math.min(Math.max(1, Math.round(minutes)), total - rest.length);
  const others = splitTime(total - mine, rest);
  return shares.map((_, i) => (i === index ? mine : others.shift()!));
}

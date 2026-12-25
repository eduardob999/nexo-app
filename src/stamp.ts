/**
 * When a message was written. The weekday alone is enough for the last six days; an older one carries its date, because
 * "Thu 14:40" from a month ago reads as yesterday.
 */
export function stamp(ts: string, now: Date = new Date()): string {
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return '';
  const time = d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false });
  const midnight = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const days = Math.round((midnight(now) - midnight(d)) / 86_400_000);
  if (days === 0) return `Today ${time}`;
  const near = days > 0 && days < 7;
  const day = d.toLocaleDateString('en-GB', { weekday: 'short', ...(near ? {} : { day: 'numeric', month: 'short', ...(d.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }) }) });
  return `${day.replace(',', '')} ${time}`;
}

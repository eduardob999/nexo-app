import { fortnight } from './insight';
import type { StudySummaries } from './plan';

/** The last 14 days beside the Study title on Today. Loaded after the first paint; the title line keeps its height without it. */
export function StudyStrip({ docs, now }: { docs: StudySummaries; now: number }) {
  const s = fortnight(docs, now);
  return s ? <span className="study-strip" role="img" aria-label={`Used on ${s.used} of the last 14 days`}>{s.levels.map((l, i) => <i key={i} data-l={l} />)}</span> : null;
}

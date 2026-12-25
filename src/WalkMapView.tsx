import { useMemo, useState } from 'react';
import { decodePath, walkMap } from './walkMap';

/** The walk between a station (hollow mark) and the place (filled mark). A tap opens it in Google Maps. */
export function WalkMapView({ path, href }: { path: string; href?: string | undefined }) {
  const [off, setOff] = useState(false);
  const m = useMemo(() => walkMap(decodePath(path), 340, 200), [path]);
  if (!m || off) return null;
  const pic = (
    <svg viewBox={`0 0 ${m.w} ${m.h}`} role="img" aria-label="Map of the walk">
      <g className="wm-tiles">{m.tiles.map((t) => <image key={t.url} href={t.url} x={t.x} y={t.y} width="256.5" height="256.5" onError={() => setOff(true)} />)}</g>
      <polyline points={m.line} className="wm-edge" />
      <polyline points={m.line} className="wm-line" />
      <circle cx={m.from[0]} cy={m.from[1]} r="6.5" className="wm-from" />
      <circle cx={m.to[0]} cy={m.to[1]} r="7" className="wm-to" />
    </svg>
  );
  return (
    <figure className="wmap">
      {href ? <a href={href} target="_blank" rel="noopener noreferrer">{pic}</a> : pic}
      <figcaption>Map <a href="https://maps.gsi.go.jp/development/ichiran.html" target="_blank" rel="noopener noreferrer">国土地理院</a>, path © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a></figcaption>
    </figure>
  );
}

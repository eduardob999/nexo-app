/** A small map of a walk, drawn from the free tiles of the Geospatial Information Authority of Japan: no key, no map library. */

export type LatLon = [number, number];

/** Google's encoded polyline, as OpenStreetMap routing gives it (five decimals). Bad input gives an empty list. */
export function decodePath(s: string | undefined): LatLon[] {
  const out: LatLon[] = [];
  let i = 0, lat = 0, lon = 0;
  const next = (): number | null => {
    let shift = 0, r = 0, b = 0x20;
    while (b >= 0x20) {
      if (i >= (s ?? '').length || shift > 30) return null;
      b = (s ?? '').charCodeAt(i++) - 63;
      if (b < 0) return null;
      r |= (b & 0x1f) << shift; shift += 5;
    }
    return r & 1 ? ~(r >> 1) : r >> 1;
  };
  while (i < (s ?? '').length) {
    const a = next(), b = next();
    if (a === null || b === null) return [];
    lat += a; lon += b;
    if (Math.abs(lat) > 85e5 || Math.abs(lon) > 180e5) return [];
    out.push([lat / 1e5, lon / 1e5]);
  }
  return out;
}

const TILE = 256;
const world = ([lat, lon]: LatLon, z: number): [number, number] => {
  const n = TILE * 2 ** z, r = (lat * Math.PI) / 180;
  return [((lon + 180) / 360) * n, ((1 - Math.asinh(Math.tan(r)) / Math.PI) / 2) * n];
};

export interface WalkMap { w: number; h: number; tiles: { url: string; x: number; y: number }[]; line: string; from: [number, number]; to: [number, number] }

/** The closest zoom at which the whole path fits in w by h, with room around it for the two marks. */
export function walkMap(path: LatLon[], w: number, h: number, pad = 30): WalkMap | null {
  if (path.length < 2) return null;
  for (let z = 18; z >= 12; z--) {
    const p = path.map((x) => world(x, z));
    const xs = p.map((q) => q[0]), ys = p.map((q) => q[1]);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    if (x1 - x0 > w - 2 * pad || y1 - y0 > h - 2 * pad) continue;
    const left = (x0 + x1 - w) / 2, top = (y0 + y1 - h) / 2;
    const tiles: WalkMap['tiles'] = [];
    for (let tx = Math.floor(left / TILE); tx * TILE < left + w; tx++)
      for (let ty = Math.floor(top / TILE); ty * TILE < top + h; ty++)
        tiles.push({ url: `https://cyberjapandata.gsi.go.jp/xyz/pale/${z}/${tx}/${ty}.png`, x: tx * TILE - left, y: ty * TILE - top });
    const at = p.map(([x, y]): [number, number] => [Math.round((x - left) * 10) / 10, Math.round((y - top) * 10) / 10]);
    return { w, h, tiles, line: at.map((q) => q.join(',')).join(' '), from: at[0]!, to: at[at.length - 1]! };
  }
  return null;
}

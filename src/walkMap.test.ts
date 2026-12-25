import { describe, expect, it } from 'vitest';
import { decodePath, walkMap } from './walkMap';

describe('the map of a walk', () => {
  it('reads an encoded path, and nothing from a broken one', () => {
    expect(decodePath('_p~iF~ps|U_ulLnnqC_mqNvxq`@')).toEqual([[38.5, -120.2], [40.7, -120.95], [43.252, -126.453]]);
    expect([decodePath(undefined), decodePath('_p~iF~ps|'), decodePath('a b')]).toEqual([[], [], []]);
  });
  it('fits the whole path in the frame and covers the frame with tiles', () => {
    const m = walkMap([[35, 135], [35.002, 135.003], [35.004, 135.001]], 340, 200)!;
    const pts = m.line.split(' ').map((p) => p.split(',').map(Number) as [number, number]);
    for (const [x, y] of pts) { expect(x).toBeGreaterThanOrEqual(30); expect(x).toBeLessThanOrEqual(310); expect(y).toBeGreaterThanOrEqual(30); expect(y).toBeLessThanOrEqual(170); }
    expect(Math.min(...m.tiles.map((t) => t.x))).toBeLessThanOrEqual(0);
    expect(Math.max(...m.tiles.map((t) => t.x + 256))).toBeGreaterThanOrEqual(340);
    expect(Math.max(...m.tiles.map((t) => t.y + 256))).toBeGreaterThanOrEqual(200);
    expect(m.from).toEqual(pts[0]);
  });
  it('draws nothing for a single point', () => { expect(walkMap([[35, 135]], 340, 200)).toBeNull(); });
});

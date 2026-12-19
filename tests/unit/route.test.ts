import { describe, expect, it } from 'vitest';
import { route, stationPos } from '../../src/scene/Church';

const STATIONS = ['entrance', 'altar', 'chair', 'ambo', 'seat'] as const;
// Altar block footprint (with a little clearance): nobody may walk through it.
const ALTAR = { x0: -1.4, x1: 1.4, z0: -13.75, z1: -12.45 };

function segmentHitsAltar(a: { x: number; z: number }, b: { x: number; z: number }) {
  for (let i = 0; i <= 50; i++) {
    const t = i / 50, x = a.x + (b.x - a.x) * t, z = a.z + (b.z - a.z) * t;
    if (x > ALTAR.x0 && x < ALTAR.x1 && z > ALTAR.z0 && z < ALTAR.z1) return true;
  }
  return false;
}

describe('walking routes', () => {
  for (const from of STATIONS) for (const to of STATIONS) {
    if (from === to) continue;
    it(`${from} → ${to} ends at the station and never crosses the altar`, () => {
      const path = route(from, to);
      expect(path.length).toBeGreaterThan(0);
      expect(path.at(-1)!.distanceTo(stationPos(to as any))).toBeLessThan(1e-6);
      let prev = stationPos(from as any);
      for (const p of path) { expect(segmentHitsAltar(prev, p)).toBe(false); prev = p; }
    });
  }

  it('climbs onto the sanctuary only at the steps', () => {
    const path = [stationPos('entrance'), ...route('entrance', 'altar')];
    for (let i = 1; i < path.length; i++) {
      const [a, b] = [path[i - 1], path[i]];
      if (a.y !== b.y) expect(Math.min(a.z, b.z)).toBeGreaterThan(-11.5); // step zone at the front of the sanctuary
    }
  });
});

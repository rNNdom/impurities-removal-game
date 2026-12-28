import { describe, expect, it } from 'vitest';
import { DON_POPI } from '../src/character';
import { distance } from '../src/geometry';
import { generateItems } from '../src/generate';
import { itemNormal, itemPosition, pickFace } from '../src/head';

describe('head surface', () => {
  it('picks back every impurity when looking straight at it', () => {
    for (const item of generateItems(DON_POPI, 11)) {
      const p = itemPosition(DON_POPI, item);
      const n = itemNormal(DON_POPI, item);
      expect(n.z).toBeGreaterThan(0);
      const hit = pickFace(DON_POPI, { x: p.x, y: p.y, z: 20 }, { x: 0, y: 0, z: -1 });
      expect(hit && distance(hit, item)).toBeLessThan(1);
    }
  });

  it('misses the background', () => {
    expect(pickFace(DON_POPI, { x: 5, y: 3, z: 20 }, { x: 0, y: 0, z: -1 })).toBeNull();
  });
});

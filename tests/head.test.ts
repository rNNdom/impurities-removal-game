import { describe, expect, it } from 'vitest';
import { CHARACTERS } from '../src/character';
import { distance } from '../src/geometry';
import { generateItems } from '../src/generate';
import { isTucked } from '../src/hideout';
import { closeUpYaw, itemNormal, itemPosition, pickFace } from '../src/head';

describe.each(CHARACTERS)('head surface of $id', (c) => {
  it.each([11, 12, 13])('picks back every impurity when looking straight at it (seed %i)', (seed) => {
    const missed = generateItems(c, seed).filter((item) => {
      if (isTucked(item)) return false; // under something, not on the face
      const p = itemPosition(c, item);
      const hit = pickFace(c, { x: p.x, y: p.y, z: 20 }, { x: 0, y: 0, z: -1 });
      return !(itemNormal(c, item).z > 0) || !hit || distance(hit, item) >= 1;
    });
    expect(missed).toEqual([]);
  });

  // Sculpted ears are part of the face
  it.skipIf(!!c.sculpture)('picks the ears from both sides, also with the cheek right behind them', () => {
    const hairs = [11, 12, 13].flatMap((seed) => generateItems(c, seed).filter((i) => i.kind === 'ear'));
    if (c.amounts.ear[1]) expect(new Set(hairs.map((i) => i.x < 500)).size).toBe(2);
    const missed = hairs.filter((item) => {
      const p = itemPosition(c, item);
      // Straight on and from the outside. From the other side the cheek may well be in front
      const outwards = item.x < 500 ? -1 : 1;
      return [0, 0.3 * outwards, 0.9 * outwards, closeUpYaw(c, item)].some((yaw) => {
        const [x, z] = [Math.sin(yaw), Math.cos(yaw)];
        const hit = pickFace(c, { x: p.x + x * 12, y: p.y, z: p.z + z * 12 }, { x: -x, y: 0, z: -z });
        return !hit || distance(hit, item) >= 1;
      });
    });
    expect(missed).toEqual([]);
  });

  it('misses the background', () => {
    expect(pickFace(c, { x: 5, y: 3, z: 20 }, { x: 0, y: 0, z: -1 })).toBeNull();
  });
});

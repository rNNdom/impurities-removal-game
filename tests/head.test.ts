import { describe, expect, it } from 'vitest';
import { CHARACTERS } from '../src/character';
import { distance } from '../src/geometry';
import { generateItems } from '../src/generate';
import { itemNormal, itemPosition, pickFace } from '../src/head';

describe.each(CHARACTERS)('head surface of $id', (c) => {
  it.each([11, 12, 13])('picks back every impurity when looking straight at it (seed %i)', (seed) => {
    const missed = generateItems(c, seed).filter((item) => {
      const p = itemPosition(c, item);
      const hit = pickFace(c, { x: p.x, y: p.y, z: 20 }, { x: 0, y: 0, z: -1 });
      return !(itemNormal(c, item).z > 0) || !hit || distance(hit, item) >= 1;
    });
    expect(missed).toEqual([]);
  });

  it('misses the background', () => {
    expect(pickFace(c, { x: 5, y: 3, z: 20 }, { x: 0, y: 0, z: -1 })).toBeNull();
  });
});

import { describe, expect, it } from 'vitest';
import { DON_POPI, isSkin } from '../src/character';
import { Game } from '../src/game';
import { generateItems } from '../src/generate';
import { inEllipse, inPolygon } from '../src/geometry';
import { eyeOpening, isEyeItem } from '../src/head';
import type { Kind, Point } from '../src/types';

/** The eye itself must stay clear: gunk belongs on lids, lashes and corners. */
const onEyeball = (p: Point) =>
  DON_POPI.eyes.some((e, i) => {
    const gap = eyeOpening(DON_POPI, i, p.x);
    return !!gap && Math.abs(p.x - e.x) < 40 && p.y > gap.top + 2 && p.y < gap.bottom - 2;
  });

const seeds = Array.from({ length: 60 }, (_, i) => i * 7919 + 1);
const chunks = [0, 15, 30, 45].map((from) => ({ from, some: seeds.slice(from, from + 15) }));
const onSkin: Kind[] = ['blackhead', 'pimple', 'ingrown', 'beard', 'mustache', 'brow', 'dust', 'hydration'];

describe('generator', () => {
  it('is deterministic per seed and varies between seeds', () => {
    expect(generateItems(DON_POPI, 5)).toEqual(generateItems(DON_POPI, 5));
    expect(generateItems(DON_POPI, 5)).not.toEqual(generateItems(DON_POPI, 6));
  });

  it.each(chunks)('never places impurities on eyes, lips, towel or outside the face (from seed $from)', ({ some }) => {
    // One assertion over all offenders: an expect() per item is what makes this slow.
    const misplaced = some.flatMap((seed) =>
      generateItems(DON_POPI, seed)
        .filter((item) => {
          if (isEyeItem(item)) return !DON_POPI.eyes.some((e) => inEllipse(item, e, 14)) || onEyeball(item);
          if (DON_POPI.eyes.some((e) => inEllipse(item, e)) || inEllipse(item, DON_POPI.mouth)) return true;
          if (onSkin.includes(item.kind)) return !isSkin(DON_POPI, item);
          return !inPolygon(item, DON_POPI.face) && !DON_POPI.ears.some((e) => inEllipse(item, e));
        })
        .map((item) => ({ seed, kind: item.kind, x: item.x, y: item.y })),
    );
    expect(misplaced).toEqual([]);
  });

  it('adds up to around a thousand impurities', () => {
    for (const seed of seeds.slice(0, 10)) {
      const { total } = new Game(DON_POPI, seed).tally();
      expect(total).toBeGreaterThan(900);
      expect(total).toBeLessThan(1100);
    }
  });

  it.each(chunks)('always reaches the minimum amount of every kind (from seed $from)', ({ some }) => {
    for (const seed of some) {
      const game = new Game(DON_POPI, seed);
      for (const [kind, [min, max]] of Object.entries(DON_POPI.amounts)) {
        const { total } = game.tally(kind as keyof typeof DON_POPI.amounts);
        expect(total, `${kind} with seed ${seed}`).toBeGreaterThanOrEqual(min);
        expect(total).toBeLessThanOrEqual(max);
      }
    }
  });
});

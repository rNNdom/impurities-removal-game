import { describe, expect, it } from 'vitest';
import { characterById, CHARACTERS, distanceToBrow, DON_POPI, isSkin, type Character } from '../src/character';
import { Game } from '../src/game';
import { generateItems } from '../src/generate';
import { inEllipse, inPolygon } from '../src/geometry';
import { eyeOpening, halfWidth, isEyeItem } from '../src/head';
import { isTucked } from '../src/hideout';
import type { GoalKind, Kind, Point } from '../src/types';

/** The eye itself must stay clear: gunk belongs on lids, lashes and corners. */
const onEyeball = (c: Character, p: Point) =>
  c.eyes.some((e, i) => {
    const gap = eyeOpening(c, i, p.x);
    return !!gap && Math.abs(p.x - e.x) < (c.sculpture ? 40 * (c.eyeReach ?? (c.sculpture.eyes[i].r * 250 * 0.95) / 55) : 40) && p.y > gap.top + 2 && p.y < gap.bottom - 2;
  });

const seeds = Array.from({ length: 60 }, (_, i) => i * 7919 + 1);
const onSkin: Kind[] = ['blackhead', 'pimple', 'ingrown', 'beard', 'mustache', 'brow', 'dust', 'hydration'];
const everyone = CHARACTERS.flatMap((c) => [0, 15, 30, 45].map((from) => ({ id: c.id, c, from, some: seeds.slice(from, from + 15) })));

/** Kinds each client may bring and the total they are paid for, from docs/plan-etapa-1.md and docs/plan-etapa-4.md. */
const PLAN: Record<string, { kinds: GoalKind[]; total: number }> = {
  nico: { kinds: ['blackhead', 'pimple', 'dust'], total: 150 },
  marta: { kinds: ['dust', 'crust', 'grime', 'blackhead', 'brow'], total: 180 },
  anselmo: { kinds: ['ear', 'nose', 'brow', 'hydration', 'blackhead'], total: 200 },
  tomas: { kinds: ['beard', 'mustache', 'brow', 'ingrown', 'pimple'], total: 290 },
  'don-popi': {
    kinds: ['blackhead', 'pimple', 'ingrown', 'beard', 'mustache', 'brow', 'nose', 'ear', 'crust', 'grime', 'dust', 'hydration'],
    total: 1000,
  },
  zib: { kinds: ['blackhead', 'pimple', 'crust', 'dust', 'sebum', 'stone', 'food'], total: 258 },
  seta: { kinds: ['blackhead', 'pimple', 'crust', 'dust', 'hydration', 'spore', 'shroom', 'food'], total: 210 },
  vlado: { kinds: ['blackhead', 'pimple', 'brow', 'nose', 'ear', 'crust', 'hydration', 'sebum', 'stone', 'comb', 'monocle', 'food'], total: 287 },
  brontes: { kinds: ['blackhead', 'pimple', 'ingrown', 'beard', 'nose', 'crust', 'grime', 'sebum', 'stone', 'bell', 'food'], total: 465 },
  triz: {
    kinds: ['blackhead', 'pimple', 'ingrown', 'beard', 'nose', 'ear', 'crust', 'dust', 'hydration', 'sebum', 'stone', 'boil', 'duck', 'food'],
    total: 477,
  },
};

describe('characters', () => {
  it('are the ten of the plans, found by id', () => {
    expect(CHARACTERS.map((c) => c.id).sort()).toEqual(Object.keys(PLAN).sort());
    for (const c of CHARACTERS) expect(characterById(c.id)).toBe(c);
    expect(characterById('nobody')).toBeUndefined();
  });

  it.each(CHARACTERS)('$id has features where the generator expects them', (c) => {
    // Below this height the generator stops checking distances to the eyebrows
    expect(Math.max(...c.brows.flat().map((p) => p.y)) + 24).toBeLessThan(470);
    if (c.browHair.count) for (const p of c.brows.flat()) expect(p.y).toBeGreaterThan(c.towelLine(p.x) + 20);
    for (const p of c.face) {
      expect(p.y).toBeGreaterThanOrEqual(c.relief.top - 1);
      expect(p.y).toBeLessThanOrEqual(c.relief.bottom + 1);
    }
    // Ears start right at the edge of the face, unless they are sculpted
    for (const ear of c.sculpture ? [] : c.ears) {
      const gap = Math.abs(ear.x - 500) - halfWidth(c, ear.y);
      expect(gap).toBeGreaterThan(0);
      expect(gap).toBeLessThan(ear.rx * 0.75);
    }
  });
});

describe('generator', () => {
  it('is deterministic per seed and varies between seeds', () => {
    for (const c of CHARACTERS) {
      expect(generateItems(c, 5)).toEqual(generateItems(c, 5));
      expect(generateItems(c, 5)).not.toEqual(generateItems(c, 6));
    }
  });

  it.each(everyone)('never places impurities of $id on eyes, lips, towel or outside the face (from seed $from)', ({ c, some }) => {
    // One assertion over all offenders: an expect() per item is what makes this slow.
    const misplaced = some.flatMap((seed) =>
      generateItems(c, seed)
        .filter((item) => {
          if (isTucked(item) || ['monocle', 'spore', 'shroom', 'boil'].includes(item.kind)) return false; // these have places of their own
          if (item.kind === 'food') return !inEllipse(item, c.mouth, 0.2 * c.mouth.rx) || !inPolygon(item, c.face);
          if (isEyeItem(item)) return !c.eyes.some((e) => inEllipse(item, e, 14)) || onEyeball(c, item);
          if (c.eyes.some((e) => inEllipse(item, e)) || inEllipse(item, c.mouth)) return true;
          if (onSkin.includes(item.kind)) return !isSkin(c, item);
          if (item.kind === 'browcore') return distanceToBrow(c, item) > 20 || item.y < c.towelLine(item.x);
          return !inPolygon(item, c.face) && !c.ears.some((e) => inEllipse(item, e));
        })
        .map((item) => ({ seed, kind: item.kind, x: item.x, y: item.y })),
    );
    expect(misplaced).toEqual([]);
  });

  it.each(CHARACTERS)('$id brings what the plan says and about as much', (c) => {
    const { kinds, total } = PLAN[c.id];
    for (const seed of seeds.slice(0, 10)) {
      const items = generateItems(c, seed).filter((i) => i.kind !== 'browcore');
      expect([...new Set(items.map((i) => i.kind))].sort()).toEqual([...kinds].sort());
      expect(items.length / total, `total with seed ${seed}`).toBeGreaterThan(0.9);
      expect(items.length / total).toBeLessThan(1.1);
    }
  });

  it.each(everyone)('always reaches the minimum amount of every kind for $id (from seed $from)', ({ c, some }) => {
    for (const seed of some) {
      const game = new Game(c, seed);
      for (const [kind, range] of Object.entries(c.amounts)) {
        // Hairs in the creases come on top of the ingrown ones anywhere else
        const [min, max] = kind === 'ingrown' && c.creases ? range.map((n, k) => n + c.creases!.hairs[k]) : range;
        const total = game.tally(kind as GoalKind).total - game.finds.filter((i) => i.kind === kind).length;
        expect(total, `${kind} with seed ${seed}`).toBeGreaterThanOrEqual(min);
        expect(total).toBeLessThanOrEqual(max);
      }
    }
  });

  it('takes 0 for any kind', () => {
    for (const kind of Object.keys(DON_POPI.amounts) as GoalKind[]) {
      const items = generateItems({ ...DON_POPI, amounts: { ...DON_POPI.amounts, [kind]: [0, 0] } }, 9);
      expect(items.some((i) => i.kind === kind), kind).toBe(false);
    }
  });

  it.each(CHARACTERS)('spreads what $id brings over both sides of the face', (c) => {
    for (const seed of seeds.slice(0, 10)) {
      const items = generateItems(c, seed).filter((i) => i.kind !== 'browcore');
      const left = items.filter((i) => i.x < 500).length / items.length;
      expect(left).toBeGreaterThan(0.36);
      expect(left).toBeLessThan(0.64);
    }
  });
});

import { describe, expect, it } from 'vitest';
import { collectionView, collectItems, JAR_KINDS, newCollection, readCollection } from '../src/collection';
import type { Collection } from '../src/contracts';
import { DON_POPI } from '../src/character';
import { Game } from '../src/game';
import type { Item, Rare } from '../src/types';

const jarOf = (total: number): Collection => ({ ...newCollection(), jar: { blackhead: total } });
const find = (rare: Rare, hp = 0): Item => ({ id: 0, kind: 'blackhead', x: 0, y: 0, r: 8, angle: 0, seed: 0.7, hp, prep: 0, open: false, rare });

describe('jars', () => {
  const capacities = (total: number) => collectionView(jarOf(total)).jars.map((j) => j.capacity);

  it('hold 300, then 50% more each, up to 3000', () => {
    expect(capacities(20_000)).toEqual([300, 450, 680, 1020, 1530, 2300, 3000, 3000, 3000, 3000, 3000]);
  });

  it('fill up one after another', () => {
    expect(collectionView(newCollection())).toMatchObject({ total: 0, jars: [{ fill: 0, capacity: 300, contents: [] }] });
    expect(collectionView(jarOf(299)).jars).toHaveLength(1);
    expect(collectionView(jarOf(300)).jars.map((j) => [j.fill, j.capacity])).toEqual([[1, 300], [0, 450]]);
    expect(collectionView(jarOf(525)).jars.map((j) => j.fill)).toEqual([1, 0.5]);
    for (const total of [1, 750, 12_345]) {
      const held = collectionView(jarOf(total)).jars.reduce((sum, j) => sum + j.fill * j.capacity, 0);
      expect(held).toBeCloseTo(total);
    }
  });

  it('show what is inside, most common first', () => {
    const { jars, total } = collectionView({ ...newCollection(), jar: { dust: 10, pimple: 60, ear: 30 } });
    expect(total).toBe(100);
    expect(jars[0].contents).toEqual([{ kind: 'pimple', share: 0.6 }, { kind: 'ear', share: 0.3 }, { kind: 'dust', share: 0.1 }]);
  });

  it('take everything but dry skin, eyebrows and whatever is still there', () => {
    const game = new Game(DON_POPI, 8);
    game.items.forEach((i) => (i.hp = 0));
    game.items.find((i) => i.kind === 'pimple')!.hp = 0.5;
    const before = newCollection();
    const { jar } = collectItems(before, game.items, 0);
    expect(before).toEqual(newCollection());
    // Those come with a fold of skin, a fungus or a mouth of their own
    const his = JAR_KINDS.filter((k) => !['sebum', 'stone', 'spore', 'shroom', 'boil', 'food'].includes(k));
    expect(Object.keys(jar).sort()).toEqual([...his].sort());
    expect(JAR_KINDS).not.toContain('hydration');
    for (const kind of his) expect(jar[kind]).toBe(game.tally(kind).total - (kind === 'pimple' ? 1 : 0));
  });
});

describe('album', () => {
  it('counts finds and keeps the largest', () => {
    let c = collectItems(newCollection(), [find({ id: 'giant', golden: false, size: 142 }), find({ id: 'fossil', golden: false, size: 50 }, 0.4)], 9);
    expect(c.album).toEqual({ giant: { count: 1, golden: 0, record: 142 } });
    c = collectItems(c, [find({ id: 'giant', golden: true, size: 101 })], 4);
    expect(c).toEqual({ jar: { blackhead: 2 }, album: { giant: { count: 2, golden: 1, record: 142 } }, bestCombo: 9 });
    const { album, bestCombo } = collectionView(c);
    expect(bestCombo).toBe(9);
    expect(album).toHaveLength(5);
    expect(album[0]).toMatchObject({ id: 'giant', name: 'El Titán', found: 2, golden: 1, record: '14,2 mm' });
    expect(album[1]).toMatchObject({ found: 0, golden: 0, record: null });
  });
});

describe('reading', () => {
  it('gives back what was stored', () => {
    const c: Collection = { jar: { dust: 3, ear: 9 }, album: { volcano: { count: 2, golden: 1, record: 88 } }, bestCombo: 31 };
    expect(readCollection(JSON.parse(JSON.stringify(c)))).toEqual(c);
  });

  it('keeps only what makes sense', () => {
    for (const nothing of [undefined, null, 7, 'x', [], {}, { jar: 3, album: 'x', bestCombo: {} }, { jar: null, album: null, bestCombo: -4 }])
      expect(readCollection(nothing), JSON.stringify(nothing)).toEqual(newCollection());
    expect(
      readCollection({
        jar: { dust: 5, ear: -1, nose: 2.5, brow: '9', hydration: 40, lava: 3, crust: null },
        album: { giant: { count: 2, golden: 7, record: 'x' }, volcano: 3, fossil: { golden: 1 }, dragon: { count: 1 } },
        bestCombo: 12,
      }),
    ).toEqual({ jar: { dust: 5 }, album: { giant: { count: 2, golden: 2, record: 0 } }, bestCombo: 12 });
  });

  it('does not let absurd amounts fill the shelf forever', () => {
    const jar = Object.fromEntries(JAR_KINDS.map((k) => [k, Number.MAX_SAFE_INTEGER]));
    expect(collectionView(readCollection({ jar })).jars.length).toBeLessThan(6000);
  });
});

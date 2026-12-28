import { describe, expect, it } from 'vitest';
import { characterById, CHARACTERS, DON_POPI, isSkin, MARTA, NICO, TOMAS, type Character } from '../src/character';
import type { UpgradeId } from '../src/contracts';
import { Game, Grip, hitDistance, isDeep, suction } from '../src/game';
import { generateItems } from '../src/generate';
import { footprint, formatSize, generateRares, phaseOf, RARES, rareById } from '../src/rares';
import { TOOLS, toolById } from '../src/tools';
import type { Item, RareId, ToolId } from '../src/types';
import { DT, opensFirst, pullLikeAPerson, rub } from './helpers';

const SEEDS = Array.from({ length: 1500 }, (_, i) => i * 104729 + 11);
const roll = (c: Character) => SEEDS.map((seed) => generateRares(c, seed, []));

/** A visit in which this find turned up, looking like this kind if it matters. */
function withFind(id: RareId, kind?: Item['kind'], upgrades: UpgradeId[] = []): { game: Game; item: Item } {
  for (const c of [NICO, MARTA, TOMAS, characterById('anselmo')!])
    for (let seed = 1; seed < 60; seed++) {
      const [first] = generateRares(c, seed, []);
      if (first.rare!.id !== id || (kind && first.kind !== kind)) continue;
      const game = new Game(c, seed, undefined, new Set(upgrades));
      return { game, item: game.finds[0] };
    }
  throw new Error(`no ${id}`);
}

describe('rolling finds', () => {
  it.each(CHARACTERS)('$id brings the right number, only of kinds they have, and none twice', (c) => {
    const visits = roll(c);
    for (const finds of visits) {
      expect(new Set(finds.map((i) => i.rare!.id)).size).toBe(finds.length);
      for (const { kind, rare, r } of finds) {
        const info = rareById(rare!.id);
        expect(info.kinds).toContain(kind);
        expect(c.amounts[kind as 'dust'][1]).toBeGreaterThan(0);
        expect(rare!.size).toBeGreaterThanOrEqual(info.sizes[0]);
        expect(rare!.size).toBeLessThanOrEqual(info.sizes[1]);
        expect(Number.isInteger(rare!.size)).toBe(true);
        expect(r).toBeGreaterThan(0);
      }
    }
    const two = visits.filter((v) => v.length === 2).length / visits.length;
    if (c === DON_POPI || c.id === 'triz') expect(visits.every((v) => v.length === 3)).toBe(true);
    else {
      expect(visits.every((v) => v.length === 1 || v.length === 2)).toBe(true);
      expect(Math.abs(two - 0.35)).toBeLessThan(0.04);
    }
    const all = visits.flat();
    const golden = all.filter((i) => i.rare!.golden).length / all.length;
    expect(Math.abs(golden - 1 / 12)).toBeLessThan(0.02);
  });

  it('repeats only once everything possible is there, and brings nothing when nothing is possible', () => {
    const none = Object.fromEntries(Object.keys(DON_POPI.amounts).map((k) => [k, [0, 0]])) as unknown as Character['amounts'];
    const only = (kinds: object): Character => ({ ...DON_POPI, amounts: { ...none, ...kinds } });
    expect(generateRares(only({}), 5, [])).toEqual([]);
    expect(generateRares(only({ pimple: [3, 3] }), 5, []).map((i) => i.rare!.id)).toEqual(['volcano', 'volcano', 'volcano']);
    for (let seed = 0; seed < 50; seed++)
      expect(new Set(generateRares(only({ pimple: [3, 3], crust: [2, 2] }), seed, []).map((i) => i.rare!.id)).size).toBe(2);
  });

  it.each(CHARACTERS.flatMap((c) => [0, 10, 20, 30].map((from) => ({ id: c.id, c, from }))))('$id never has one on top of something else (from seed $from)', ({ c, from }) => {
    // Among the beard of Don Popi, the very edge of the swelling may brush against a hair
    const slack = c === DON_POPI ? 2 : 0;
    const crowded = SEEDS.slice(from, from + 10).flatMap((seed) => {
      const items = generateItems(c, seed);
      const solid = items.filter((i) => i.kind !== 'hydration' && i.kind !== 'browcore');
      return items.filter((i) => i.rare && solid.some((o) => o !== i && Math.hypot(o.x - i.x, o.y - i.y) < footprint(o) + footprint(i) - slack));
    });
    expect(crowded).toEqual([]);
  });

  it.each(CHARACTERS)('$id has them whole on the skin, clear of eyes, lips, towel and the edge of the face', (c) => {
    for (const seed of SEEDS.slice(0, 40))
      for (const find of generateRares(c, seed, []))
        if (find.kind === 'crust') {
          // Beside the eye instead: next to the eyeball, never over it
          c.eyes.forEach((eye, i) => {
            const ball = c.sculpture ? c.sculpture.eyes[i].r * 250 : c.eyelids.ball;
            expect(Math.hypot(find.x - eye.x, find.y - eye.y)).toBeGreaterThanOrEqual(ball + find.r);
          });
          expect(isSkin({ ...c, eyes: [] }, find, footprint(find))).toBe(true);
        } else if (!['nose', 'ear'].includes(find.kind)) expect(isSkin(c, find, footprint(find)), `${find.rare!.id} ${seed}`).toBe(true);
  });

  it('can be caught anywhere on them, unlike ordinary ones', () => {
    for (const id of ['giant', 'endless', 'volcano', 'fossil'] as const) {
      const { game, item } = withFind(id);
      expect(game.nearest({ x: item.x + item.r, y: item.y }, 1, (kind) => kind === item.kind)).toBe(item);
    }
  });

  it('are measured from their edge, so whatever can be grabbed is not let go of right away', () => {
    const { item } = withFind('giant');
    const edge = { x: item.x + item.r + 6, y: item.y };
    expect(hitDistance(item, edge, edge)).toBeCloseTo(6);
    const small = { ...item, rare: undefined };
    expect(hitDistance(small, edge, edge)).toBeCloseTo(item.r + 6);
  });

  it('are larger than any ordinary relative', () => {
    for (const c of CHARACTERS)
      for (const seed of SEEDS.slice(0, 20)) {
        const items = generateItems(c, seed);
        for (const find of items.filter((i) => i.rare))
          expect(find.r).toBeGreaterThan(Math.max(...items.filter((i) => !i.rare && i.kind === find.kind).map((i) => i.r)));
      }
  });

  it('have something to say and a readable size', () => {
    expect(RARES.map((r) => r.id).sort()).toEqual(['antenna', 'endless', 'fossil', 'giant', 'volcano']);
    for (const r of RARES) for (const text of [r.name, r.story, r.hint]) expect(text.length).toBeGreaterThan(5);
    expect([142, 90, 1005].map(formatSize)).toEqual(['14,2 mm', '9,0 mm', '100,5 mm']);
  });
});

/** Every way to get each one out. */
const WAYS: [RareId, Item['kind'], ToolId][] = [
  ['giant', 'blackhead', 'fingers'],
  ['giant', 'blackhead', 'extractor'],
  ['giant', 'blackhead', 'vacuum'],
  ['volcano', 'pimple', 'fingers'],
  ['endless', 'ingrown', 'tweezers'],
  ['antenna', 'brow', 'tweezers'],
  ['antenna', 'nose', 'tweezers'],
  ['antenna', 'ear', 'tweezers'],
  ['antenna', 'nose', 'trimmer'],
  ['antenna', 'ear', 'trimmer'],
  ['fossil', 'crust', 'gauze'],
];
const ALL: UpgradeId[] = ['vacuum-double', 'tweezers-firm', 'strip-deep', 'razor-wide'];

describe('taking finds out', () => {
  it.each(WAYS)('%s (%s) with the %s takes 5 to 9 seconds without a scratch, upgrades or not', (id, kind, tool) => {
    for (const upgrades of [[], ALL]) {
      const { game, item } = withFind(id, kind, upgrades);
      const phases: number[] = [];
      game.onPhase = (_, phase) => phases.push(phase);
      let seconds = 0;
      if (opensFirst(item)) seconds += pullLikeAPerson(game, 'needle', item).seconds;
      seconds += toolById(tool).mode === 'grip' ? pullLikeAPerson(game, tool, item).seconds : rub(game, tool, item, 400);
      expect(item.hp).toBe(0);
      expect(seconds).toBeGreaterThan(5);
      expect(seconds).toBeLessThan(9.6);
      expect(game.damage).toBe(0);
      expect(phases).toEqual(Array.from({ length: rareById(id).phases - 1 }, (_, i) => i));
    }
  });

  it('the vacuum is the slow way to get the giant out', () => {
    const time = (tool: ToolId) => {
      const { game, item } = withFind('giant');
      return pullLikeAPerson(game, tool, item).seconds;
    };
    expect(time('vacuum')).toBeGreaterThan(time('extractor'));
    expect(time('extractor')).toBeGreaterThan(time('fingers'));
  });

  it('no other tool does anything to them', () => {
    for (const { id } of RARES) {
      const ways = WAYS.filter((w) => w[0] === id);
      for (const tool of TOOLS) {
        const { game, item } = withFind(id, ways[0][1]);
        if (tool.mode !== 'paint' || ways.some((w) => w[2] === tool.id)) continue;
        rub(game, tool.id, item, 400, 3);
        expect(item.hp, `${tool.id} on ${id}`).toBe(1);
      }
    }
  });

  it('the strip leaves the giant, even the deep one', () => {
    const { game, item } = withFind('giant', undefined, ALL);
    expect(isDeep(item)).toBe(true);
    expect(game.stripCatch(item)).not.toContain(item);
  });

  it('the giant never comes along with a neighbour, nor takes any', () => {
    const { game, item } = withFind('giant', undefined, ALL);
    const near = game.items.find((i) => i.kind === 'blackhead' && !i.rare)!;
    Object.assign(near, { x: item.x + 6, y: item.y });
    for (const tool of ['fingers', 'vacuum'] as const) {
      expect(new Grip(game, toolById(tool), near).companions).not.toContain(item);
      expect(new Grip(game, toolById(tool), item).companions).toEqual([]);
    }
  });

  it('the giant holds still between stretches, whatever the force, and then goes on', () => {
    const { game, item } = withFind('giant');
    const grip = new Grip(game, toolById('fingers'), item);
    const steady = () => grip.step((grip.band[0] + grip.band[1]) / 2, DT);
    while (steady() !== 'phase');
    expect(item.hp).toBe(0.75);
    expect(grip.waiting).toBe('rest');
    expect(grip.phase).toMatchObject({ index: 1, count: 4 });
    for (let t = 0; t < 0.4; t += DT) expect(grip.step(1.15, DT)).toBe('none');
    expect(item.hp).toBe(0.75);
    for (let t = 0; t < 0.2; t += DT) steady();
    expect(grip.waiting).toBeNull();
    expect(item.hp).toBeLessThan(0.75);
    expect(game.damage).toBe(0);
  });

  it('the volcano asks for three squeezes of clearly different force, letting go in between', () => {
    const { game, item } = withFind('volcano');
    item.open = true;
    const grip = new Grip(game, toolById('fingers'), item);
    const middles: number[] = [];
    for (let eruption = 0; eruption < 3; eruption++) {
      const [low, high] = grip.band;
      const middle = (low + high) / 2;
      for (const other of middles) expect(Math.abs(other - middle)).toBeGreaterThan(0.15);
      middles.push(middle);
      let event = grip.step(middle, DT);
      for (let i = 0; i < 300 && event === 'moving'; i++) event = grip.step(middle, DT);
      expect(event).toBe(eruption < 2 ? 'phase' : 'out');
      if (eruption === 2) break;
      const { hp } = item;
      for (let i = 0; i < 120; i++) expect(grip.step(0.5, DT)).toBe('none');
      expect(item.hp).toBe(hp);
      expect(grip.waiting).toBe('release');
      grip.step(0.2, DT);
      expect(grip.waiting).toBeNull();
    }
    // A single force cannot do it all, even letting go
    expect(Math.max(...middles) - Math.min(...middles)).toBeGreaterThan(0.3);
  });

  it('a new grip also counts as letting go', () => {
    const { game, item } = withFind('volcano');
    item.open = true;
    const first = new Grip(game, toolById('fingers'), item);
    while (first.step(0.64, DT) !== 'phase');
    const second = new Grip(game, toolById('fingers'), item);
    expect(second.waiting).toBeNull();
    expect(second.phase!.index).toBe(1);
  });

  it('must be opened first, like their relatives', () => {
    for (const [id, tool] of [['volcano', 'fingers'], ['endless', 'tweezers']] as const) {
      const { game, item } = withFind(id);
      const phases: number[] = [];
      game.onPhase = (_, phase) => phases.push(phase);
      const grip = new Grip(game, toolById(tool), item);
      for (let i = 0; i < 900; i++) grip.step((grip.band[0] + grip.band[1]) / 2, DT);
      expect(grip.stuck, id).toBe(true);
      expect(item.hp).toBeCloseTo(0.9);
      expect(phases).toEqual([]);
      const needle = pullLikeAPerson(game, 'needle', item);
      expect(needle.events).toEqual(['opened']);
      expect(pullLikeAPerson(game, tool, item).events.at(-1)).toBe('out');
    }
  });

  it('snapping loses only the stretch being pulled, and firm tweezers never snap', () => {
    for (const id of ['endless', 'antenna'] as const) {
      const { game, item } = withFind(id);
      item.open = true;
      const { count } = phaseOf(item)!;
      item.hp = 1 - 2.5 / count;
      const grip = new Grip(game, toolById('tweezers'), item);
      expect(Array.from({ length: 60 }, () => grip.step(1.15, DT))).toContain('snapped');
      expect(item.hp).toBeCloseTo(1 - 2 / count);
      expect(phaseOf(item)!.index).toBe(2);

      const firm = withFind(id, undefined, ALL);
      firm.item.open = true;
      const safe = new Grip(firm.game, toolById('tweezers'), firm.item);
      expect(new Set(Array.from({ length: 200 }, () => safe.step(1.15, DT)))).toEqual(new Set(['none']));
    }
  });

  it('still hurt when squeezed too hard', () => {
    for (const id of ['giant', 'volcano'] as const) {
      const { game, item } = withFind(id);
      item.open = true;
      const grip = new Grip(game, toolById('fingers'), item);
      expect(Array.from({ length: 60 }, () => grip.step(1.15, DT))).toContain('hurt');
    }
  });

  it('the vacuum never hurts with the giant, however long it is held', () => {
    const { game, item } = withFind('giant');
    const grip = new Grip(game, toolById('vacuum'), item);
    for (let t = 0; item.hp > 0 && t < 20; t += DT) grip.step(suction(t), DT);
    expect(item.hp).toBe(0);
    expect(game.damage).toBe(0);
  });

  it('the fossil resists hurried hands: strokes at top speed do not save any time', () => {
    const { game, item } = withFind('fossil');
    expect(rub(game, 'gauze', item, 1090)).toBeGreaterThan(5);
    const slow = withFind('fossil');
    expect(rub(slow.game, 'gauze', slow.item, 150)).toBeLessThan(15);
  });

  it('count towards the goal, one more of their kind', () => {
    const { game, item } = withFind('giant');
    const ordinary = game.items.filter((i) => i.kind === 'blackhead' && !i.rare).length;
    expect(game.tally('blackhead').total).toBe(ordinary + 1);
    game.items.forEach((i) => i !== item && (i.hp = 0));
    expect(game.finished).toBe(false);
    game.clean(item, 'fingers');
    expect(game.finished).toBe(true);
  });
});

import { beforeEach, describe, expect, it } from 'vitest';
import { DON_POPI } from '../src/character';
import { COMBO_STEPS, comboState, cut, extend, tierOf } from '../src/combo';
import type { ComboState } from '../src/contracts';
import { anchor, Game, Grip, isDeep } from '../src/game';
import { toolById } from '../src/tools';
import type { Item, Kind, ToolId } from '../src/types';
import { DT, pullLikeAPerson, rub } from './helpers';

describe('steps', () => {
  it('are reached at 5, 12, 25, 45 and 70', () => {
    expect(COMBO_STEPS).toEqual([5, 12, 25, 45, 70]);
    expect([0, 4, 5, 11, 12, 25, 44, 45, 69, 70, 900].map(tierOf)).toEqual([0, 0, 1, 1, 2, 3, 3, 4, 4, 5, 5]);
    expect(comboState()).toEqual({ count: 0, best: 0, tier: 0, next: 5 });
    expect(comboState(12)).toEqual({ count: 12, best: 12, tier: 2, next: 25 });
    expect(comboState(70).next).toBeNull();
    expect(cut(extend(comboState(4)))).toEqual({ count: 0, best: 5, tier: 0, next: 5 });
  });
});

describe('a run', () => {
  let game: Game;
  let states: ComboState[];
  beforeEach(() => {
    game = new Game(DON_POPI, 1);
    states = [];
    game.onCombo = (s) => states.push(s);
  });
  const find = (kind: Kind, ok: (i: Item) => boolean = () => true) => game.items.find((i) => i.kind === kind && !i.rare && i.hp > 0 && ok(i))!;
  const alone = (tool: ToolId) => (i: Item) => !new Grip(game, toolById(tool), i).companions.length;

  it('grows with fingers, extractor, vacuum and tweezers', () => {
    let expected = 0;
    for (const tool of ['fingers', 'extractor', 'vacuum'] as const) {
      pullLikeAPerson(game, tool, find('blackhead', alone(tool)));
      expect(game.combo.count, tool).toBe(++expected);
    }
    for (const kind of ['brow', 'nose', 'ear'] as const) {
      pullLikeAPerson(game, 'tweezers', find(kind));
      expect(game.combo.count, kind).toBe(++expected);
    }
    // Opening is only the preparation
    const pimple = find('pimple');
    pullLikeAPerson(game, 'needle', pimple);
    expect(game.combo.count).toBe(expected);
    pullLikeAPerson(game, 'fingers', pimple);
    expect(game.combo.count).toBe(++expected);
    expect(states.map((s) => s.count)).toEqual(Array.from({ length: expected }, (_, i) => i + 1));
  });

  it('counts every neighbour, each before it is announced as clean', () => {
    const seen: number[] = [];
    game.onClean = () => seen.push(game.combo.count);
    const item = find('blackhead', (i) => new Grip(game, toolById('fingers'), i).companions.length >= 1);
    const together = 1 + new Grip(game, toolById('fingers'), item).companions.length;
    pullLikeAPerson(game, 'fingers', item);
    expect(seen).toEqual(Array.from({ length: together }, (_, i) => i + 1));
  });

  it('counts both of the double nozzle', () => {
    game.upgrades = new Set(['vacuum-double']);
    pullLikeAPerson(game, 'vacuum', find('blackhead', (i) => !alone('vacuum')(i)));
    expect(game.combo.count).toBe(2);
  });

  it('does not grow with tools that sweep, wipe, shave or trim', () => {
    for (const [tool, kind] of [['brush', 'dust'], ['gauze', 'grime'], ['trimmer', 'ear']] as const) {
      const item = find(kind);
      rub(game, tool, item, 400);
      expect(item.hp).toBe(0);
    }
    const hair = find('beard');
    hair.prep = 1;
    const p = anchor(hair);
    game.paint(toolById('razor'), p, { x: p.x, y: p.y + 9 }, DT);
    expect(hair.hp).toBe(0);
    expect(states).toEqual([]);
  });

  it('counts a whole strip as one, once it is off', () => {
    const at = find('blackhead', (i) => !isDeep(i));
    const caught = game.stripReleases(at, 1, 1);
    expect(caught.length).toBeGreaterThan(1);
    for (const i of caught) game.clean(i, 'strip');
    expect(game.combo.count).toBe(0);
    game.endStrip(at, false);
    expect(game.combo.count).toBe(1);
    // One that takes nothing is worth nothing
    game.endStrip(at, false);
    expect(game.combo.count).toBe(1);
  });

  it('keeps what a half peeled strip took when the visit is left or the page closed', () => {
    const at = find('blackhead', (i) => !isDeep(i));
    const [first] = game.stripReleases(at, 1, 1);
    const before = game.snapshot().combo!;
    game.clean(first, 'strip');
    expect(game.combo.count).toBe(before.count);
    expect(game.snapshot().combo).toEqual({ count: before.count + 1, best: before.best + 1 });
    game.endStrip(at, false);
    expect(game.combo.count).toBe(before.count + 1);
    expect(game.snapshot().combo).toEqual({ count: before.count + 1, best: before.best + 1 });
  });

  it('is broken by a strip torn too fast, which does not count either', () => {
    pullLikeAPerson(game, 'extractor', find('blackhead'));
    const at = find('blackhead', (i) => !isDeep(i));
    for (const i of game.stripReleases(at, 1, 1)) game.clean(i, 'strip');
    game.endStrip(at, true);
    expect(game.damage).toBe(1);
    expect(game.combo).toMatchObject({ count: 0, best: 1 });
    game.endStrip(at, false);
    expect(game.combo.count).toBe(0);
  });

  it('is broken by hurting the skin or snapping a hair, and that same grip no longer counts', () => {
    const cases: [ToolId, Kind][] = [['fingers', 'blackhead'], ['extractor', 'blackhead'], ['vacuum', 'blackhead'], ['needle', 'pimple'], ['tweezers', 'brow']];
    for (const [tool, kind] of cases) {
      const [good, bad] = [find('nose'), find(kind, (i) => tool === 'needle' || alone(tool)(i))];
      pullLikeAPerson(game, 'tweezers', good);
      expect(game.combo.count).toBe(1);
      const grip = new Grip(game, toolById(tool), bad);
      while (!['hurt', 'snapped'].includes(grip.step(1.15, DT)));
      expect(game.combo.count, tool).toBe(0);
      for (let i = 0; i < 600 && bad.hp > 0 && !bad.open; i++) grip.step((grip.band[0] + grip.band[1]) / 2, DT);
      expect(bad.hp <= 0 || bad.open).toBe(true);
      expect(game.combo).toMatchObject({ count: 0, best: 1 });
    }
  });

  it('is announced as broken once, and only when there was one', () => {
    game.hurt({ x: 400, y: 600 });
    expect(states).toEqual([]);
    game.extract(find('blackhead'), 'fingers');
    game.hurt({ x: 400, y: 600 });
    game.hurt({ x: 400, y: 600 });
    expect(states.map((s) => s.count)).toEqual([1, 0]);
  });

  it('survives time, changing tools, letting go and being saved', () => {
    for (let i = 0; i < 3; i++) game.extract(find('blackhead'), 'fingers');
    const half = new Grip(game, toolById('extractor'), find('blackhead'));
    for (let i = 0; i < 20; i++) half.step(0.5, DT);
    const idle = new Grip(game, toolById('fingers'), find('blackhead'));
    for (let i = 0; i < 6000; i++) idle.step(0, DT);
    expect(game.combo.count).toBe(3);
    game.combo = { ...game.combo, best: 13 };
    const back = new Game(DON_POPI, 1, JSON.parse(JSON.stringify(game.snapshot())));
    expect(back.combo).toEqual({ count: 3, best: 13, tier: 0, next: 5 });
  });
});

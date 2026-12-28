import { describe, expect, it } from 'vitest';
import { DON_POPI } from '../src/character';
import { anchor, diagnose, Game, Grip, isDeep, suction } from '../src/game';
import { isUnderStrip, STRIP, stripPosition } from '../src/strip';
import { GOALS, TOOLS, toolById } from '../src/tools';
import type { Item, Kind, ToolId } from '../src/types';

const DT = 1 / 60;
const find = (game: Game, kind: Kind, ok: (i: Item) => boolean = () => true) =>
  game.items.find((i) => i.kind === kind && ok(i))!;

/** Holds the ideal force until the grip ends. */
function gripWell(game: Game, tool: ToolId, item: Item): string {
  const grip = new Grip(game, toolById(tool), item);
  for (let t = 0; t < 8; t += DT) {
    const [low, high] = grip.band;
    const event = grip.step((low + high) / 2, DT);
    if (event !== 'none' && event !== 'moving') return event;
  }
  return 'timeout';
}

function paintWell(game: Game, tool: ToolId, item: Item): void {
  const p = anchor(item);
  game.rinse(tool);
  game.beginPaint();
  game.paint(toolById(tool), { x: p.x, y: p.y - 9 }, { x: p.x, y: p.y + 9 }, DT);
}

describe('routine', () => {
  it('following the diagnosis cleans the whole face without a scratch', () => {
    const game = new Game(DON_POPI, 42);
    for (const goal of GOALS)
      for (const item of game.items.filter((i) => i.kind === goal.kind)) {
        for (let i = 0; i < 400 && item.hp > 0; i++) {
          const { tool } = diagnose(item);
          if (toolById(tool).mode === 'grip') gripWell(game, tool, item);
          else paintWell(game, tool, item);
        }
        expect(item.hp, `${item.kind} #${item.id}`).toBe(0);
      }
    expect(game.finished).toBe(true);
    expect(game.damage).toBe(0);
    expect(game.stars).toBe(3);
  });

  it('beard, pimples and ingrown hairs always need more than one tool', () => {
    for (const tool of TOOLS) {
      const game = new Game(DON_POPI, 3);
      const sample = (['beard', 'mustache', 'pimple', 'ingrown'] as const).flatMap((kind) => game.items.filter((i) => i.kind === kind).slice(0, 12));
      for (const item of sample)
        for (let i = 0; i < 60 && item.hp > 0; i++) {
          if (tool.mode === 'paint') paintWell(game, tool.id, item);
          else if (tool.mode === 'grip' && tool.kinds.includes(item.kind)) {
            gripWell(game, tool.id, item);
            break;
          }
        }
      const cleaned = new Set(game.items.filter((i) => i.hp <= 0).map((i) => i.kind));
      for (const kind of ['beard', 'mustache', 'pimple', 'ingrown'] as const)
        expect(cleaned.has(kind), `${tool.id} on ${kind}`).toBe(false);
    }
  });
});

describe('grip', () => {
  it('blackheads come out without any preparation, along with their closest neighbours', () => {
    const game = new Game(DON_POPI, 1);
    const item = find(game, 'blackhead', (i) => new Grip(game, toolById('fingers'), i).companions.length > 0);
    const { companions } = new Grip(game, toolById('fingers'), item);
    expect(gripWell(game, 'fingers', item)).toBe('out');
    for (const i of [item, ...companions]) expect(i.hp).toBe(0);
  });

  it('only opens part of the way on a pimple that is still closed', () => {
    const game = new Game(DON_POPI, 1);
    const item = find(game, 'pimple');
    expect(gripWell(game, 'fingers', item)).toBe('timeout');
    expect(item.hp).toBeGreaterThan(0.6);
  });

  it('needs enough force, and hurts with too much', () => {
    const game = new Game(DON_POPI, 1);
    const item = find(game, 'blackhead');
    const grip = new Grip(game, toolById('fingers'), item);
    for (let i = 0; i < 120; i++) expect(grip.step(0.1, DT)).toBe('none');
    expect(item.hp).toBe(1);
    const events = Array.from({ length: 60 }, () => grip.step(1, DT));
    expect(events).toContain('hurt');
    expect(game.sores).toHaveLength(1);
  });

  it('asks the player to ease off as the plug loosens', () => {
    const game = new Game(DON_POPI, 1);
    const item = find(game, 'blackhead');
    const before = new Grip(game, toolById('fingers'), item).band[1];
    item.hp = 0.1;
    expect(new Grip(game, toolById('fingers'), item).band[1]).toBeLessThan(before);
  });

  it('snaps ingrown hairs pulled too hard, which then start over', () => {
    const game = new Game(DON_POPI, 1);
    const item = find(game, 'ingrown');
    item.open = true;
    item.hp = 0.5;
    const grip = new Grip(game, toolById('tweezers'), item);
    expect(Array.from({ length: 60 }, () => grip.step(1, DT))).toContain('snapped');
    expect(item.hp).toBe(1);
  });

  it('the vacuum takes every blackhead, however deep, before it starts to hurt', () => {
    const game = new Game(DON_POPI, 1);
    for (const item of game.items.filter((i) => i.kind === 'blackhead')) {
      const grip = new Grip(game, toolById('vacuum'), item);
      for (let t = 0; t < 3 && item.hp > 0; t += DT) grip.step(suction(t), DT);
      expect(item.hp).toBe(0);
    }
    expect(game.damage).toBe(0);
  });

  it('every pimple can be opened right away and then squeezed', () => {
    const game = new Game(DON_POPI, 2);
    for (const item of game.items.filter((i) => i.kind === 'pimple')) {
      expect(gripWell(game, 'needle', item)).toBe('opened');
      expect(gripWell(game, 'fingers', item)).toBe('out');
    }
  });
});

describe('pore strip', () => {
  it('takes only shallow blackheads right under it', () => {
    const game = new Game(DON_POPI, 1);
    const item = find(game, 'blackhead', (i) => !isDeep(i));
    const caught = game.stripCatch(item);
    expect(caught).toContain(item);
    for (const i of caught) {
      expect(isDeep(i)).toBe(false);
      expect(isUnderStrip(i, item)).toBe(true);
    }
    expect(game.stripCatch({ x: item.x, y: item.y + STRIP.width })).not.toContain(item);
  });

  it('peels from the end the player pulls', () => {
    const at = { x: 500, y: 600 };
    const left = { x: 440, y: 600 };
    expect(stripPosition(left, at, 1)).toBeLessThan(0.5);
    expect(stripPosition(left, at, -1)).toBeGreaterThan(0.5);
  });
});

describe('paint tools', () => {
  it('the razor needs foam, a clean blade and a calm hand', () => {
    const game = new Game(DON_POPI, 1);
    const item = find(game, 'beard');
    const p = anchor(item);
    const stroke = (dt: number) => game.paint(toolById('razor'), p, { x: p.x, y: p.y + 10 }, dt);
    expect(stroke(DT).problem).toBe('dry');
    game.items.forEach((i) => i.kind === 'beard' && (i.prep = 1));
    expect(stroke(0.001).problem).toBe('fast');
    game.clog.razor = 1;
    expect(stroke(DT).problem).toBe('clogged');
    game.rinse('razor');
    expect(stroke(DT).touched).toContain(item);
    expect(item.hp).toBe(0);
  });

  it('the gauze needs gentle strokes and gets dirty', () => {
    const game = new Game(DON_POPI, 1);
    const item = find(game, 'crust');
    const wipe = (dt: number) => game.paint(toolById('gauze'), item, { x: item.x + 20, y: item.y }, dt);
    expect(wipe(0.001).problem).toBe('rough');
    expect(item.hp).toBe(1);
    for (let i = 0; i < 12; i++) wipe(DT * 2);
    expect(item.hp).toBe(0);
    expect(game.clog.gauze).toBeGreaterThan(0);
    game.clog.gauze = 1;
    game.items.filter((i) => i.kind === 'crust').forEach((i) => (i.hp = 1));
    expect(wipe(DT * 2).problem).toBe('clogged');
  });

  it('the cold roller calms irritated skin', () => {
    const game = new Game(DON_POPI, 1);
    game.hurt({ x: 400, y: 650 });
    for (let i = 0; i < 20; i++) game.paint(toolById('roller'), { x: 380, y: 650 }, { x: 420, y: 650 }, DT);
    expect(game.sores).toHaveLength(0);
  });

  it('refuses to hydrate dirty skin', () => {
    const game = new Game(DON_POPI, 1);
    const dust = find(game, 'dust');
    const spot = game.items
      .filter((i) => i.kind === 'hydration')
      .sort((a, b) => Math.hypot(a.x - dust.x, a.y - dust.y) - Math.hypot(b.x - dust.x, b.y - dust.y))[0];
    game.beginPaint();
    expect(game.paint(toolById('cream'), spot, { x: spot.x + 4, y: spot.y }, DT, 8).problem).toBe('dirty');
    expect(spot.hp).toBe(1);
  });
});

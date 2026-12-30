import { describe, expect, it } from 'vitest';
import { BRONTES, DON_POPI, ZIB } from '../src/character';
import type { UpgradeId } from '../src/contracts';
import { STARTER_TOOLS } from '../src/economy';
import { anchor, diagnose, Game, Grip, isDeep, suction } from '../src/game';
import { isUnderStrip, STRIP, stripPosition } from '../src/strip';
import { labelOf, GOALS, TOOLS, toolById } from '../src/tools';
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

  it('the starter set cleans everything Nico and Marta bring, and nose and ear hair', () => {
    const game = new Game(DON_POPI, 42);
    for (const kind of ['dust', 'crust', 'grime', 'brow', 'nose', 'ear', 'pimple', 'blackhead'] as const)
      for (const item of game.items.filter((i) => i.kind === kind)) {
        for (let i = 0; i < 400 && item.hp > 0; i++) {
          const { tool } = diagnose(item, STARTER_TOOLS);
          expect(STARTER_TOOLS).toContain(tool);
          if (toolById(tool).mode === 'grip') gripWell(game, tool, item);
          else paintWell(game, tool, item);
        }
        expect(item.hp, `${item.kind} #${item.id}`).toBe(0);
      }
    expect(game.damage).toBe(0);
  });

  it('beard and moustache always need more than one tool', () => {
    for (const tool of TOOLS) {
      const game = new Game(DON_POPI, 3, undefined, undefined, false);
      const sample = (['beard', 'mustache'] as const).flatMap((kind) => game.items.filter((i) => i.kind === kind).slice(0, 12));
      for (const item of sample)
        for (let i = 0; i < 60 && item.hp > 0; i++) {
          if (tool.mode === 'paint') paintWell(game, tool.id, item);
          else if (tool.mode === 'grip' && tool.kinds.includes(item.kind)) {
            gripWell(game, tool.id, item);
            break;
          }
        }
      const cleaned = new Set(game.items.filter((i) => i.hp <= 0).map((i) => i.kind));
      for (const kind of ['beard', 'mustache'] as const)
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
    for (const item of game.items.filter((i) => i.kind === 'blackhead' && !i.rare)) {
      const grip = new Grip(game, toolById('vacuum'), item);
      for (let t = 0; t < 3 && item.hp > 0; t += DT) grip.step(suction(t), DT);
      expect(item.hp).toBe(0);
    }
    expect(game.damage).toBe(0);
  });

  it('every pimple comes out at once, squeezed with the fingers or taken out with the extractor', () => {
    const game = new Game(DON_POPI, 2);
    const pimples = game.items.filter((i) => i.kind === 'pimple' && !i.rare);
    pimples.forEach((item, k) => expect(gripWell(game, k % 2 ? 'extractor' : 'fingers', item)).toBe('out'));
    expect(game.damage).toBe(0);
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

describe('diagnosis', () => {
  const game = new Game(DON_POPI, 1);
  const shallow = find(game, 'blackhead', (i) => !isDeep(i));
  const deep = find(game, 'blackhead', isDeep);

  it('suggests a tool the player owns', () => {
    expect(diagnose(shallow).tool).toBe('vacuum');
    expect(diagnose(deep).tool).toBe('extractor');
    for (const item of [shallow, deep]) {
      expect(diagnose(item, STARTER_TOOLS)).toMatchObject({ tool: 'fingers', advice: 'Apriétalo con los dedos' });
      expect(diagnose(item, [...STARTER_TOOLS, 'extractor']).tool).toBe('extractor');
      expect(diagnose(item, [...STARTER_TOOLS, 'vacuum']).tool).toBe('vacuum');
    }
    expect(diagnose(find(game, 'ear')).tool).toBe('trimmer');
    expect(diagnose(find(game, 'ear'), STARTER_TOOLS).tool).toBe('tweezers');
  });

  it('says the same with every tool as without a list', () => {
    const all = TOOLS.map((t) => t.id);
    for (const item of game.items) expect(diagnose(item, all)).toEqual(diagnose(item));
  });
});

describe('upgrades', () => {
  const play = (...upgrades: UpgradeId[]) => new Game(DON_POPI, 1, undefined, new Set(upgrades));

  it('firm tweezers never snap a hair nor hurt, they just stop pulling', () => {
    for (const kind of ['ingrown', 'brow', 'nose', 'ear'] as const) {
      const pull = (game: Game) => {
        const item = find(game, kind);
        item.open = true;
        item.hp = 0.5;
        const grip = new Grip(game, toolById('tweezers'), item);
        return { item, events: new Set(Array.from({ length: 120 }, () => grip.step(1.15, DT))) };
      };
      const plain = play();
      expect(pull(plain).events).toContain('snapped');
      expect(plain.damage).toBeGreaterThan(0);

      const firm = play('tweezers-firm');
      const { item, events } = pull(firm);
      expect([...events]).toEqual(['none']);
      expect(item.hp).toBe(0.5);
      expect(firm.damage).toBe(0);
      expect(gripWell(firm, 'tweezers', item)).toBe('out');
    }
  });

  it('firm tweezers do not make other tools any safer', () => {
    const game = play('tweezers-firm');
    const grip = new Grip(game, toolById('fingers'), find(game, 'blackhead'));
    expect(Array.from({ length: 60 }, () => grip.step(1, DT))).toContain('hurt');
  });

  it('the deep strip also takes deep blackheads', () => {
    const plain = play();
    const deep = play('strip-deep');
    const at = find(plain, 'blackhead', isDeep);
    expect(plain.stripCatch(at).some(isDeep)).toBe(false);
    const under = deep.items.filter((i) => i.kind === 'blackhead' && isUnderStrip(i, at));
    expect(under.some(isDeep)).toBe(true);
    expect(deep.stripCatch(at)).toEqual(under);
  });

  it('the double nozzle takes the closest blackhead too, if there is one within reach', () => {
    const gap = (a: Item, b: Item) => Math.hypot(a.x - b.x, a.y - b.y);
    const game = play('vacuum-double');
    const blackheads = game.items.filter((i) => i.kind === 'blackhead' && !i.rare);
    for (const item of blackheads) {
      const closest = blackheads.filter((i) => i !== item).sort((a, b) => gap(a, item) - gap(b, item))[0];
      const { companions } = new Grip(game, toolById('vacuum'), item);
      expect(companions).toEqual(gap(closest, item) <= 36 ? [closest] : []);
    }

    const item = blackheads.find((i) => new Grip(game, toolById('vacuum'), i).companions.length)!;
    const [second] = new Grip(game, toolById('vacuum'), item).companions;
    expect(gripWell(game, 'vacuum', item)).toBe('out');
    expect(game.tally('blackhead').done).toBe(2);
    expect(second.hp).toBe(0);
    for (const other of blackheads) if (other.hp > 0) expect(new Grip(game, toolById('vacuum'), other).companions).not.toContain(second);

    const plain = play();
    for (const i of plain.items.filter((i) => i.kind === 'blackhead')) expect(new Grip(plain, toolById('vacuum'), i).companions).toEqual([]);
    expect(new Grip(game, toolById('extractor'), blackheads.find((i) => i.hp > 0)!).companions).toEqual([]);
  });

  it('the wide razor covers 50% more and takes twice as long to fill up', () => {
    const razor = toolById('razor');
    const shave = (game: Game) => {
      game.items.forEach((i) => (i.prep = 1));
      const p = anchor(find(game, 'beard'));
      return game.paint(razor, p, { x: p.x, y: p.y + 10 }, DT).touched.length;
    };
    const plain = play();
    const wide = play('razor-wide');
    expect(plain.radiusOf(razor)).toBe(razor.radius);
    expect(wide.radiusOf(razor)).toBe(razor.radius * 1.5);
    for (const tool of TOOLS) if (tool.id !== 'razor') expect(wide.radiusOf(tool)).toBe(tool.radius);

    const [few, many] = [shave(plain), shave(wide)];
    expect(many).toBeGreaterThan(few);
    expect(plain.clog.razor).toBeCloseTo(few / 60);
    expect(wide.clog.razor).toBeCloseTo(many / 120);
  });

  it('the wide nozzle reaches further, and so do the other nozzles', () => {
    const vacuum = toolById('vacuum');
    const wide = play('vacuum-double', 'vacuum-wide');
    expect(wide.radiusOf(vacuum)).toBeCloseTo(vacuum.radius * 1.6);
    expect(play('vacuum-double').radiusOf(vacuum)).toBe(vacuum.radius);
    const blackheads = wide.items.filter((i) => i.kind === 'blackhead' && !i.rare);
    const gap = (a: Item, b: Item) => Math.hypot(a.x - b.x, a.y - b.y);
    const item = blackheads.find((i) => blackheads.some((o) => o !== i && gap(o, i) > 36 && gap(o, i) <= 36 * 1.6) && !blackheads.some((o) => o !== i && gap(o, i) <= 36))!;
    expect(new Grip(wide, vacuum, item).companions).toHaveLength(1);
    wide.upgrades = new Set(['vacuum-double']);
    expect(new Grip(wide, vacuum, item).companions).toEqual([]);
  });

  it('the triple nozzle takes the two closest blackheads within reach along with the one in hand', () => {
    const game = play('vacuum-double', 'vacuum-triple');
    const gap = (a: Item, b: Item) => Math.hypot(a.x - b.x, a.y - b.y);
    const blackheads = game.items.filter((i) => i.kind === 'blackhead' && !i.rare);
    for (const item of blackheads) {
      const near = blackheads.filter((i) => i !== item && gap(i, item) <= 36).sort((a, b) => gap(a, item) - gap(b, item));
      expect(new Grip(game, toolById('vacuum'), item).companions).toEqual(near.slice(0, 2));
    }
    const item = blackheads.find((i) => new Grip(game, toolById('vacuum'), i).companions.length === 2)!;
    expect(gripWell(game, 'vacuum', item)).toBe('out');
    expect(game.tally('blackhead').done).toBe(3);
  });

  it('the automatic vacuum never hurts, however hard or long, and still takes everything out', () => {
    const game = play('vacuum-double', 'vacuum-auto');
    for (const item of game.items.filter((i) => i.kind === 'blackhead' && !i.rare).slice(0, 30)) {
      if (item.hp <= 0) continue;
      const grip = new Grip(game, toolById('vacuum'), item);
      expect(grip.automatic).toBe(true);
      for (let t = 0; t < 4 && item.hp > 0; t += DT) grip.step(1.15, DT);
      expect(item.hp).toBe(0);
    }
    expect(game.damage).toBe(0);
    expect(new Grip(game, toolById('extractor'), find(game, 'blackhead', (i) => i.hp > 0)).automatic).toBe(false);
  });

  it('work on a restored game and can change halfway', () => {
    const saved = play().snapshot();
    const game = new Game(DON_POPI, 1, saved, new Set<UpgradeId>(['razor-wide']));
    expect(game.radiusOf(toolById('razor'))).toBe(45);
    game.upgrades = new Set();
    expect(game.radiusOf(toolById('razor'))).toBe(30);
  });
});

describe('tool labels', () => {
  it('tell the truth about upgraded tools', () => {
    const tweezers = toolById('tweezers');
    expect(labelOf(tweezers, ['razor-wide'])).toEqual({ name: 'Pinzas', hint: tweezers.hint, upgraded: false });
    const firm = labelOf(tweezers, ['razor-wide', 'tweezers-firm']);
    expect(firm).toMatchObject({ name: 'Pinzas firmes', upgraded: true });
    expect(firm.hint).toContain('ya no se corta');
  });

  it('add up every upgrade of the vacuum, named after the last one', () => {
    const vacuum = toolById('vacuum');
    expect(labelOf(vacuum, ['vacuum-double'])).toMatchObject({ name: 'Doble boquilla', upgraded: true });
    expect(labelOf(vacuum, ['vacuum-double']).hint).toContain('salen dos');
    const all = labelOf(vacuum, ['vacuum-auto', 'vacuum-double', 'vacuum-triple', 'vacuum-wide']);
    expect(all.name).toBe('Aspirador automático');
    for (const words of ['solo', 'más lejos', 'hasta tres']) expect(all.hint).toContain(words);
  });
});

describe('the cowbell of Brontes', () => {
  const bellOf = () => {
    const game = new Game(BRONTES, 1);
    return { game, bell: find(game, 'bell'), grip: new Grip(game, toolById('tweezers'), find(game, 'bell')) };
  };

  it('fights back: the right pull keeps moving', () => {
    const { grip } = bellOf();
    const middles = Array.from({ length: 240 }, () => {
      grip.step(0, DT);
      const [low, high] = grip.band;
      return (low + high) / 2;
    });
    expect(Math.max(...middles) - Math.min(...middles)).toBeGreaterThan(0.25);
    expect(grip.band[1] - grip.band[0]).toBeLessThan(0.2);
  });

  it('slides back in when the pull is not enough, and comes out when it follows the band', () => {
    const { game, bell, grip } = bellOf();
    for (let t = 0; t < 1.5; t += DT) grip.step((grip.band[0] + grip.band[1]) / 2, DT);
    const halfway = bell.hp;
    expect(halfway).toBeLessThan(1);
    expect(grip.step(0, DT)).toBe('sinking');
    for (let t = 0; t < 1; t += DT) grip.step(0, DT);
    expect(bell.hp).toBeGreaterThan(halfway);
    expect(gripWell(game, 'tweezers', bell)).toBe('out');
    expect(game.damage).toBe(0);
  });
});

describe('leftovers of food', () => {
  it('sit around the mouth of those from far away, and come off with the gauze or the tweezers', () => {
    const game = new Game(ZIB, 4);
    const food = game.items.filter((i) => i.kind === 'food');
    expect(food.length).toBeGreaterThanOrEqual(ZIB.amounts.food[0]);
    const [wiped, picked] = food;
    for (let k = 0; k < 40 && wiped.hp > 0; k++) {
      if (game.clog.gauze >= 1) game.rinse('gauze');
      game.paint(toolById('gauze'), { x: wiped.x - 10, y: wiped.y }, { x: wiped.x + 10, y: wiped.y }, DT * 3);
    }
    expect(wiped.hp).toBe(0);
    expect(gripWell(game, 'tweezers', picked)).toBe('out');
    expect(diagnose(picked, STARTER_TOOLS).tool).toBe('gauze');
    expect(new Game(DON_POPI, 4).items.some((i) => i.kind === 'food')).toBe(false);
  });
});

describe('peeling a strip', () => {
  const at = { x: 500, y: 600 };
  /** Three shallow blackheads under the strip, from left to right, and nothing else left. */
  const face = () => {
    const game = new Game(DON_POPI, 4);
    game.items.forEach((i) => (i.hp = 0));
    const pores = game.items.filter((i) => i.kind === 'blackhead').slice(0, 3);
    pores.forEach((i, k) => Object.assign(i, { hp: 1, seed: 0.1, x: at.x - 40 + k * 40, y: at.y }));
    return { game, pores };
  };

  it('lets go of each one as the edge passes, but the one that ends the visit only when it is off', () => {
    const { game, pores } = face();
    const pull = (peel: number) => game.stripReleases(at, 1, peel).map((i) => (game.clean(i, 'strip'), i));
    expect(pull(0.3)).toEqual([pores[0]]);
    expect(pull(0.6)).toEqual([pores[1]]);
    expect(pull(0.99)).toEqual([]);
    expect(game.finished).toBe(false);
    expect(pull(1)).toEqual([pores[2]]);
    expect(game.finished).toBe(true);
  });

  it('holds one back even when all come out at once, and none while something else is left', () => {
    const { game } = face();
    expect(game.stripReleases(at, 1, 0.95)).toHaveLength(2);
    game.items.find((i) => i.kind === 'pimple')!.hp = 1;
    expect(game.stripReleases(at, 1, 0.95)).toHaveLength(3);
  });
});

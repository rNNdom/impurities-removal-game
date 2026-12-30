import { describe, expect, it } from 'vitest';
import { canServe, characterOf } from '../src/career';
import { CLIENTS } from '../src/clients';
import { collectionView, collectItems, JAR_KINDS } from '../src/collection';
import type { ClientId, Profile, Stars } from '../src/contracts';
import { buy, clientsBefore, itemState, missingTools, payFor, recordVisit, SHOP, STARTER_TOOLS } from '../src/economy';
import { newProfile } from '../src/profile';
import { generateRares } from '../src/rares';
import { createRng } from '../src/rng';
import { DECOR, decorate } from '../src/decor';
import { GOALS, TOOLS } from '../src/tools';
import type { GoalKind, Item, Rare } from '../src/types';

/** Those who come without any decoration. */
const LOCALS = CLIENTS.filter((c) => !c.lure);
const client = (id: ClientId) => CLIENTS.find((c) => c.id === id)!;
const item = (id: string) => SHOP.find((i) => i.id === id)!;
const rich = (): Profile => ({ ...newProfile(), coins: 5000 });

/** What each client brings, as in docs/plan-etapa-1.md. */
/** Only on faces with something to open. */
const HIDDEN: GoalKind[] = ['sebum', 'stone', 'comb', 'monocle', 'bell', 'spore', 'shroom', 'boil', 'duck'];
const KINDS: Record<ClientId, GoalKind[]> = {
  nico: ['blackhead', 'pimple', 'dust'],
  marta: ['dust', 'crust', 'grime', 'blackhead', 'brow'],
  anselmo: ['ear', 'nose', 'brow', 'hydration', 'blackhead'],
  tomas: ['beard', 'mustache', 'brow', 'ingrown', 'pimple'],
  'don-popi': GOALS.map((g) => g.kind).filter((k) => !HIDDEN.includes(k)),
  zib: ['dust', 'crust', 'pimple', 'blackhead', 'sebum', 'stone'],
  seta: ['blackhead', 'pimple', 'crust', 'dust', 'hydration', 'spore', 'shroom'],
  vlado: ['crust', 'brow', 'nose', 'ear', 'pimple', 'blackhead', 'hydration', 'sebum', 'stone', 'comb', 'monocle'],
  brontes: ['blackhead', 'pimple', 'ingrown', 'beard', 'nose', 'crust', 'grime', 'sebum', 'stone', 'bell'],
  triz: ['blackhead', 'pimple', 'ingrown', 'beard', 'nose', 'ear', 'crust', 'dust', 'hydration', 'sebum', 'stone', 'boil', 'duck'],
};

describe('payment', () => {
  it('depends on the stars, in whole coins', () => {
    const nico = client('nico');
    expect(payFor(nico, 3, 2)).toEqual({ base: 45, tip: 0, total: 45 });
    expect(payFor(nico, 2, 10)).toEqual({ base: 36, tip: 0, total: 36 });
    expect(payFor(nico, 1, 30)).toEqual({ base: 23, tip: 0, total: 23 });
    const odd = payFor({ ...nico, pay: 77 }, 2, 0);
    expect(Object.values(odd).every(Number.isInteger)).toBe(true);
    expect(odd.total).toBe(odd.base + odd.tip);
  });

  it('adds a tip only when the skin was never hurt', () => {
    expect(payFor(client('don-popi'), 3, 0)).toEqual({ base: 280, tip: 56, total: 336 });
    expect(payFor(client('don-popi'), 3, 1).tip).toBe(0);
  });

  it('adds 10 for each find, 40 when golden, whatever the stars', () => {
    const plain: Rare = { id: 'giant', golden: false, size: 100 };
    const golden: Rare = { ...plain, golden: true };
    expect(payFor(client('nico'), 1, 30, { finds: [plain, golden], bestCombo: 0 })).toEqual({ base: 23, tip: 0, finds: 50, combo: 0, total: 73 });
    expect(payFor(client('nico'), 3, 0, { finds: [], bestCombo: 0 })).toEqual({ base: 45, tip: 9, finds: 0, combo: 0, total: 54 });
  });

  it('adds 5% of the full pay for each step of the longest run', () => {
    const combo = (id: ClientId, bestCombo: number) => payFor(client(id), 1, 30, { finds: [], bestCombo }).combo;
    expect([4, 5, 12, 25, 45, 70, 500].map((n) => combo('nico', n))).toEqual([0, 2, 5, 7, 9, 11, 11]);
    expect(combo('don-popi', 70)).toBe(70);
    expect(combo('anselmo', 5)).toBe(3);
  });
});

describe('missing tools', () => {
  it('the starter set is enough for Nico and Marta, and for nobody else', () => {
    const open = LOCALS.filter((c) => !missingTools(KINDS[c.id], STARTER_TOOLS).length).map((c) => c.id);
    expect(open).toEqual(['nico', 'marta']);
    expect(missingTools(KINDS.anselmo, STARTER_TOOLS)).toEqual(['cream']);
    expect(missingTools(KINDS.tomas, STARTER_TOOLS)).toEqual(['foam', 'razor']);
    expect(missingTools(KINDS['don-popi'], STARTER_TOOLS)).toEqual(['foam', 'razor', 'cream']);
  });

  it('suggests a single tool when several would do: the cheapest', () => {
    expect(missingTools(['nose', 'ear'], [])).toEqual(['trimmer']);
    expect(missingTools(['blackhead'], [])).toEqual(['extractor']);
    for (const tool of ['fingers', 'extractor', 'vacuum'] as const) expect(missingTools(['blackhead'], [tool])).toEqual([]);
    expect(missingTools(['blackhead'], ['strip'])).toEqual(['extractor']);
  });

  it('does not suggest an alternative that another need already covers', () => {
    expect(missingTools(['nose', 'brow'], [])).toEqual(['tweezers']);
    expect(missingTools(['pimple', 'boil'], [])).toEqual(['fingers']);
    expect(missingTools(['blackhead', 'pimple'], ['extractor'])).toEqual([]);
  });
});

describe('shop', () => {
  it('sells every tool outside the starter set, once', () => {
    const all = [...STARTER_TOOLS, ...SHOP.flatMap((i) => i.tools)];
    expect([...all].sort()).toEqual(TOOLS.map((t) => t.id).sort());
    expect(new Set(SHOP.map((i) => i.id)).size).toBe(SHOP.length);
  });

  it('buys without touching the original profile', () => {
    const before = { ...rich(), coins: 130 };
    const copy = structuredClone(before);
    const after = buy(before, 'shaving-kit')!;
    expect(before).toEqual(copy);
    expect(after.coins).toBe(0);
    expect(after.tools).toEqual([...STARTER_TOOLS, 'foam', 'razor']);
    expect(itemState(after, item('shaving-kit'))).toBe('owned');
  });

  it('refuses what is unknown, too expensive, locked or already owned', () => {
    expect(buy(rich(), 'jetpack')).toBeNull();
    expect(buy({ ...newProfile(), coins: 69 }, 'trimmer')).toBeNull();
    expect(itemState({ ...newProfile(), coins: 69 }, item('trimmer'))).toBe('unaffordable');
    expect(buy(rich(), 'vacuum-double')).toBeNull();
    expect(itemState(rich(), item('vacuum-double'))).toBe('locked');
    const vacuum = buy(rich(), 'vacuum')!;
    expect(buy(vacuum, 'vacuum')).toBeNull();
    expect(itemState(vacuum, item('vacuum-double'))).toBe('available');
    const double = buy(vacuum, 'vacuum-double')!;
    expect(double.upgrades).toEqual(['vacuum-double']);
    expect(buy(double, 'vacuum-double')).toBeNull();
  });

  it('sells what builds on the double nozzle only once it is owned', () => {
    const vacuum = buy(rich(), 'vacuum')!;
    for (const id of ['vacuum-wide', 'vacuum-triple', 'vacuum-auto']) {
      expect(itemState(vacuum, item(id)), id).toBe('locked');
      expect(buy(vacuum, id)).toBeNull();
    }
    let profile = buy(vacuum, 'vacuum-double')!;
    for (const id of ['vacuum-wide', 'vacuum-triple', 'vacuum-auto']) profile = buy(profile, id)!;
    expect(profile.upgrades).toEqual(['vacuum-double', 'vacuum-wide', 'vacuum-triple', 'vacuum-auto']);
  });

  it('sells neither needle nor spatula any more: the gauze wipes sebum and nothing is opened before squeezing', () => {
    const tools = [...STARTER_TOOLS, ...SHOP.flatMap((i) => i.tools)];
    expect(tools).not.toContain('needle');
    expect(tools).not.toContain('scraper');
    expect(missingTools(['sebum'], STARTER_TOOLS)).toEqual(['clamp']);
    expect(missingTools(['pimple', 'ingrown', 'food'], STARTER_TOOLS)).toEqual([]);
  });
});

describe('visits', () => {
  it('add up, and keep the best rating', () => {
    const start = newProfile();
    const once = recordVisit(start, 'nico', 3, payFor(client('nico'), 3, 0));
    const twice = recordVisit(once, 'nico', 1, payFor(client('nico'), 1, 25));
    expect(start).toEqual(newProfile());
    expect(once).toMatchObject({ coins: 54, visits: { nico: { count: 1, bestStars: 3 } } });
    expect(twice).toMatchObject({ coins: 77, visits: { nico: { count: 2, bestStars: 3 } } });
    expect(recordVisit(recordVisit(start, 'nico', 1, payFor(client('nico'), 1, 25)), 'nico', 2, payFor(client('nico'), 2, 9)).visits.nico)
      .toEqual({ count: 2, bestStars: 2 });
  });
});

describe('progression', () => {
  /** Serves random available clients and buys at random until nothing is left to buy. */
  function play(seed: number, rate: (roll: number) => [Stars, number]): number {
    const rng = createRng(seed);
    const pick = <T>(list: T[]) => list[Math.floor(rng() * list.length)];
    let profile = newProfile();
    let visits = 0;
    while (SHOP.some((i) => itemState(profile, i) !== 'owned')) {
      const open = LOCALS.filter((c) => !missingTools(KINDS[c.id], profile.tools).length);
      expect(open.length).toBeGreaterThan(0);
      const next = pick(open);
      const [stars, damage] = rate(rng());
      profile = recordVisit(profile, next.id, stars, payFor(next, stars, damage));
      expect(++visits, 'visits').toBeLessThan(300);
      for (;;) {
        const options = SHOP.filter((i) => itemState(profile, i) === 'available');
        if (!options.length) break;
        profile = buy(profile, pick(options).id)!;
      }
    }
    return visits;
  }

  const average = (rate: (roll: number) => [Stars, number]) =>
    Array.from({ length: 500 }, (_, seed) => play(seed, rate)).reduce((a, b) => a + b) / 500;

  it('serving only available clients always ends up buying the whole shop', () => {
    const worst = average(() => [1, 30]);
    const mixed = average((roll) => (roll < 0.2 ? [3, 0] : roll < 0.5 ? [3, 3] : roll < 0.85 ? [2, 12] : [1, 30]));
    const best = average(() => [3, 0]);
    expect(best).toBeLessThan(mixed);
    expect(mixed).toBeLessThan(worst);
  });
});

describe('pace of stage 2', () => {
  /** What can be taken out one by one and counts for a run. */
  const RUN_KINDS: GoalKind[] = ['blackhead', 'pimple', 'ingrown', 'brow', 'nose', 'ear'];
  const middle = (id: ClientId, kinds: GoalKind[]) =>
    kinds.reduce((sum, kind) => sum + Math.round(characterOf(client(id)).amounts[kind].reduce((a, b) => a + b) / 2), 0);

  /** Longest stretch without a slip when `slips` of them fall anywhere among `length` extractions. */
  function longestRun(rng: () => number, length: number, slips: number): number {
    const cuts = [0, ...Array.from({ length: slips }, () => Math.floor(rng() * length)), length].sort((a, b) => a - b);
    return Math.max(...cuts.slice(1).map((c, i) => c - cuts[i]));
  }

  /** Average player: a fifth of visits flawless, most of the rest with a few slips. */
  const rate = (roll: number): [Stars, number] => (roll < 0.2 ? [3, 0] : roll < 0.5 ? [3, 3] : roll < 0.85 ? [2, 12] : [1, 30]);

  function career(seed: number, extras: boolean) {
    const rng = createRng(seed);
    const pick = <T>(list: T[]) => list[Math.floor(rng() * list.length)];
    let profile = newProfile();
    const at = { shop: 0, jar: 0, album: 0, golden: 0 };
    for (let visit = 1; Object.values(at).some((v) => !v); visit++) {
      expect(visit).toBeLessThan(2000);
      const next = pick(LOCALS.filter((c) => !clientsBefore(profile, c).length && !missingTools(KINDS[c.id], profile.tools).length));
      const [stars, damage] = rate(rng());
      const finds = generateRares(characterOf(next), Math.floor(rng() * 2 ** 32), []).map((i): Item => ({ ...i, hp: 0 }));
      const bestCombo = longestRun(rng, middle(next.id, RUN_KINDS), damage);
      const pay = payFor(next, stars, damage, extras ? { finds: finds.map((i) => i.rare!), bestCombo } : undefined);
      profile = recordVisit(profile, next.id, stars, pay);
      profile.collection = collectItems(profile.collection, finds, bestCombo);
      const rest = JAR_KINDS.reduce((sum, kind) => sum + middle(next.id, [kind]), 0);
      profile.collection.jar.dust = (profile.collection.jar.dust ?? 0) + rest;
      for (;;) {
        const options = SHOP.filter((i) => itemState(profile, i) === 'available');
        if (!options.length) break;
        profile = buy(profile, pick(options).id)!;
      }
      const view = collectionView(profile.collection);
      if (SHOP.every((i) => itemState(profile, i) === 'owned')) at.shop ||= visit;
      if (view.jars.length > 1) at.jar ||= visit;
      if (view.album.every((a) => a.found)) at.album ||= visit;
      if (view.album.some((a) => a.golden)) at.golden ||= visit;
    }
    return at;
  }

  it('fills the shop a bit sooner, and the shelf and the album along the way', () => {
    const runs = Array.from({ length: 400 }, (_, seed) => career(seed, true));
    const plain = Array.from({ length: 400 }, (_, seed) => career(seed, false));
    const average = (list: typeof runs, key: keyof (typeof runs)[0]) => list.reduce((sum, r) => sum + r[key], 0) / list.length;
    const [before, now] = [average(plain, 'shop'), average(runs, 'shop')];
    expect(now).toBeLessThan(before);
    expect(now).toBeGreaterThan(before * 0.7);
    expect(average(runs, 'jar')).toBeLessThan(3);
    expect(average(runs, 'album')).toBeLessThan(20);
    expect(average(runs, 'golden')).toBeLessThan(20);
  });
});

describe('pace of the whole game', () => {
  /**
   * Meets whoever is new, otherwise serves anybody, and saves up for the cheapest thing left: tools and their upgrades first,
   * then what attracts somebody, and last of all what only builds on another upgrade.
   */
  function career(seed: number) {
    const rng = createRng(seed);
    const lures = CLIENTS.map((c) => c.lure);
    let profile = newProfile();
    let met = 0;
    for (let visit = 1; ; visit++) {
      expect(visit).toBeLessThan(500);
      const open = CLIENTS.filter((c) => canServe(profile, c));
      const next = open.find((c) => !profile.visits[c.id]) ?? open[Math.floor(rng() * open.length)];
      const roll = rng();
      const [stars, damage]: [Stars, number] = roll < 0.3 ? [3, 0] : roll < 0.8 ? [3, 3] : [2, 12];
      const finds = generateRares(characterOf(next), Math.floor(rng() * 2 ** 32), []).map((i) => i.rare!);
      profile = recordVisit(profile, next.id, stars, payFor(next, stars, damage, { finds, bestCombo: damage ? 30 : 70 }));
      if (CLIENTS.every((c) => profile.visits[c.id])) met ||= visit;
      for (;;) {
        const wanted = [
          ...SHOP.filter((i) => !['owned', 'locked'].includes(itemState(profile, i))).map((i) => ({ ...i, turn: i.after ? 2 : 0 })),
          ...DECOR.filter((d) => !profile.decor.owned.includes(d.id)).map((d) => ({ ...d, turn: lures.includes(d.id) ? 1 : 2 })),
        ].sort((a, b) => a.turn - b.turn || a.price - b.price);
        if (!wanted.length) return { met, all: visit };
        const after = buy(profile, wanted[0].id) ?? decorate(profile, wanted[0].id);
        if (!after) break;
        profile = after;
      }
    }
  }

  it('meeting everybody and buying everything takes a good while, but not forever', () => {
    const runs = Array.from({ length: 100 }, (_, seed) => career(seed));
    const average = (key: 'met' | 'all') => runs.reduce((sum, r) => sum + r[key], 0) / runs.length;
    expect(average('met')).toBeGreaterThan(20);
    expect(average('met')).toBeLessThan(40);
    expect(average('all')).toBeGreaterThan(30);
    expect(average('all')).toBeLessThan(55);
  });

  it('those from far away do not pay much more for each impurity than the hard case of the neighbourhood', () => {
    const each = (id: ClientId) => client(id).pay / Object.values(characterOf(client(id)).amounts).reduce((sum, [a, b]) => sum + (a + b) / 2, 0);
    for (const c of CLIENTS.filter((c) => c.lure)) expect(each(c.id) / each('don-popi'), c.id).toBeLessThan(2.2);
  });
});

describe('clients', () => {
  it('are five from the neighbourhood and five from far away, with something to say for every rating', () => {
    expect(CLIENTS.map((c) => [c.id, c.pay])).toEqual([['nico', 45], ['marta', 50], ['anselmo', 65], ['tomas', 80], ['don-popi', 280],
      ['zib', 120], ['seta', 110], ['vlado', 140], ['brontes', 180], ['triz', 280]]);
    for (const c of CLIENTS) for (const text of [c.story, c.request, ...(c.lure ? [c.rumour!] : []), ...Object.values(c.thanks)]) expect(text.length).toBeGreaterThan(10);
  });
});

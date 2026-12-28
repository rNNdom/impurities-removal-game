import { describe, expect, it } from 'vitest';
import { CLIENTS } from '../src/clients';
import type { ClientId, Profile, Stars } from '../src/contracts';
import { buy, itemState, missingTools, payFor, recordVisit, SHOP, STARTER_TOOLS } from '../src/economy';
import { newProfile } from '../src/profile';
import { createRng } from '../src/rng';
import { GOALS, TOOLS } from '../src/tools';
import type { GoalKind } from '../src/types';

const client = (id: ClientId) => CLIENTS.find((c) => c.id === id)!;
const item = (id: string) => SHOP.find((i) => i.id === id)!;
const rich = (): Profile => ({ ...newProfile(), coins: 5000 });

/** What each client brings, as in docs/plan-etapa-1.md. */
const KINDS: Record<ClientId, GoalKind[]> = {
  nico: ['blackhead', 'pimple', 'dust'],
  marta: ['dust', 'crust', 'grime', 'blackhead', 'brow'],
  anselmo: ['ear', 'nose', 'brow', 'hydration', 'blackhead'],
  tomas: ['beard', 'mustache', 'brow', 'ingrown', 'pimple'],
  'don-popi': GOALS.map((g) => g.kind),
};

describe('payment', () => {
  it('depends on the stars, in whole coins', () => {
    const nico = client('nico');
    expect(payFor(nico, 3, 2)).toEqual({ base: 60, tip: 0, total: 60 });
    expect(payFor(nico, 2, 10)).toEqual({ base: 48, tip: 0, total: 48 });
    expect(payFor(nico, 1, 30)).toEqual({ base: 30, tip: 0, total: 30 });
    const odd = payFor({ ...nico, pay: 77 }, 2, 0);
    expect(Object.values(odd).every(Number.isInteger)).toBe(true);
    expect(odd.total).toBe(odd.base + odd.tip);
  });

  it('adds a tip only when the skin was never hurt', () => {
    expect(payFor(client('don-popi'), 3, 0)).toEqual({ base: 450, tip: 90, total: 540 });
    expect(payFor(client('don-popi'), 3, 1).tip).toBe(0);
  });
});

describe('missing tools', () => {
  it('the starter set is enough for Nico and Marta, and for nobody else', () => {
    const open = CLIENTS.filter((c) => !missingTools(KINDS[c.id], STARTER_TOOLS).length).map((c) => c.id);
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
    expect(missingTools(['blackhead', 'pimple'], ['needle'])).toEqual(['fingers']);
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
});

describe('visits', () => {
  it('add up, and keep the best rating', () => {
    const start = newProfile();
    const once = recordVisit(start, 'nico', 3, payFor(client('nico'), 3, 0));
    const twice = recordVisit(once, 'nico', 1, payFor(client('nico'), 1, 25));
    expect(start).toEqual(newProfile());
    expect(once).toMatchObject({ coins: 72, visits: { nico: { count: 1, bestStars: 3 } } });
    expect(twice).toMatchObject({ coins: 102, visits: { nico: { count: 2, bestStars: 3 } } });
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
      const open = CLIENTS.filter((c) => !missingTools(KINDS[c.id], profile.tools).length);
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

describe('clients', () => {
  it('are the five of the plan, with something to say for every rating', () => {
    expect(CLIENTS.map((c) => [c.id, c.pay])).toEqual([['nico', 60], ['marta', 80], ['anselmo', 130], ['tomas', 150], ['don-popi', 450]]);
    for (const c of CLIENTS) for (const text of [c.story, c.request, ...Object.values(c.thanks)]) expect(text.length).toBeGreaterThan(10);
  });
});

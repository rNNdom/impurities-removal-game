import { beforeEach, describe, expect, it, vi } from 'vitest';
import { payFor, recordVisit, STARTER_TOOLS } from '../src/economy';
import { CLIENTS } from '../src/clients';
import { loadProfile, newProfile, saveProfile, veteranProfile } from '../src/profile';
import { TOOLS } from '../src/tools';

const KEY = 'popina:profile';

describe('profile', () => {
  let data: Map<string, string>;
  beforeEach(() => {
    data = new Map();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => void data.set(k, v),
    });
  });
  const store = (changes: object) => data.set(KEY, JSON.stringify({ ...newProfile(), ...changes }));

  it('starts with the starter set and no coins', () => {
    expect(newProfile()).toMatchObject({ coins: 0, tools: STARTER_TOOLS, upgrades: [], visits: {} });
    newProfile().tools.push('vacuum');
    expect(newProfile().tools).toEqual(STARTER_TOOLS);
  });

  it('veterans keep every tool, without upgrades', () => {
    expect(veteranProfile()).toMatchObject({ coins: 0, tools: TOOLS.map((t) => t.id), upgrades: [], visits: {}, veteran: true });
  });

  it('comes back as it was saved', () => {
    const profile = recordVisit({ ...veteranProfile(), upgrades: ['razor-wide'] }, 'nico', 2, payFor(CLIENTS[0], 2, 8));
    expect(saveProfile(profile)).toBe(true);
    expect(loadProfile()).toEqual(profile);
  });

  it('keeps only the receipts that make sense', () => {
    const receipt = { visit: 'nico:1', stars: 3 as const, damage: 0, payment: { base: 60, tip: 12, total: 72 } };
    store({ receipts: 7 });
    expect(loadProfile()!.receipts).toEqual([]);
    for (const bad of [null, 7, {}, { ...receipt, stars: 4 }, { ...receipt, payment: null }, { ...receipt, payment: { base: 1 } }]) {
      store({ receipts: [bad, receipt] });
      expect(loadProfile()!.receipts).toEqual([receipt]);
    }
  });

  it('reads receipts from before and after there were finds and combos', () => {
    const old = { visit: 'nico:1', stars: 3 as const, damage: 0, payment: { base: 60, tip: 12, total: 72 } };
    const recent = { ...old, visit: 'nico:2', payment: { base: 60, tip: 12, finds: 15, combo: 0, total: 87 } };
    store({ receipts: [recent, old] });
    expect(loadProfile()!.receipts).toEqual([recent, old]);
    // It still proves that the visit was paid for
    store({ receipts: [{ ...recent, payment: { ...recent.payment, finds: 'x', combo: -1 } }] });
    expect(loadProfile()!.receipts).toEqual([{ ...recent, payment: { base: 60, tip: 12, total: 87 } }]);
  });

  it('a damaged collection costs neither coins nor the rest of it', () => {
    for (const collection of [undefined, null, 7, 'x', [], { jar: 7, album: [null], bestCombo: '9' }]) {
      store({ coins: 340, collection });
      expect(loadProfile(), JSON.stringify(collection)).toMatchObject({ coins: 340, collection: newProfile().collection });
    }
    store({ coins: 340, collection: { jar: { dust: 12, ear: 'x' }, album: { giant: { count: 1, golden: 0, record: 120 }, fossil: 4 }, bestCombo: null } });
    expect(loadProfile()).toMatchObject({
      coins: 340,
      collection: { jar: { dust: 12 }, album: { giant: { count: 1, golden: 0, record: 120 } }, bestCombo: 0 },
    });
  });

  it('ignores missing, corrupt or outdated profiles', () => {
    expect(loadProfile()).toBeNull();
    for (const text of ['{oops', 'null', '7', '"hi"', '[]', '{}']) {
      data.set(KEY, text);
      expect(loadProfile(), text).toBeNull();
    }
    for (const bad of [{ version: -1 }, { coins: -5 }, { coins: 1.5 }, { coins: '90' }, { coins: null }, { tools: 'brush' }, { upgrades: null }]) {
      store(bad);
      expect(loadProfile(), JSON.stringify(bad)).toBeNull();
    }
  });

  it('drops only the parts it does not understand', () => {
    store({
      coins: 90,
      tools: ['cream', 'cream', 'chainsaw', null],
      upgrades: ['strip-deep', 'turbo'],
      visits: { nico: { count: 2, bestStars: 3 }, marta: { count: 1, bestStars: 9 }, tomas: null, ghost: { count: 1, bestStars: 1 } },
    });
    const loaded = loadProfile()!;
    expect(loaded.coins).toBe(90);
    expect([...loaded.tools].sort()).toEqual([...STARTER_TOOLS, 'cream'].sort());
    expect(loaded.upgrades).toEqual(['strip-deep']);
    expect(loaded.visits).toEqual({ nico: { count: 2, bestStars: 3 } });
    store({ visits: null });
    expect(loadProfile()!.visits).toEqual({});
  });

  it('survives blocked storage', () => {
    const blocked = () => {
      throw new Error('blocked');
    };
    vi.stubGlobal('localStorage', { getItem: blocked, setItem: blocked });
    expect(loadProfile()).toBeNull();
    expect(saveProfile(newProfile())).toBe(false);
  });
});

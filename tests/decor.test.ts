import { beforeEach, describe, expect, it, vi } from 'vitest';
import { canServe, hubView, redecorate, resumeCareer, type Career } from '../src/career';
import { clientById, CLIENTS } from '../src/clients';
import type { DecorId, Profile } from '../src/contracts';
import { DECOR, decorate, decorCards, newDecor } from '../src/decor';
import { loadProfile, newProfile, saveProfile, veteranProfile } from '../src/profile';
import { TOOLS } from '../src/tools';
import { fakeStorage } from './helpers';

const PROFILE = 'popina:profile';
let data: Map<string, string>;
beforeEach(() => {
  data = new Map();
  vi.stubGlobal('localStorage', fakeStorage(data));
});

const rich = (): Profile => ({ ...newProfile(), coins: 10_000, tools: TOOLS.map((t) => t.id) });
const career = (profile: Profile): Career => ({ profile, game: null, unsaved: false, visitUnsaved: false });
const stateOf = (profile: Profile, id: DecorId) => decorCards(profile).find((d) => d.id === id)!.state;

describe('decoration', () => {
  it('goes up as soon as it is bought, taking the place of what was there', () => {
    const before = rich();
    const copy = structuredClone(before);
    const neon = decorate(before, 'neon')!;
    expect(before).toEqual(copy);
    expect(neon.coins).toBe(10_000 - 250);
    expect(neon.decor.placed).toEqual({ wall: 'wall-mint', sign: 'neon' });
    const mirror = decorate(neon, 'mirror')!;
    expect(mirror.decor.placed.sign).toBe('mirror');
    expect(stateOf(mirror, 'neon')).toBe('stored');
  });

  it('comes down and goes back up for free', () => {
    const up = decorate(rich(), 'cactus')!;
    const down = decorate(up, 'cactus')!;
    expect(down.decor).toEqual({ owned: ['wall-mint', 'cactus'], placed: { wall: 'wall-mint' } });
    const again = decorate(down, 'cactus')!;
    expect(again.decor).toEqual(up.decor);
    expect(again.coins).toBe(up.coins);
  });

  it('never leaves the place without a wall', () => {
    expect(decorate(rich(), 'wall-mint')).toBeNull();
    const wood = decorate(rich(), 'wall-wood')!;
    expect(decorate(wood, 'wall-wood')).toBeNull();
    expect(decorate(wood, 'wall-mint')!.decor.placed.wall).toBe('wall-mint');
  });

  it('refuses what is unknown or too expensive', () => {
    expect(decorate(rich(), 'jacuzzi')).toBeNull();
    expect(decorate({ ...rich(), coins: 249 }, 'neon')).toBeNull();
    expect(stateOf({ ...rich(), coins: 249 }, 'neon')).toBe('unaffordable');
    expect(stateOf({ ...rich(), coins: 250 }, 'neon')).toBe('available');
  });

  it('is saved, and profiles from before it start with the usual tiles', () => {
    const profile = decorate({ ...newProfile(), coins: 900 }, 'lava')!;
    saveProfile(profile);
    expect(loadProfile()).toMatchObject({ coins: 0, decor: profile.decor });
    const { decor: _, ...old } = { ...newProfile(), coins: 77 };
    data.set(PROFILE, JSON.stringify(old));
    expect(loadProfile()).toMatchObject({ coins: 77, decor: newDecor() });
  });

  it('drops what makes no sense without losing the rest', () => {
    const odd = { owned: ['neon', 'jacuzzi', 3], placed: { wall: 'wall-stars', sign: 'neon', corner: 'neon', light: 'lava', roof: 'neon' } };
    data.set(PROFILE, JSON.stringify({ ...newProfile(), coins: 5, decor: odd }));
    expect(loadProfile()).toMatchObject({ coins: 5, decor: { owned: ['wall-mint', 'neon'], placed: { wall: 'wall-mint', sign: 'neon' } } });
    for (const decor of [null, 7, 'x', { owned: 'neon', placed: null }]) {
      data.set(PROFILE, JSON.stringify({ ...newProfile(), coins: 5, decor }));
      expect(loadProfile()).toMatchObject({ coins: 5, decor: newDecor() });
    }
  });
});

describe('those from far away', () => {
  const strangers = CLIENTS.filter((c) => c.lure);

  it('are each drawn by a piece of their own that is on sale', () => {
    expect(new Set(strangers.map((c) => c.lure)).size).toBe(5);
    for (const c of strangers) expect(DECOR.find((d) => d.id === c.lure)!.price, c.id).toBeGreaterThan(0);
  });

  it('stay a rumour until then, whatever the tools and also for veterans', () => {
    for (const profile of [rich(), veteranProfile()])
      for (const c of strangers) {
        expect(canServe(profile, c), c.id).toBe(false);
        const card = hubView(career(profile), new Map([[c.id, {} as HTMLCanvasElement]])).clients.find((k) => k.id === c.id)!;
        expect(card).toMatchObject({ away: true, stranger: true, request: c.rumour, portrait: undefined });
        expect(JSON.stringify({ ...card, id: null })).not.toContain(c.name);
      }
  });

  it('come once it is bought, and keep coming after it is taken down', () => {
    for (const c of strangers) {
      const up = decorate(rich(), c.lure!)!;
      const down = decorate(up, c.lure!)!;
      for (const profile of [up, down]) {
        expect(canServe(profile, c), c.id).toBe(true);
        expect(hubView(career(profile), new Map()).clients.filter((k) => k.stranger && !k.away).map((k) => k.name)).toEqual([c.name]);
      }
    }
  });

  it('do not keep Don Popi waiting', () => {
    const visits = Object.fromEntries(['nico', 'marta', 'anselmo', 'tomas'].map((id) => [id, { count: 1, bestStars: 3 as const }]));
    expect(canServe({ ...rich(), visits }, clientById('don-popi'))).toBe(true);
  });

  it('are remembered between sessions', () => {
    saveProfile(rich());
    const now = resumeCareer();
    redecorate(now, 'ferns');
    expect(canServe(resumeCareer().profile, clientById('seta'))).toBe(true);
  });
});

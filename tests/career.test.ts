import { beforeEach, describe, expect, it, vi } from 'vitest';
import { canServe, characterOf, hubView, isPaid, kindsOf, resumeCareer, settle, startVisit } from '../src/career';
import { DON_POPI } from '../src/character';
import { clientById, CLIENTS } from '../src/clients';
import type { ClientId, Profile } from '../src/contracts';
import { missingTools, payFor, recordVisit, STARTER_TOOLS } from '../src/economy';
import { diagnose, Game } from '../src/game';
import { loadProfile, newProfile, saveProfile, veteranProfile } from '../src/profile';
import { clearSave, saveGame } from '../src/storage';
import { TOOLS } from '../src/tools';

const SAVE = 'popina:save';
const PROFILE = 'popina:profile';
const NOBODY = new Map<ClientId, string>();
const others = CLIENTS.filter((c) => !c.comesLast);

let data: Map<string, string>;
beforeEach(() => {
  data = new Map();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
  });
});

const wipe = (game: Game, keep = 0) => game.items.filter((i) => i.kind !== 'browcore').slice(keep).forEach((i) => (i.hp = 0));
const visited = (profile: Profile, ids: ClientId[]) =>
  ids.reduce((p, id) => recordVisit(p, id, 1, payFor(clientById(id), 1, 20)), profile);
const card = (profile: Profile, id: ClientId, game: Game | null = null) =>
  hubView({ profile, game }, NOBODY).clients.find((c) => c.id === id)!;

describe('the starter set', () => {
  it('cleans everything the real Nico and Marta bring', () => {
    for (const id of ['nico', 'marta'] as const) {
      const client = clientById(id);
      expect(missingTools(kindsOf(characterOf(client)), STARTER_TOOLS), id).toEqual([]);
      expect(canServe(newProfile(), client), id).toBe(true);
      for (let seed = 1; seed <= 20; seed++)
        for (const item of new Game(characterOf(client), seed).items) {
          if (item.kind === 'browcore') continue;
          for (const open of [false, true]) expect(STARTER_TOOLS, item.kind).toContain(diagnose({ ...item, open }, STARTER_TOOLS).tool);
        }
    }
  });

  it('is not enough for anyone else', () => {
    for (const id of ['anselmo', 'tomas', 'don-popi'] as const) expect(canServe(newProfile(), clientById(id)), id).toBe(false);
  });

  it('kinds announced for each client are the ones generated', () => {
    for (const client of CLIENTS) {
      const kinds = kindsOf(characterOf(client));
      const found = new Set(new Game(characterOf(client), 3).items.map((i) => i.kind).filter((k) => k !== 'browcore'));
      expect([...found].sort(), client.id).toEqual([...kinds].sort());
    }
  });
});

describe('Don Popi', () => {
  const equipped = (): Profile => ({ ...newProfile(), tools: TOOLS.map((t) => t.id) });

  it('waits until everyone else has come at least once', () => {
    let profile = equipped();
    expect(card(profile, 'don-popi').waitingFor).toEqual(others.map((c) => c.name));
    for (const [i, client] of others.entries()) {
      expect(canServe(profile, clientById('don-popi'))).toBe(false);
      profile = visited(profile, [client.id]);
      expect(card(profile, 'don-popi').waitingFor).toEqual(others.slice(i + 1).map((c) => c.name));
    }
    expect(canServe(profile, clientById('don-popi'))).toBe(true);
  });

  it('still needs the tools', () => {
    const profile = visited(newProfile(), others.map((c) => c.id));
    expect(card(profile, 'don-popi')).toMatchObject({ waitingFor: [], missing: ['Espuma', 'Navaja', 'Crema'] });
    expect(canServe(profile, clientById('don-popi'))).toBe(false);
  });

  it('nobody else waits, and veterans find him open', () => {
    for (const client of others) expect(card(equipped(), client.id).waitingFor).toEqual([]);
    expect(card(veteranProfile(), 'don-popi')).toMatchObject({ waitingFor: [], missing: [] });
    saveProfile(veteranProfile());
    expect(canServe(loadProfile()!, clientById('don-popi'))).toBe(true);
  });
});

describe('payment', () => {
  it('happens once however many times it is asked for', () => {
    const game = startVisit(newProfile(), 'nico');
    wipe(game);
    const once = settle(newProfile(), game);
    expect(once).toMatchObject({ coins: 72, visits: { nico: { count: 1, bestStars: 3 } } });
    expect(isPaid(once, game)).toBe(true);
    expect(settle(once, game)).toBe(once);
    // What happens to the skin afterwards no longer counts
    game.damage = 40;
    expect(settle(once, game).receipt).toMatchObject({ damage: 0, payment: { total: 72 } });
  });

  it('does not pay for a visit that is not finished', () => {
    const game = startVisit(newProfile(), 'nico');
    wipe(game, 1);
    const profile = newProfile();
    expect(settle(profile, game)).toBe(profile);
  });

  it('pays every new visit, also to the same client', () => {
    let profile = newProfile();
    for (let i = 1; i <= 3; i++) {
      const game = startVisit(profile, 'nico');
      wipe(game);
      profile = settle(profile, game);
      expect(profile.coins).toBe(72 * i);
    }
  });

  it('survives closing the page at any moment', () => {
    saveProfile(newProfile());
    const game = startVisit(newProfile(), 'marta');
    wipe(game);
    game.damage = 10;
    saveGame(game); // closed right after the last stroke, before anything was paid
    const first = resumeCareer();
    expect(first.profile.coins).toBe(64);
    expect(first.game?.finished).toBe(true);
    // Closed again, now with the result open
    for (let i = 0; i < 3; i++) expect(resumeCareer().profile).toEqual(first.profile);
    clearSave();
    expect(resumeCareer()).toEqual({ profile: first.profile, game: null });
  });

  it('is not repeated when only the last strokes were lost', () => {
    const game = startVisit(newProfile(), 'nico');
    wipe(game, 1);
    saveGame(game);
    wipe(game);
    saveProfile(settle(newProfile(), game));
    const back = resumeCareer();
    expect(back.game).toBeNull();
    expect(back.profile.coins).toBe(72);
    expect(data.has(SAVE)).toBe(false);
  });
});

describe('coming back', () => {
  /** Exactly what the game stored before there were profiles. */
  const oldSave = (game: Game) => {
    saveGame(game);
    expect(Object.keys(JSON.parse(data.get(SAVE)!)).sort()).toEqual(['character', 'damage', 'hp', 'open', 'prep', 'seed', 'sores', 'version']);
  };

  it('starts from scratch on a new browser, and is not a veteran the next time', () => {
    const { profile, game } = resumeCareer();
    expect(profile).toEqual(newProfile());
    expect(game).toBeNull();
    saveGame(startVisit(profile, 'nico'));
    const { tools, ...rest } = resumeCareer().profile;
    expect(rest).toMatchObject({ coins: 0, veteran: false });
    expect([...tools].sort()).toEqual([...STARTER_TOOLS].sort());
  });

  it('keeps every tool and the visit of whoever was already playing', () => {
    const old = new Game(DON_POPI, 123);
    wipe(old, 200);
    oldSave(old);
    const { profile, game } = resumeCareer();
    expect(profile).toEqual(veteranProfile());
    expect(loadProfile()).toEqual(veteranProfile());
    expect(game!.tally()).toEqual(old.tally());
    expect(card(profile, 'don-popi', game)).toMatchObject({ inProgress: true, missing: [], waitingFor: [] });
    wipe(game!);
    expect(settle(profile, game!).coins).toBe(540);
  });

  it('pays an old visit that was finished already', () => {
    const old = new Game(DON_POPI, 123);
    wipe(old);
    old.damage = 7;
    oldSave(old);
    expect(resumeCareer().profile.coins).toBe(360);
    expect(resumeCareer().profile.coins).toBe(360);
  });

  it('is a veteran even when the old visit can no longer be read', () => {
    data.set(SAVE, '{"version":2,"hp":[1]}');
    expect(resumeCareer()).toEqual({ profile: veteranProfile(), game: null });
  });

  it('starts over with a corrupt profile, but keeps the visit and what it needs', () => {
    data.set(PROFILE, '{oops');
    expect(resumeCareer()).toEqual({ profile: newProfile(), game: null });
    data.set(PROFILE, '{oops');
    saveGame(new Game(characterOf(clientById('tomas')), 5));
    const { profile, game } = resumeCareer();
    expect(game!.character.id).toBe('tomas');
    expect(profile).toMatchObject({ coins: 0, veteran: false, tools: [...STARTER_TOOLS, 'foam', 'razor'] });
  });

  it('brings the upgrades back into the visit', () => {
    saveProfile({ ...veteranProfile(), upgrades: ['razor-wide'] });
    saveGame(new Game(DON_POPI, 5));
    expect(resumeCareer().game!.upgrades.has('razor-wide')).toBe(true);
  });

  it('works without storage', () => {
    const blocked = () => {
      throw new Error('blocked');
    };
    vi.stubGlobal('localStorage', { getItem: blocked, setItem: blocked, removeItem: blocked });
    expect(resumeCareer()).toEqual({ profile: newProfile(), game: null });
    expect(clearSave).not.toThrow();
  });
});

describe('lobby', () => {
  it('lists the shop with what each article needs first', () => {
    const { shop } = hubView({ profile: newProfile(), game: null }, NOBODY);
    expect(shop.find((i) => i.id === 'vacuum-double')).toMatchObject({ kind: 'upgrade', state: 'locked', lockedBy: 'Antes: Aspirador', icon: 'vacuum' });
    expect(shop.find((i) => i.id === 'shaving-kit')).toMatchObject({ kind: 'tool', state: 'unaffordable', icon: 'razor' });
  });
});

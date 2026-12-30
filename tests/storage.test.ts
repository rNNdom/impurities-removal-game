import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BRONTES, DON_POPI, NICO } from '../src/character';
import { Game } from '../src/game';
import { settle } from '../src/career';
import { clientById } from '../src/clients';
import type { ClientId } from '../src/contracts';
import { payFor } from '../src/economy';
import { loadProfile, newProfile } from '../src/profile';
import { loadGame, saveGame, loadSoftHoles, saveSoftHoles } from '../src/storage';
import stage1 from './fixtures/stage-1.json';
import { fingerprint } from './helpers';
import { isPimple } from '../src/types';

describe('storage', () => {
  let data: Map<string, string>;
  beforeEach(() => {
    data = new Map();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => void data.set(k, v),
    });
  });

  it('starts over a visit saved before its face changed, and keeps those of everyone else', () => {
    const brontes = new Game(BRONTES, 5);
    brontes.items[0].hp = 0;
    saveGame(brontes);
    expect(loadGame()!.items[0].hp).toBe(0);
    const old = JSON.parse(data.get('popina:save')!);
    delete old.revision;
    data.set('popina:save', JSON.stringify(old));
    expect(loadGame()).toBeNull();
    const nico = new Game(NICO, 5);
    nico.items[0].hp = 0;
    saveGame(nico);
    const older = JSON.parse(data.get('popina:save')!);
    delete older.revision;
    data.set('popina:save', JSON.stringify(older));
    expect(loadGame()!.items[0].hp).toBe(0);
  });

  it('restores exactly what was cleaned', () => {
    const game = new Game(DON_POPI, 99);
    game.items.slice(0, 30).forEach((i) => (i.hp = 0));
    game.items[31].hp = 0.004;
    game.items[40].prep = 1;
    game.items[41].open = true;
    game.hurt({ x: 400, y: 600 });
    saveGame(game);
    const loaded = loadGame()!;
    expect(loaded.tally()).toEqual(game.tally());
    expect(loaded.items[31].hp).toBeGreaterThan(0);
    expect(loaded.items[40].prep).toBe(1);
    expect(loaded.items[41].open).toBe(true);
    expect(loaded.sores).toEqual(game.sores);
    expect(loaded.damage).toBe(1);
  });

  it('ignores corrupt or outdated saves', () => {
    expect(loadGame()).toBeNull();
    data.set('popina:save', '{oops');
    expect(loadGame()).toBeNull();
    data.set('popina:save', '{"version":-1,"hp":[]}');
    expect(loadGame()).toBeNull();
  });

  describe('visits saved by the previous version', () => {
    it.each(stage1.saves)('$character comes back whole, without finds, and is paid as before', ({ character, tally, stars, items, save }) => {
      data.set('popina:save', save);
      const game = loadGame()!;
      expect(game.finds).toEqual([]);
      expect(game.tally()).toEqual(tally);
      expect(game.stars).toBe(stars);
      expect(fingerprint(JSON.stringify(game.items.map((i) => [i.kind, i.x, i.y])))).toBe(items);
      const old = JSON.parse(save);
      expect(game.items.map((i) => i.hp)).toEqual(old.hp);
      expect(game.items.map((i) => i.prep)).toEqual(old.prep);
      // Pimples and ingrown hairs are no longer opened before they come out: they all count as open now
      const opened = (k: number) => isPimple(game.items[k].kind) || game.items[k].kind === 'ingrown';
      expect(game.items.map((i) => (i.open ? 1 : 0))).toEqual(old.open.map((o: number, k: number) => (opened(k) ? 1 : o)));
      expect(game.sores).toEqual(old.sores);
      expect(game.damage).toBe(old.damage);

      // Saved again by this version and picked up once more, it still has none
      saveGame(game);
      const again = loadGame()!;
      expect(again.finds).toEqual([]);
      expect(again.tally()).toEqual(tally);
      expect(again.untouched().items.map((i) => i.hp)).toEqual(game.items.map(() => 1));

      again.items.forEach((i) => (i.hp = 0));
      const after = settle(newProfile(), again);
      expect(after.coins).toBe(payFor(clientById(character as ClientId), again.stars, again.damage).total);
      expect(after.collection.album).toEqual({});
    });

    it('so does the profile, with nothing collected yet', () => {
      data.set('popina:profile', stage1.profile);
      const { collection, decor, tools, ...rest } = loadProfile()!;
      const { tools: before, ...old } = JSON.parse(stage1.profile);
      expect(rest).toEqual(old);
      // The needle is gone from the game, and from the tools of whoever had it
      expect([...tools].sort()).toEqual(before.filter((t: string) => t !== 'needle').sort());
      expect(collection).toEqual({ jar: {}, album: {}, bestCombo: 0 });
      expect(decor).toEqual({ owned: ['wall-mint'], placed: { wall: 'wall-mint' } });
    });
  });

  describe('new visits', () => {
    const halfway = () => {
      const game = new Game(DON_POPI, 99);
      game.items.slice(0, 30).forEach((i) => game.extract(i, 'fingers'));
      game.finds[0].hp = 1 - 1 / 3;
      game.finds[1].open = true;
      game.clean(game.finds[2], 'fingers');
      return game;
    };
    const tamper = (change: (save: Record<string, unknown>) => void) => {
      saveGame(halfway());
      const save = JSON.parse(data.get('popina:save')!);
      change(save);
      data.set('popina:save', JSON.stringify(save));
      return loadGame()!;
    };

    it('keep finds and run', () => {
      const game = halfway();
      saveGame(game);
      const back = loadGame()!;
      expect(back.finds).toEqual(game.finds);
      expect(back.tally()).toEqual(game.tally());
      expect(back.combo).toMatchObject({ count: 30, best: 30, tier: 3 });
      expect(back.untouched().finds.map((i) => i.hp)).toEqual([1, 1, 1]);
    });

    it('store ordinary items as always, so the previous version could read them', () => {
      const game = halfway();
      const { hp, prep, open } = game.snapshot();
      const old = stage1.saves.find((s) => s.character === 'don-popi')!;
      for (const list of [hp, prep, open]) expect(list).toHaveLength(game.items.length - 3);
      saveGame(game);
      expect(JSON.parse(data.get('popina:save')!)).toMatchObject({ version: JSON.parse(old.save).version });
    });

    it.each([null, 7, [], [null, null, null], [{ id: 'dragon', hp: 0 }], [{ hp: 'x' }]].map((finds) => [JSON.stringify(finds), finds]))('lose only the finds when they read %s', (_, finds) => {
      const { done } = halfway().tally();
      const game = tamper((save) => (save.finds = finds));
      expect(game.finds.map((i) => i.hp)).toEqual([1, 1, 1]);
      expect(game.tally().done).toBe(done - 1);
    });

    it.each([null, 7, { count: -3, best: 'x' }, { count: 1.5 }].map((combo) => [JSON.stringify(combo), combo]))('lose only the run when it reads %s', (_, combo) => {
      const { done } = halfway().tally();
      const game = tamper((save) => (save.combo = combo));
      expect(game.combo).toMatchObject({ count: 0, best: 0 });
      expect(game.tally().done).toBe(done);
    });

    it('can do without finds on request', () => {
      expect(new Game(NICO, 7).finds.length).toBeGreaterThan(0);
      const plain = new Game(NICO, 7, undefined, undefined, false);
      expect(plain.finds).toEqual([]);
      expect(plain.untouched().finds).toEqual([]);
    });
  });

  it('remembers whether to soften the holes, which is off unless asked for', () => {
    expect(loadSoftHoles()).toBe(false);
    saveSoftHoles(true);
    expect(loadSoftHoles()).toBe(true);
    saveSoftHoles(false);
    expect(loadSoftHoles()).toBe(false);
  });
});

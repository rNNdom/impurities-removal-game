import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DON_POPI } from '../src/character';
import { Game } from '../src/game';
import { loadGame, saveGame } from '../src/storage';

describe('storage', () => {
  let data: Map<string, string>;
  beforeEach(() => {
    data = new Map();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => void data.set(k, v),
    });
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
});

import { describe, expect, it } from 'vitest';
import { characterById } from '../src/character';
import { Game } from '../src/game';
import { inPolygon } from '../src/geometry';
import { isOvergrown, SHROOMS, SPORES } from '../src/growths';
import { toolById } from '../src/tools';
import { pullLikeAPerson } from './helpers';

const seta = characterById('seta')!;
const of = (game: Game, kind: string) => game.items.filter((i) => i.kind === kind);

describe('what grows on Señor Seta', () => {
  it('is on his skin, apart from each other and from everything else', () => {
    for (const p of [...SPORES, ...SHROOMS]) expect(inPolygon(p, seta.face), JSON.stringify(p)).toBe(true);
    for (const s of SHROOMS) for (const p of SPORES) expect(Math.hypot(p.x - s.x, p.y - s.y)).toBeGreaterThan(s.r + 8);
    for (const item of new Game(seta, 4).items)
      if (!['spore', 'shroom', 'crust'].includes(item.kind) && !item.rare) expect(isOvergrown(item), item.kind).toBe(false);
  });

  it('spores burst one after another under a single stroke, at their own pace', () => {
    const game = new Game(seta, 3);
    const spores = of(game, 'spore');
    const fingers = toolById('fingers');
    const row = spores.filter((s) => Math.abs(s.y - 690) < 8);
    const [from, to] = [Math.min(...row.map((s) => s.x)) - 10, Math.max(...row.map((s) => s.x)) + 10];
    const at: number[] = [];
    let time = 0;
    game.onClean = () => at.push(time);
    for (let x = from; x < to; x += 1.5, time += 1 / 60) game.paint(fingers, { x, y: 690 }, { x: x + 1.5, y: 690 }, 1 / 60, 11);
    expect(row.every((s) => s.hp === 0)).toBe(true);
    expect(at.slice(1).every((t, i) => t - at[i] > 0.05)).toBe(true);
    expect(game.damage).toBe(0);
    expect(game.combo.count).toBe(0); // too easy to count for a run
  });

  it('mushrooms come out whole when pulled with care', () => {
    const game = new Game(seta, 3);
    for (const s of of(game, 'shroom')) pullLikeAPerson(game, 'tweezers', s);
    expect(of(game, 'shroom').every((s) => s.hp === 0)).toBe(true);
    expect(game.damage).toBe(0);
    expect(game.combo.count).toBe(SHROOMS.length);
  });
});

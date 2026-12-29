import { describe, expect, it } from 'vitest';
import { characterById } from '../src/character';
import { Game } from '../src/game';
import { isTucked } from '../src/hideout';
import { HINGE, Lid, LID_EDGE, overLid, planeToSculpt, sculptToPlane, turnLid } from '../src/lid';
import { toolById } from '../src/tools';
import { pullLikeAPerson } from './helpers';

const vlado = characterById('vlado')!;
const run = (lid: Lid, seconds: number) => {
  for (let t = 0; t < seconds; t += 1 / 60) lid.update(1 / 60);
};
function lift(lid: Lid, dy: number): void {
  lid.press({ x: 0.6, y: 1 });
  for (let i = 1; i <= 20; i++) {
    lid.drag({ x: 0.6, y: 1 + (dy * i) / 20 });
    lid.update(1 / 60);
  }
  run(lid, 0.6);
}

describe('the wig', () => {
  it('turns around its hinge without changing its size', () => {
    const far = (open: number) => {
      const p = turnLid(LID_EDGE, open);
      return Math.hypot(p.x - HINGE.x, p.y - HINGE.y, p.z - HINGE.z);
    };
    expect(far(1)).toBeCloseTo(far(0.5));
    expect(turnLid(LID_EDGE, 1).y).toBeGreaterThan(turnLid(LID_EDGE, 0).y + 0.3);
    const q = planeToSculpt(sculptToPlane({ x: 0.3, y: 0.9 }));
    expect(q.x).toBeCloseTo(0.3);
    expect(q.y).toBeCloseTo(0.9);
  });

  it('drops when let go, and stays up with a clamp until it is taken off', () => {
    const lid = new Lid();
    let unsealed = 0;
    lid.onUnseal = () => unsealed++;
    lift(lid, 0.6);
    expect(lid.isOpen).toBe(true);
    lid.release();
    run(lid, 3);
    expect(lid.open).toBe(0);
    lift(lid, 0.6);
    expect(lid.release(true)).toBe(true);
    run(lid, 3);
    expect(lid.isOpen).toBe(true);
    expect(lid.free).toBe(0);
    const at = turnLid(LID_EDGE, lid.open);
    expect(lid.clampAt(at)).toBe('lid');
    expect(lid.press(at)).toBe(false);
    lid.unclamp();
    run(lid, 3);
    expect(lid.isOpen).toBe(false);
    expect(unsealed).toBe(1);
  });

  it('gives the clamp nothing to hold when barely lifted, and hurts only when pulled far too hard', () => {
    const lid = new Lid();
    let hurt = 0;
    lid.onOverstretch = () => hurt++;
    lift(lid, 0.08);
    expect(lid.release(true)).toBe(false);
    lift(lid, 0.65);
    run(lid, 3);
    expect(hurt).toBe(0);
    lid.release();
    run(lid, 3);
    lift(lid, 1.6);
    run(lid, 1.5);
    expect(hurt).toBe(1);
    expect(lid.held).toBeNull();
  });

  it('keeps everything under it out of reach until it is up, and then all of it comes out unharmed', () => {
    for (const seed of [1, 2, 3, 4]) {
      const game = new Game(vlado, seed);
      const tucked = game.items.filter(isTucked);
      expect(tucked.every((i) => overLid(planeToSculpt(i)))).toBe(true);
      expect(game.items.filter((i) => !isTucked(i) && overLid(planeToSculpt(i)))).toEqual([]);
      const [lump] = tucked;
      expect(game.paint(toolById('scraper'), lump, { x: lump.x + 5, y: lump.y }, 0.05).problem).toBe('shut');
      lift(game.hideout as Lid, 0.6);
      game.hideout!.release(true);
      for (const i of tucked) {
        expect(game.canReach(i)).toBe(true);
        if (i.kind === 'sebum') for (let k = 0; k < 40 && i.hp > 0; k++) game.paint(toolById('scraper'), { x: i.x - 12, y: i.y }, { x: i.x + 12, y: i.y }, 0.05);
        else pullLikeAPerson(game, 'tweezers', i);
      }
      pullLikeAPerson(game, 'tweezers', game.items.find((i) => i.kind === 'monocle')!);
      expect(game.items.filter((i) => (isTucked(i) || i.kind === 'monocle') && i.hp > 0)).toEqual([]);
      expect(game.damage).toBe(0);
    }
  });
});

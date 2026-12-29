import { afterEach, describe, expect, it } from 'vitest';
import { characterById } from '../src/character';
import { depthAt, setDepth, type DepthMap } from '../src/depth';
import { Game } from '../src/game';
import { headZ, pickFace } from '../src/head';
import { bend, fold, fromPouch, isExposed, lipEdge, overPouch, planeToPouch, Pouch, pouchToPlane, shutFold, toPouch, type FoldState } from '../src/pouch';
import { isTucked } from '../src/hideout';
import { surfaceNets } from '../src/scene/sculpt/bake';
import { toolById } from '../src/tools';
import { pullLikeAPerson } from './helpers';

const zib = characterById('zib')!;
const state = (upper: number, lower: number, at = 0): FoldState => ({ ...shutFold(), upper, lower, upperAt: at, lowerAt: at });
const xs = [-0.5, -0.3, 0, 0.2, 0.41];
const run = (pouch: Pouch, seconds: number) => {
  for (let t = 0; t < seconds; t += 1 / 60) pouch.update(1 / 60);
};
/** Drags a lip like a hand would, some distance in the space of the pouch. */
function drag(pouch: Pouch, dy: number, x = 0): void {
  pouch.press({ x, y: 0.02 });
  for (let i = 1; i <= 20; i++) {
    pouch.drag({ x, y: 0.02 + (dy * i) / 20 });
    pouch.update(1 / 60);
  }
}

describe('the fold', () => {
  it('goes back and forth between its space, the sculpture and the plane', () => {
    const p = { x: 0.7, y: -0.3, z: 0.9 };
    const back = fromPouch(toPouch(p));
    for (const k of ['x', 'y', 'z'] as const) expect(back[k]).toBeCloseTo(p[k]);
    const q = planeToPouch(pouchToPlane(0.21, -0.13));
    expect(q.x).toBeCloseTo(0.21);
    expect(q.y).toBeCloseTo(-0.13);
  });

  it('brings both lips together when shut, and never turns the skin inside out', () => {
    for (const x of xs) expect(lipEdge(x, 'upper', state(0, 0)) - lipEdge(x, 'lower', state(0, 0))).toBeLessThan(0.015);
    for (const s of [state(0, 0), state(1, 1), state(0, 1.6), state(1.6, 0.4, 0.2)])
      for (const x of xs)
        for (let y = -1.2; y < 1.2; y += 0.01) expect(fold(x, y + 0.01, s)).toBeGreaterThan(fold(x, y, s));
  });

  it('leaves alone the skin where there are things to clean', () => {
    const worst = { ...state(1.2, 1.2), sway: { x: 0, y: 0, z: 0 } };
    for (let x = -0.9; x < 0.9; x += 0.05)
      for (let y = -0.9; y < 0.9; y += 0.05) {
        if (overPouch({ x, y })) continue;
        for (const s of [state(0, 0), worst]) expect(Math.abs(bend({ x, y, z: 0.1 }, s).y - y) * 250).toBeLessThan(15);
      }
    for (const item of new Game(zib, 5).items) expect(overPouch(planeToPouch(item)), item.kind).toBe(isTucked(item));
  });
});

describe('opening the pouch', () => {
  it('falls shut when the fingers let go', () => {
    const pouch = new Pouch();
    let unsealed = 0;
    pouch.onUnseal = () => unsealed++;
    drag(pouch, -0.26);
    run(pouch, 0.5);
    expect(pouch.state.lower).toBeGreaterThan(0.8);
    expect(pouch.state.upper).toBeLessThan(0.05);
    expect(pouch.release()).toBe(true);
    run(pouch, 4);
    expect(pouch.isOpen).toBe(false);
    expect(unsealed).toBe(1);
  });

  it('stays open with a clamp until it is taken off, and there is one for each lip', () => {
    const pouch = new Pouch();
    drag(pouch, -0.26);
    run(pouch, 0.5);
    expect(pouch.release(true)).toBe(true);
    drag(pouch, 0.26);
    run(pouch, 0.5);
    expect(pouch.release(true)).toBe(true);
    run(pouch, 4);
    expect(pouch.free).toBe(0);
    expect(Math.min(pouch.state.upper, pouch.state.lower)).toBeGreaterThan(0.75);
    const at = { x: 0, y: lipEdge(0, 'upper', pouch.state) + 0.08 };
    expect(pouch.clampAt(at)).toBe('upper');
    expect(pouch.press(at)).toBe(false);
    pouch.clamps.upper = null;
    run(pouch, 4);
    expect(pouch.state.upper).toBeLessThan(0.05);
  });

  it('gives the clamp nothing to bite when barely open', () => {
    const pouch = new Pouch();
    drag(pouch, -0.04);
    expect(pouch.release(true)).toBe(false);
    expect(pouch.free).toBe(2);
  });

  it('hurts only when stretched too far for too long', () => {
    const pouch = new Pouch();
    let hurt = 0;
    pouch.onOverstretch = () => hurt++;
    drag(pouch, -0.3);
    run(pouch, 3);
    expect(hurt).toBe(0);
    pouch.release();
    run(pouch, 4);
    drag(pouch, -0.8);
    run(pouch, 1.5);
    expect(hurt).toBe(1);
    expect(pouch.grab).toBeNull();
  });
});

describe('emptying it', () => {
  const scraper = toolById('scraper');
  function rub(game: Game): number {
    for (const item of game.items.filter((i) => i.kind === 'sebum'))
      for (let i = 0; i < 40 && item.hp > 0; i++) game.paint(scraper, { x: item.x - 12, y: item.y }, { x: item.x + 12, y: item.y }, 0.05);
    return game.items.filter((i) => i.kind === 'sebum' && i.hp > 0).length;
  }

  it('is out of reach while shut, and everything comes out with a clamp on each lip', () => {
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const game = new Game(zib, seed);
      expect(rub(game)).toBe(11);
      const [lump] = game.items.filter((i) => i.kind === 'sebum');
      expect(game.paint(scraper, lump, { x: lump.x + 5, y: lump.y }, 0.05).problem).toBe('shut');
      for (const dy of [-0.26, 0.26]) {
        drag((game.hideout as Pouch), dy);
        run((game.hideout as Pouch), 0.5);
        (game.hideout as Pouch).release(true);
      }
      run((game.hideout as Pouch), 3);
      for (const i of game.items) if (isTucked(i)) expect(isExposed(planeToPouch(i).x, planeToPouch(i).y, (game.hideout as Pouch).state), `${seed}`).toBe(true);
      expect(rub(game)).toBe(0);
      const stones = game.items.filter((i) => i.kind === 'stone');
      expect(stones.every((i) => i.hp === 1), 'the scraper does nothing to stones').toBe(true);
      for (const stone of stones) pullLikeAPerson(game, 'tweezers', stone);
      expect(stones.every((i) => i.hp <= 0)).toBe(true);
      expect(game.damage).toBe(0);
    }
  });
});

describe('sculpted faces', () => {
  afterEach(() => setDepth('zib', null));

  it('are measured from their depth map once there is one', () => {
    const map: DepthMap = { x: 100, y: 100, step: 10, columns: 81, rows: 91, z: new Float32Array(81 * 91) };
    for (let j = 0; j < 91; j++) for (let i = 10; i < 70; i++) map.z[j * 81 + i] = 100 + i;
    setDepth('zib', map);
    expect(headZ(zib, 305, 500)).toBeCloseTo(120.5);
    expect(depthAt(map, 120, 500)).toBe(0);
    const hit = pickFace(zib, { x: 1, y: 1, z: 20 }, { x: 0, y: 0, z: -1 })!;
    expect(hit.x).toBeCloseTo(600);
    expect(hit.y).toBeCloseTo(500);
    expect(pickFace(zib, { x: -3.9, y: 1, z: 20 }, { x: 0, y: 0, z: -1 })).toBeNull();
  });
});

it('turns a ball into a closed mesh that faces outwards', () => {
  const n = 24;
  const field = new Uint8Array(n ** 3);
  for (let i = 0; i < field.length; i++) {
    const p = [i % n, Math.floor(i / n) % n, Math.floor(i / n ** 2)].map((v) => v - 11.5);
    field[i] = Math.max(0, Math.min(255, 127.5 + (Math.hypot(...p) - 7) * 42));
  }
  const { positions, index } = surfaceNets(field, [n, n, n], { min: [-11.5, -11.5, -11.5], cell: 1 });
  const at = (i: number) => [...positions.slice(i * 3, i * 3 + 3)];
  for (let i = 0; i < positions.length / 3; i++) expect(Math.abs(Math.hypot(...at(i)) - 7)).toBeLessThan(0.2);
  // Volume from its faces: positive only when they face outwards, and right only when there are no holes
  let volume = 0;
  for (let i = 0; i < index.length; i += 3) {
    const [a, b, c] = [at(index[i]), at(index[i + 1]), at(index[i + 2])];
    volume += (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6;
  }
  expect(volume / ((4 / 3) * Math.PI * 343)).toBeCloseTo(1, 1);
});

import { afterEach, describe, expect, it } from 'vitest';
import { characterById } from '../src/character';
import { depthAt, setDepth, type DepthMap } from '../src/depth';
import { Game } from '../src/game';
import { headZ, pickFace } from '../src/head';
import { BROW, CHEEK, CHINS, MAW, Maw, Pouch, Pouches, shutFold, type Fold, type FoldState } from '../src/pouch';
import { isTucked } from '../src/hideout';
import { surfaceNets } from '../src/scene/sculpt/bake';
import { toolById } from '../src/tools';
import { pullLikeAPerson } from './helpers';

const zib = characterById('zib')!;
const state = (upper: number, lower: number, at = 0): FoldState => ({ ...shutFold(), upper, lower, upperAt: at, lowerAt: at });
const run = (pouch: Pouch, seconds: number) => {
  for (let t = 0; t < seconds; t += 1 / 60) pouch.update(1 / 60);
};
/** Drags a lip like a hand would, some distance in the space of the pouch. */
function drag(pouch: Pouch, dy: number, x = 0): void {
  const { middle } = pouch.fold.shape;
  pouch.press({ x, y: middle });
  for (let i = 1; i <= 20; i++) {
    pouch.drag({ x, y: middle + (dy * i) / 20 });
    pouch.update(1 / 60);
  }
}

/** Every fold of a face, and the pouches of a visit that work them. */
const foldsOf = (id: string): Fold[] => [characterById(id)!.sculpture!.hideout as Fold | Fold[]].flat();
const pouchesOf = (game: Game): Pouch[] => (game.hideout instanceof Pouches ? game.hideout.pouches : [game.hideout as Pouch]);

describe.each([['zib', CHEEK], ['brontes', CHINS], ['brontes', BROW], ['triz', MAW]] as const)('a fold of %s', (id, fold) => {
  const client = characterById(id)!;
  const { halfX } = fold.shape;
  const xs = [-1.2, -0.7, 0, 0.5, 0.97].map((x) => x * halfX);

  it('goes back and forth between its space, the sculpture and the plane', () => {
    const p = { x: 0.7, y: -0.3, z: 0.9 };
    const back = fold.toSculpt(fold.fromSculpt(p));
    for (const k of ['x', 'y', 'z'] as const) expect(back[k]).toBeCloseTo(p[k]);
    const q = fold.fromPlane(fold.toPlane({ x: 0.21, y: -0.13 }));
    expect(q.x).toBeCloseTo(0.21);
    expect(q.y).toBeCloseTo(-0.13);
  });

  it('brings both lips together when shut, and never turns the skin inside out', () => {
    for (const x of xs) expect(fold.edge(x, 'upper', state(0, 0)) - fold.edge(x, 'lower', state(0, 0))).toBeLessThan(0.015);
    for (const s of [state(0, 0), state(1, 1), state(0, 1.6), state(1.6, 0.4, 0.2)])
      for (const x of xs)
        for (let y = -1.2; y < 1.2; y += 0.01) expect(fold.across(x, y + 0.01, s)).toBeGreaterThan(fold.across(x, y, s));
  });

  it('leaves alone the skin where there are things to clean', () => {
    for (let x = -0.9; x < 0.9; x += 0.05)
      for (let y = -0.9; y < 0.9; y += 0.05) {
        if (fold.over({ x, y })) continue;
        for (const s of [state(0, 0), state(1.2, 1.2)]) expect(Math.abs(fold.bend({ x, y, z: 0.1 }, s).y - y) * 250).toBeLessThan(16);
      }
    const folds = foldsOf(id);
    for (const item of new Game(client, 5).items) {
      if (fold.over(fold.fromPlane(item))) expect(isTucked(item), item.kind).toBe(true);
      expect(folds.some((f) => f.over(f.fromPlane(item))), item.kind).toBe(isTucked(item));
    }
  });

  it('is out of reach while shut, and everything comes out unharmed with a clamp on each lip', () => {
    const gauze = toolById('gauze');
    const rub = (game: Game) => {
      const lumps = game.items.filter((i) => i.kind === 'sebum');
      for (const item of lumps)
        for (let i = 0; i < 40 && item.hp > 0; i++) {
          if (game.clog.gauze >= 1) game.rinse('gauze');
          game.paint(gauze, { x: item.x - 12, y: item.y }, { x: item.x + 12, y: item.y }, 0.05);
        }
      return lumps.filter((i) => i.hp > 0).length;
    };
    for (const seed of [1, 2, 3]) {
      const game = new Game(client, seed);
      const tucked = game.items.filter(isTucked);
      expect(rub(game)).toBe(client.amounts.sebum[0]);
      const [lump] = tucked;
      expect(game.paint(gauze, lump, { x: lump.x + 5, y: lump.y }, 0.05).problem).toBe('shut');
      // Every fold of the face is opened, each with its own pair of clamps
      for (const pouch of pouchesOf(game)) {
        for (const dy of [-1.15, 1.15]) {
          drag(pouch, dy * pouch.fold.shape.halfY);
          run(pouch, 0.5);
          pouch.release(true);
        }
        run(pouch, 3);
      }
      for (const i of tucked) expect(game.canReach(i), `${i.kind} ${seed}`).toBe(true);
      expect(rub(game)).toBe(0);
      const others = tucked.filter((i) => i.kind !== 'sebum');
      expect(others.every((i) => i.hp === 1), 'the gauze does nothing to the rest').toBe(true);
      for (const i of others) pullLikeAPerson(game, 'tweezers', i);
      expect(tucked.every((i) => i.hp <= 0)).toBe(true);
      expect(game.damage).toBe(0);
    }
  });
});

describe('several folds on one face', () => {
  it('each opens with its own pair of clamps, and points say which one they are in', () => {
    const game = new Game(characterById('brontes')!, 2);
    const folds = game.hideout as Pouches;
    expect(folds.pouches.map((p) => p.fold)).toEqual([CHINS, BROW]);
    expect(folds.free).toBe(4);
    for (const [index, fold] of [CHINS, BROW].entries()) {
      const q = folds.fromPlane(fold.toPlane({ x: 0.1, y: 0.02 }));
      expect(folds.split(q)[0]).toBe(index);
      expect(folds.toPlane(q).x).toBeCloseTo(fold.toPlane({ x: 0.1, y: 0.02 }).x);
    }
    // Opening the one over the eye leaves the chins shut, and only what is in it within reach
    const brow = folds.pouches[1];
    for (const dy of [-1.15, 1.15]) {
      folds.press(folds.fromPlane(BROW.toPlane({ x: 0, y: 0 })));
      for (let i = 1; i <= 20; i++) {
        folds.drag(folds.fromPlane(BROW.toPlane({ x: 0, y: (dy * BROW.shape.halfY * i) / 20 })));
        folds.update(1 / 60);
      }
      expect(folds.held).toMatch(/^1:/);
      folds.release(true);
    }
    for (let t = 0; t < 3; t += 1 / 60) folds.update(1 / 60);
    expect(folds.free).toBe(2);
    expect(brow.isOpen).toBe(true);
    expect(folds.pouches[0].isOpen).toBe(false);
    for (const item of game.items.filter(isTucked)) expect(game.canReach(item), item.kind).toBe(folds.owner(item) === 1);
    folds.unclamp('1:upper');
    expect(folds.free).toBe(3);
  });
});

describe('the mouth on the cheek', () => {
  it('opens and shuts on its own, and bites every time', () => {
    const maw = new Maw(MAW);
    let bites = 0;
    let opened = 0;
    maw.onBite = () => bites++;
    let was = false;
    for (let t = 0; t < 20; t += 1 / 60) {
      maw.update(1 / 60);
      if (maw.isOpen && !was) opened++;
      was = maw.isOpen;
    }
    expect(bites).toBeGreaterThanOrEqual(4);
    expect(opened).toBeGreaterThanOrEqual(3);
  });

  it('cannot bite while something holds it open', () => {
    const maw = new Maw(MAW);
    let bites = 0;
    maw.onBite = () => bites++;
    maw.clamps.lower = 1;
    run(maw, 15);
    expect(bites).toBe(0);
    expect(maw.state.lower).toBeGreaterThan(0.8);
    maw.unclamp('lower');
    run(maw, 6);
    expect(bites).toBeGreaterThan(0);
  });
});

describe('opening the pouch', () => {
  it('falls shut when the fingers let go', () => {
    const pouch = new Pouch(CHEEK);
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
    const pouch = new Pouch(CHEEK);
    for (const dy of [-0.26, 0.26]) {
      drag(pouch, dy);
      run(pouch, 0.5);
      expect(pouch.release(true)).toBe(true);
    }
    run(pouch, 4);
    expect(pouch.free).toBe(0);
    expect(Math.min(pouch.state.upper, pouch.state.lower)).toBeGreaterThan(0.75);
    const at = { x: 0, y: CHEEK.edge(0, 'upper', pouch.state) + 0.08 };
    expect(pouch.clampAt(at)).toBe('upper');
    expect(pouch.press(at)).toBe(false);
    pouch.unclamp('upper');
    run(pouch, 4);
    expect(pouch.state.upper).toBeLessThan(0.05);
  });

  it('gives the clamp nothing to bite when barely open', () => {
    const pouch = new Pouch(CHEEK);
    drag(pouch, -0.04);
    expect(pouch.release(true)).toBe(false);
    expect(pouch.free).toBe(2);
  });

  it('hurts only when stretched too far for too long', () => {
    const pouch = new Pouch(CHEEK);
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

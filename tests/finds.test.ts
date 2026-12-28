import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { createFind, createTrophy, pullLength, type FindPose } from '../src/scene/finds';
import { phaseOf } from '../src/rares';
import type { Item, Kind, RareId } from '../src/types';

const KINDS: Record<RareId, Kind> = { giant: 'blackhead', endless: 'ingrown', volcano: 'pimple', fossil: 'crust', antenna: 'brow' };
const IDS = Object.keys(KINDS) as RareId[];
const look = { skin: '#dfa074', hair: '#2b1d18', shine: null };

const find = (id: RareId, golden = false): Item =>
  ({ id: 1, kind: KINDS[id], x: 500, y: 600, r: id === 'antenna' ? 62 : 9, angle: 0, seed: 0.42, hp: 1, prep: 0, open: true, rare: { id, golden, size: 80 } });

const poseOf = (item: Item, more: Partial<FindPose> = {}): FindPose => ({
  ...phaseOf(item)!, open: true, opening: 0, root: new THREE.Vector3(), normal: new THREE.Vector3(0, 0, 1), rotation: new THREE.Quaternion(),
  tip: null, force: 0.5, straight: false, shut: 1, gone: item.hp <= 0, time: 1, loose: 1, clear: (p, r) => void (p.z = Math.max(p.z, r)), ...more,
});

/** Every visible vertex, in head space. */
function points(root: THREE.Object3D): THREE.Vector3[] {
  root.updateMatrixWorld(true);
  const all: THREE.Vector3[] = [];
  root.traverseVisible((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const p = o.geometry.getAttribute('position');
    for (let i = 0; i < p.count; i++) all.push(new THREE.Vector3().fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld));
  });
  return all;
}

describe('models', () => {
  it.each(IDS)('%s can be drawn at any point', (id) => {
    for (const golden of [false, true]) {
      const item = find(id, golden);
      const model = createFind(item, look, new THREE.Vector3(0, 0.6, 0.8));
      for (const hp of [1, 0.71, 0.34, 0.05, 0]) {
        item.hp = hp;
        const phase = phaseOf(item)!;
        expect(model.height(phase)).toBeGreaterThanOrEqual(0);
        const tip = item.kind === 'ingrown' || item.kind === 'brow' ? new THREE.Vector3(0, 0, pullLength(item, phase, 0.5)) : null;
        for (const held of [null, tip]) {
          model.pose(poseOf(item, { tip: held }));
          for (const p of points(model.root)) if (!Number.isFinite(p.x + p.y + p.z)) throw new Error(`${id} broke at hp ${hp}`);
        }
      }
      model.dispose();
    }
  });

  it('the plug of the giant gets much longer than its pore', () => {
    const item = find('giant');
    const model = createFind(item, look, new THREE.Vector3(0, 0, 1));
    item.hp = 0.02;
    model.pose(poseOf(item));
    const size = new THREE.Box3().setFromPoints(points(model.root)).getSize(new THREE.Vector3());
    expect(Math.max(size.x, size.y, size.z)).toBeGreaterThan(item.r * 0.01 * 5);
  });

  it('the volcano sinks with every eruption', () => {
    const item = find('volcano');
    const model = createFind(item, look, new THREE.Vector3(0, 0, 1));
    const heights = [0, 1, 2].map((index) => model.height({ index, count: 3, progress: 1 }));
    expect(heights[0]).toBeGreaterThan(heights[1]);
    expect(heights[1]).toBeGreaterThan(heights[2]);
  });

  it.each(IDS)('%s fits in the frame of the album and the celebration', (id) => {
    const trophy = createTrophy({ id, golden: false, size: 80 }, look);
    trophy.animate(0.3);
    for (const p of points(trophy.root)) expect(p.length()).toBeLessThan(1.65);
    trophy.dispose();
  });
});

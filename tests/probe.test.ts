import * as THREE from 'three';
import { expect, it } from 'vitest';
import { createRng } from '../src/rng';
import { probe } from '../src/scene/probe';

it('finds the same as casting the rays one by one, turned or not, indexed or not', () => {
  const rng = createRng(3);
  const spread = (size: number) => (rng() - 0.5) * size;
  for (let round = 0; round < 12; round++) {
    const knot = new THREE.TorusKnotGeometry(1, 0.35, 90, 14);
    const mesh = new THREE.Mesh(round % 2 ? knot : knot.toNonIndexed());
    if (round > 3) mesh.rotation.set(spread(6), spread(6), spread(6));
    mesh.position.set(spread(1), spread(1), spread(1));
    mesh.updateMatrixWorld();
    const direction = new THREE.Vector3(spread(2), round === 5 ? 9 : spread(2), spread(2)).normalize();
    // Some start inside, or past it
    const from = Array.from({ length: 60 }, () => new THREE.Vector3(spread(3), spread(3), spread(3)).addScaledVector(direction, -4 * rng()));
    const ray = new THREE.Raycaster();
    const expected = from.map((p) => {
      ray.set(p, direction);
      return ray.intersectObject(mesh)[0]?.distance ?? null;
    });
    expect(expected.filter((e) => e !== null).length).toBeGreaterThan(5);
    probe(mesh, from, direction).forEach((found, i) => {
      if (expected[i] === null) expect(found).toBeNull();
      else expect(found).toBeCloseTo(expected[i]!, 4);
    });
  }
});

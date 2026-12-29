import * as THREE from 'three';
import type { Character, Oddity } from '../character';
import { UNIT } from '../head';

const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** A tube along some points that gets thinner towards the end. `rings` cuts grooves around it. */
function taper(points: THREE.Vector3[], radius: number, tip: number, rings = 0): THREE.BufferGeometry {
  const SEGMENTS = 60;
  const SIDES = 18;
  const curve = new THREE.CatmullRomCurve3(points);
  const geometry = new THREE.TubeGeometry(curve, SEGMENTS, 1, SIDES);
  const position = geometry.getAttribute('position');
  const p = new THREE.Vector3();
  for (let i = 0; i <= SEGMENTS; i++) {
    const t = i / SEGMENTS;
    const center = curve.getPointAt(t);
    const width = THREE.MathUtils.lerp(radius, tip, t) * (1 + (rings ? 0.07 * Math.sin(t * rings * Math.PI * 2) : 0));
    for (let k = 0; k <= SIDES; k++) {
      const n = i * (SIDES + 1) + k;
      p.fromBufferAttribute(position, n).sub(center).multiplyScalar(width).add(center);
      position.setXYZ(n, p.x, p.y, p.z);
    }
  }
  geometry.computeVertexNormals();
  return geometry;
}

const BUILD: Record<Oddity, (c: Character) => THREE.Object3D[]> = {
  /** Through the towel. */
  horns(c) {
    const bone = new THREE.MeshStandardMaterial({ color: c.palette.oddity, roughness: 0.5 });
    return [-1, 1].map((side) =>
      new THREE.Mesh(taper([v(side * 2, 4.2, 1.6), v(side * 2.65, 4.75, 1.85), v(side * 3, 5.3, 1.85), v(side * 2.95, 5.8, 1.6)], 0.4, 0.04, 5), bone));
  },
};

/** Whatever this character has that nobody else does. Null for ordinary people. */
export function createOddities(c: Character): THREE.Group | null {
  if (!c.oddities?.length) return null;
  const group = new THREE.Group();
  for (const oddity of c.oddities) group.add(...BUILD[oddity](c));
  group.traverse((o) => void (o.castShadow = o.receiveShadow = true));
  return group;
}

/** Pulls the upper outer part of an ear into a point. The geometry is centred on the ear and faces the viewer. */
export function pointEar(geometry: THREE.BufferGeometry, c: Character, ry: number, side: number): void {
  if (!c.earTip) return;
  const position = geometry.getAttribute('position');
  const height = ry * UNIT;
  for (let i = 0; i < position.count; i++) {
    const t = Math.max(0, position.getY(i) / height);
    position.setX(i, position.getX(i) * (1 - 0.45 * t ** 2) + side * c.earTip * 0.4 * t ** 3);
    position.setY(i, position.getY(i) + c.earTip * t ** 3);
  }
  geometry.computeVertexNormals();
}

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Character } from '../character';
import { itemNormal, itemPosition, UNIT } from '../head';
import type { Item } from '../types';
import { Batch } from './batch';
import { noise } from './strand';

/** Seconds a pore stays open once its spores are gone. */
const CLOSING = 2.6;
const Z = new THREE.Vector3(0, 0, 1);
const Y = new THREE.Vector3(0, 1, 0);

interface Spore {
  item: Item;
  base: THREE.Vector3;
  normal: THREE.Vector3;
  rotation: THREE.Quaternion;
  slots: { rim: number; hole: number; ball: number };
  /** Seconds since it burst, or -1. */
  closing: number;
}

interface Shroom {
  item: Item;
  mesh: THREE.Mesh;
  base: THREE.Vector3;
  /** From its foot to its cap. */
  axis: THREE.Vector3;
}

/** One unit is the radius of the stem. The root goes below zero, where the skin hides it. */
function shroomGeometry(seed: number): THREE.BufferGeometry {
  const tint = (g: THREE.BufferGeometry, color: (x: number, y: number, z: number) => THREE.Color) => {
    const p = g.getAttribute('position');
    const colors = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) color(p.getX(i), p.getY(i), p.getZ(i)).toArray(colors, i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    return g;
  };
  const lathe = (points: number[][]) =>
    new THREE.LatheGeometry(new THREE.CatmullRomCurve3(points.map(([r, y]) => new THREE.Vector3(r, y, 0))).getPoints(26).map((p) => new THREE.Vector2(Math.max(0, p.x), p.y)), 30);
  const lean = (noise(seed, 1) - 0.5) * 0.7;
  const top = 2.1 + noise(seed, 2) * 0.7;
  const wide = 1.75 + noise(seed, 3) * 0.6;
  const cream = new THREE.Color('#e4d5ae');
  const stem = tint(lathe([[0.75, -0.5], [1.05, 0], [0.72, 0.5], [0.58, 1.2], [0.62, top]]), (_, y) => cream.clone().lerp(new THREE.Color('#a78a5c'), Math.max(0, 0.6 - y * 0.6)));
  const flesh = new THREE.Color().setHSL(0.045 + noise(seed, 4) * 0.035, 0.55, 0.3);
  const cap = tint(lathe([[0.01, top + wide * 0.62], [wide * 0.55, top + wide * 0.5], [wide * 0.95, top + wide * 0.12], [wide, top - 0.12], [wide * 0.86, top - 0.2], [0.5, top + 0.05]].reverse()), (x, y, z) => {
    if (y < top - 0.02 && Math.hypot(x, z) < wide * 0.92) return new THREE.Color('#c7a878').multiplyScalar(0.55 + 0.45 * Math.abs(Math.sin(Math.atan2(x, z) * 14)));
    const patch = Math.sin(x * 4.1 + seed * 30) * Math.sin(z * 4.3 + seed * 17) * Math.sin(y * 3.7 + seed * 9);
    return patch > 0.3 ? new THREE.Color('#efe0b8') : flesh.clone().multiplyScalar(0.85 + 0.3 * noise(seed, Math.round((x + z) * 6)));
  });
  const roots = Array.from({ length: 9 }, (_, i) => {
    const a = (i / 9) * Math.PI * 2 + noise(seed, i + 10);
    const out = 0.1 + noise(seed, i + 20) * 0.55;
    const deep = -1.5 - noise(seed, i + 30) * 1.3;
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(Math.cos(a) * 0.5, -0.2, Math.sin(a) * 0.5), new THREE.Vector3(Math.cos(a) * (0.5 + out * 0.5), deep * 0.5, Math.sin(a) * (0.5 + out * 0.5)),
      new THREE.Vector3(Math.cos(a + 0.6) * (0.4 + out), deep, Math.sin(a + 0.6) * (0.4 + out)),
    ]);
    return tint(new THREE.TubeGeometry(curve, 10, 0.075, 5), () => new THREE.Color('#f2ead2'));
  });
  const merged = mergeGeometries([stem, cap, ...roots]);
  // Nothing grows straight
  const p = merged.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const y = Math.max(0, p.getY(i));
    p.setX(i, p.getX(i) + lean * (y / 3) ** 2 * 1.6);
  }
  merged.computeVertexNormals();
  return merged;
}

/** Fungi on a face: pores that burst and mushrooms that come out with their root. */
export class Growths {
  readonly root = new THREE.Group();
  private readonly spores: Spore[] = [];
  private readonly shrooms: Shroom[] = [];
  private readonly batches: Record<'rim' | 'hole' | 'ball', Batch>;
  private readonly flesh = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.38, clearcoat: 0.45, clearcoatRoughness: 0.3 });
  private pulled: { item: Item; by: THREE.Vector3 } | null = null;

  /** `soft` shows smooth blisters instead of holes, for those who cannot stand the sight of them. */
  constructor(c: Character, items: Item[], private readonly soft: boolean) {
    const spores = items.filter((i) => i.kind === 'spore' && i.hp > 0);
    const batch = (geometry: THREE.BufferGeometry, material: THREE.Material) => new Batch(this.root, geometry, material, spores.length);
    const { skin, pore, goo } = c.palette;
    this.batches = {
      rim: batch(new THREE.TorusGeometry(1, 0.24, 10, 26).scale(1, 1, 0.9), new THREE.MeshStandardMaterial({ color: pore, roughness: 0.5 })),
      hole: batch(new THREE.CircleGeometry(1, 24).translate(0, 0, 0.12), new THREE.MeshStandardMaterial({ color: '#2a130c', roughness: 0.35 })),
      ball: batch(new THREE.SphereGeometry(1, 20, 14), new THREE.MeshPhysicalMaterial({ color: '#ffffff', roughness: 0.3, clearcoat: 0.7 })),
    };
    for (const item of spores) {
      const normal = new THREE.Vector3().copy(itemNormal(c, item) as THREE.Vector3);
      const tone = soft
        ? new THREE.Color(skin)
        : new THREE.Color(goo?.deep ?? '#a884cf').lerp(new THREE.Color(goo?.pale ?? '#ffffff'), noise(item.seed, 1) * 0.6);
      this.spores.push({
        item, normal, base: new THREE.Vector3().copy(itemPosition(c, item) as THREE.Vector3), rotation: new THREE.Quaternion().setFromUnitVectors(Z, normal),
        slots: { rim: this.batches.rim.add(), hole: this.batches.hole.add(), ball: this.batches.ball.add(tone) }, closing: -1,
      });
    }
    this.spores.forEach((s) => this.poseSpore(s));
    for (const item of items) {
      if (item.kind !== 'shroom' || item.hp <= 0) continue;
      const normal = new THREE.Vector3().copy(itemNormal(c, item) as THREE.Vector3);
      const axis = normal.clone().add(new THREE.Vector3(0, 0.55, 0)).normalize();
      const mesh = new THREE.Mesh(shroomGeometry(item.seed), this.flesh);
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.scale.setScalar(item.r * UNIT * 0.72);
      mesh.quaternion.setFromUnitVectors(Y, axis).multiply(new THREE.Quaternion().setFromAxisAngle(Y, item.seed * 6));
      this.root.add(mesh);
      this.shrooms.push({ item, mesh, axis, base: new THREE.Vector3().copy(itemPosition(c, item) as THREE.Vector3) });
    }
    this.update(0, 0);
  }

  private poseSpore(s: Spore): void {
    const r = s.item.r * UNIT;
    const { rim, hole, ball } = this.batches;
    const at = (scale: THREE.Vector3, out: number) => new THREE.Matrix4().compose(s.base.clone().addScaledVector(s.normal, out), s.rotation, scale);
    const open = s.closing < 0 ? 1 : Math.max(0, 1 - (s.closing / CLOSING) ** 2);
    const all = r * (0.35 + 0.65 * open);
    const full = s.closing < 0;
    const holes = !this.soft && open > 0;
    rim.set(s.slots.rim, holes ? at(new THREE.Vector3(all, all, r * open), 0) : null);
    hole.set(s.slots.hole, holes ? at(new THREE.Vector3(all, all, r), 0) : null);
    ball.set(s.slots.ball, full ? at(this.soft ? new THREE.Vector3(r * 0.95, r * 0.95, r * 0.32) : new THREE.Vector3(r * 0.86, r * 0.86, r * 0.8), this.soft ? 0 : r * 0.14) : null);
  }

  /** Where a mushroom is rooted and which way it grows, or null for anything else. */
  stand(item: Item): { base: THREE.Vector3; axis: THREE.Vector3 } | null {
    const s = this.shrooms.find((x) => x.item === item);
    return s ? { base: s.base.clone(), axis: s.axis.clone() } : null;
  }

  /** The mushroom under a ray, by its cap or its stem: many lean out over the edge of the face. */
  pick(ray: THREE.Ray): Item | null {
    let best: Item | null = null;
    let nearest = Infinity;
    const sphere = new THREE.Sphere();
    const at = new THREE.Vector3();
    for (const { item, base, axis } of this.shrooms)
      for (const [up, size] of [[0.4, 0.8], [1.9, 1.45]]) {
        const r = item.r * UNIT * 0.72;
        sphere.set(base.clone().addScaledVector(axis, r * up * 1.3), r * size);
        if (!ray.intersectSphere(sphere, at)) continue;
        const d = at.distanceTo(ray.origin);
        if (d < nearest) [best, nearest] = [item, d];
      }
    return best;
  }

  pull(item: Item | null, by = new THREE.Vector3()): void {
    this.pulled = item && { item, by: by.clone() };
  }

  /** Hands over a mushroom that has come out, root and all. */
  take(item: Item): THREE.Mesh | null {
    const index = this.shrooms.findIndex((s) => s.item === item);
    if (index < 0) return null;
    this.pull(null);
    return this.shrooms.splice(index, 1)[0].mesh;
  }

  /** A pore has burst. Returns where and which way. */
  burst(item: Item): { at: THREE.Vector3; normal: THREE.Vector3 } | null {
    const s = this.spores.find((x) => x.item === item);
    if (!s) return null;
    s.closing = 0;
    this.poseSpore(s);
    return { at: s.base.clone(), normal: s.normal.clone() };
  }

  update(dt: number, time: number): void {
    for (const s of this.spores) {
      if (s.closing < 0 || s.closing > CLOSING) continue;
      s.closing += dt;
      this.poseSpore(s);
    }
    for (const { item, mesh, base } of this.shrooms) {
      mesh.position.copy(base);
      if (this.pulled?.item === item) mesh.position.add(this.pulled.by);
      // They breathe a little
      const s = item.r * UNIT * 0.72;
      mesh.scale.set(s * (1 + 0.012 * Math.sin(time * 1.6 + item.seed * 9)), s * (1 - 0.012 * Math.sin(time * 1.6 + item.seed * 9)), s);
    }
  }

  dispose(): void {
    for (const b of Object.values(this.batches)) b.dispose();
    for (const { mesh } of this.shrooms) mesh.geometry.dispose();
    this.flesh.dispose();
    this.root.removeFromParent();
  }
}

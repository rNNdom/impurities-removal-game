import * as THREE from 'three';
import { bend, fold, FOLD, fromPouch, isExposed, isTucked, LIP_Z, lipEdge, LIPS, planeToPouch, SCULPT, type Lip, type Pouch, type Vector } from '../pouch';
import type { Item } from '../types';
import { noise } from './strand';
import { createClamp, type ClampModel } from './tool-models';

const SCALE = SCULPT.scale / 100;
const RISE = (600 - SCULPT.y) / 100;

/** From the pouch to the scene. */
export function pouchToWorld(q: Vector): THREE.Vector3 {
  const p = fromPouch(q);
  return new THREE.Vector3(p.x * SCALE, p.y * SCALE + RISE, p.z * SCALE);
}
const direction = (x: number, y: number, z: number) => pouchToWorld({ x, y, z }).sub(pouchToWorld({ x: 0, y: 0, z: 0 })).normalize();

/** Where each cord is tied: behind the ear and to the shirt. In sculpture units. */
const ANCHORS: Record<Lip, THREE.Vector3> = { upper: new THREE.Vector3(1.02, 0.36, -0.12), lower: new THREE.Vector3(0.98, -1.66, 0.62) };

interface Holder {
  model: ClampModel;
  cord: THREE.Mesh;
  /** Seconds since it bit, for the snap of its jaws. */
  age: number;
}

interface Lump {
  item: Item;
  mesh: THREE.Mesh;
  at: { x: number; y: number };
  /** How far out it is with the pouch open: resting on the flesh behind it, not buried in it. */
  z: number;
  /** Where it is right now, moved by the flesh. */
  now: Vector;
  seen: number;
}

function lumpGeometry(seed: number): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(1, 40, 28);
  const p = g.getAttribute('position');
  const [a, b, c] = [seed * 19, seed * 7 + 1, seed * 31];
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
    const s = 1 + 0.13 * Math.sin(x * 4 + a) * Math.cos(y * 2.6 + b) + 0.1 * Math.sin(z * 4 + x * 5 + c) * Math.cos(y * 4 + a) + 0.03 * Math.sin(x * 13 + b) * Math.sin(y * 8 + z * 7);
    p.setXYZ(i, x * s, y * s, z * s);
  }
  g.computeVertexNormals();
  return g;
}

/** A stone: lumpy, chalky and pitted. */
function stoneGeometry(seed: number): THREE.BufferGeometry {
  const g = lumpGeometry(seed);
  const p = g.getAttribute('position');
  const pits = Array.from({ length: 16 }, (_, i) => {
    const [a, z] = [noise(seed, i) * Math.PI * 2, noise(seed, i + 20) * 2 - 1];
    return { x: Math.cos(a) * Math.sqrt(1 - z * z), y: Math.sin(a) * Math.sqrt(1 - z * z), z, r: 0.14 + noise(seed, i + 40) * 0.16 };
  });
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
    const length = Math.hypot(x, y, z);
    let s = 1 + 0.035 * Math.sin(x * 17 + seed * 9) * Math.sin(y * 15) * Math.sin(z * 16 + seed * 5);
    for (const pit of pits) s -= 0.15 * Math.exp(-((x / length - pit.x) ** 2 + (y / length - pit.y) ** 2 + (z / length - pit.z) ** 2) / pit.r ** 2);
    p.setXYZ(i, x * s, y * s, z * s);
  }
  g.computeVertexNormals();
  return g;
}

/** What is inside the pouch, and what keeps it open. */
export class PouchView {
  readonly root = new THREE.Group();
  private readonly lumps: Lump[];
  private readonly holders: Record<Lip, Holder>;
  private readonly sebum = new THREE.MeshPhysicalMaterial({ color: '#d7a72f', roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.12 });
  private readonly stone = new THREE.MeshStandardMaterial({ color: '#e2cd8c', roughness: 0.9 });
  /** The one the tweezers have, and how far they have brought it. */
  private pulled: { item: Item; by: THREE.Vector3 } | null = null;
  private readonly cordMaterial = new THREE.MeshStandardMaterial({ color: '#f3bd45', roughness: 0.8 });
  /** 0 as found, 1 rinsed. */
  clean = 0;

  constructor(readonly pouch: Pouch, items: Item[], skin: THREE.Mesh) {
    const ray = new THREE.Raycaster();
    const inwards = direction(0, 0, -1);
    skin.updateMatrixWorld();
    this.lumps = items.filter(isTucked).map((item) => {
      const hard = item.kind === 'stone';
      const mesh = hard ? new THREE.Mesh(stoneGeometry(item.seed), this.stone) : new THREE.Mesh(lumpGeometry(item.seed), this.sebum);
      mesh.castShadow = mesh.receiveShadow = true;
      this.root.add(mesh);
      const at = planeToPouch(item);
      // The mesh is modelled open. Around the middle as well, or a bump beside it would still cover half of it
      const r = item.r / SCULPT.scale;
      const depths = [[0, 0], [0.6, 0], [-0.6, 0], [0, 0.6], [0, -0.6]].map(([dx, dy]) => {
        ray.set(pouchToWorld({ x: at.x + dx * r, y: at.y + dy * r, z: 0.8 }).applyMatrix4(skin.matrixWorld), inwards);
        const hit = ray.intersectObject(skin, false)[0];
        return hit ? 0.8 - hit.distance / SCALE : 0;
      });
      return { item, mesh, at, now: { ...at, z: 0 }, seen: item.hp, z: Math.min(0.25, Math.max(0.05, depths[0], ...depths.map((d) => d - r * 0.35)) + r * (hard ? 0.55 : 0.3)) };
    });
    this.holders = Object.fromEntries(LIPS.map((lip) => {
      const model = createClamp();
      model.root.scale.setScalar(0.5);
      const cord = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 10), this.cordMaterial);
      cord.castShadow = true;
      this.root.add(model.root, cord);
      return [lip, { model, cord, age: 9 }];
    })) as unknown as Record<Lip, Holder>;
    this.clean = this.share;
    this.update(0, null, false);
  }

  private get share(): number {
    const all = this.lumps.length + this.taken;
    return all ? (this.taken + this.lumps.filter((l) => l.item.hp <= 0).length) / all : 1;
  }

  /**
   * The lump a ray meets first: how far out it is, and how far it is from where the rules have it.
   * What is seen is what gets scraped, from any angle.
   */
  pick(ray: THREE.Ray): { z: number; dx: number; dy: number } | null {
    let best: Lump | null = null;
    let nearest = Infinity;
    const sphere = new THREE.Sphere();
    const at = new THREE.Vector3();
    for (const l of this.lumps) {
      if (!l.mesh.visible) continue;
      l.mesh.getWorldPosition(sphere.center);
      sphere.radius = Math.max(l.mesh.scale.x, 0.12) * 1.1;
      if (!ray.intersectSphere(sphere, at)) continue;
      const d = at.distanceTo(ray.origin);
      if (d < nearest) [best, nearest] = [l, d];
    }
    return best && { z: best.now.z, dx: best.now.x - best.at.x, dy: best.now.y - best.at.y };
  }

  /** Where one of the lumps is right now, or null for anything else. */
  spot(item: Item): THREE.Vector3 | null {
    const lump = this.lumps.find((l) => l.item === item);
    return lump ? pouchToWorld(lump.now) : null;
  }

  /** Straight out of the pouch. */
  readonly outwards = direction(0, 0, 1);

  /** The tweezers drag a stone some distance, or let go of it. */
  pull(item: Item | null, by = new THREE.Vector3()): void {
    this.pulled = item && { item, by: by.clone() };
  }

  /** Hands over what has come out, to be thrown away by someone else. */
  take(item: Item): THREE.Mesh | null {
    const index = this.lumps.findIndex((l) => l.item === item);
    if (index < 0) return null;
    this.pull(null);
    this.taken++;
    return this.lumps.splice(index, 1)[0].mesh;
  }
  private taken = 0;

  bit(lip: Lip): void {
    this.holders[lip].age = 0;
  }

  /** Where a point just over the lips or, if they are apart, inside the pouch is. */
  touch(x: number, y: number): THREE.Vector3 {
    const { state } = this.pouch;
    return pouchToWorld({ x, y, z: isExposed(x, y, state, 0) ? 0.2 : 0.4 });
  }

  /** Tip and direction of each finger that holds a lip. */
  grip(lip: Lip): { tip: THREE.Vector3; along: THREE.Vector3 }[] {
    const { state } = this.pouch;
    const at = lip === 'upper' ? state.upperAt : state.lowerAt;
    const up = lip === 'upper' ? 1 : -1;
    return [-1, 1].map((side) => {
      const x = at + side * 0.075;
      return { tip: this.onLip(x, lip, up * 0.03, 0.08), along: direction(side * 0.16, up * 0.75, 0.55) };
    });
  }

  private onLip(x: number, lip: Lip, over: number, out: number): THREE.Vector3 {
    const { state } = this.pouch;
    const { x: sx, y: sy, z: sz } = bend({ x, y: FOLD.middle, z: LIP_Z[lip] }, { ...state, upper: 1, lower: 1 });
    return pouchToWorld({ x: sx, y: lipEdge(x, lip, state) + over + (sy - FOLD.middle), z: sz + out });
  }

  /** `dragged` is the lip that is being pulled with a clamp right now. */
  update(dt: number, camera: THREE.Vector3 | null, clamping: boolean): void {
    const { pouch } = this;
    const { state } = pouch;
    this.clean += (this.share - this.clean) * (1 - Math.exp(-dt * 3));
    const open = Math.min(1, (state.upper + state.lower) / 2);
    for (const l of this.lumps) {
      const { hp, r, seed } = l.item;
      l.mesh.visible = hp > 0 && open > 0.01;
      if (!l.mesh.visible) continue;
      l.seen += (hp - l.seen) * (1 - Math.exp(-dt * 14));
      const hard = l.item.kind === 'stone';
      const size = (hard ? 1 : 0.45 + 0.55 * l.seen) * (r / SCULPT.scale) * SCALE;
      // Stuck to the flesh it moves with it, and sinks behind its lip as that closes, or it would poke through
      const lip = Math.min(1, l.at.y > FOLD.middle ? state.upper : state.lower);
      l.now = {
        x: l.at.x + state.sway.x * 0.3, y: fold(l.at.x, l.at.y, state) + state.sway.y * 0.3, z: l.z - 0.24 * (1 - lip) - 0.02 * (1 - l.seen),
      };
      l.mesh.position.copy(pouchToWorld(l.now));
      if (this.pulled?.item === l.item) l.mesh.position.add(this.pulled.by);
      l.mesh.rotation.set(seed * 6, seed * 3, 0.42 + (seed - 0.5) * 0.7);
      l.mesh.scale.set(size * 1.12, size * (hard ? 0.9 : 0.62 + 0.1 * l.seen), size * (hard ? 0.9 : 0.7));
    }
    for (const lip of LIPS) {
      const { model, cord } = this.holders[lip];
      const holder = this.holders[lip];
      holder.age += dt;
      const dragged = clamping && pouch.grab?.lip === lip;
      const bitten = pouch.clamps[lip] !== null;
      model.root.visible = dragged || bitten;
      cord.visible = bitten;
      if (!model.root.visible || !camera) continue;
      const at = lip === 'upper' ? state.upperAt : state.lowerAt;
      const up = lip === 'upper' ? 1 : -1;
      const tip = this.onLip(at, lip, up > 0 ? -0.01 : -0.035, 0.06);
      const y = direction(0, up * 0.5, 0.3);
      const x = y.clone().cross(camera.clone().sub(tip)).normalize();
      model.root.position.copy(tip);
      model.root.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, x.clone().cross(y)));
      model.gape(dragged ? 0.12 : Math.max(0.1, 0.5 * Math.exp(-holder.age * 14)));
      if (!bitten) continue;
      const from = model.ring.clone().multiplyScalar(model.root.scale.x).applyQuaternion(model.root.quaternion).add(tip);
      const to = ANCHORS[lip].clone().multiplyScalar(SCALE).add(new THREE.Vector3(0, RISE, 0));
      const along = to.clone().sub(from);
      const length = along.length();
      cord.position.copy(from).addScaledVector(along, 0.5);
      cord.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), along.normalize());
      const width = Math.min(0.05, 0.07 / Math.sqrt(length + 0.3));
      cord.scale.set(width, length, width);
    }
  }

  dispose(): void {
    this.root.removeFromParent();
    this.root.traverse((o) => o instanceof THREE.Mesh && o.geometry.dispose());
    this.sebum.dispose();
    this.stone.dispose();
    this.cordMaterial.dispose();
  }
}

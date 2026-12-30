import * as THREE from 'three';
import { isTucked, SCULPT, type Hideout, type Vector } from '../hideout';
import type { Item, Point } from '../types';
import { probe } from './probe';
import type { SkinUniforms } from './skin';
import { noise } from './strand';
import { createClamp, type ClampModel } from './tool-models';

export const SCALE = SCULPT.scale / 100;
const RISE = (600 - SCULPT.y) / 100;

export const sculptToWorld = (p: Vector) => new THREE.Vector3(p.x * SCALE, p.y * SCALE + RISE, p.z * SCALE);
export const worldToSculpt = (p: THREE.Vector3): Vector => ({ x: p.x / SCALE, y: (p.y - RISE) / SCALE, z: p.z / SCALE });

/** One of the things to take out. */
export interface Piece {
  item: Item;
  mesh: THREE.Mesh;
  at: Point;
  /** How far out it rests on the flesh behind it, with everything open. */
  z: number;
  /** Where it is right now, in the space of the hideout. */
  now: Vector;
  seen: number;
  /** Modelled with the face, so it has its own size, and its own place with everything open. */
  own: Vector | null;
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

/** How far a stain of sebum spreads, in times the radius of its item. */
const STAIN = 1.5;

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

/** A clamp and the cord that holds it. */
export class Holder {
  readonly model: ClampModel = createClamp();
  readonly cord: THREE.Mesh;
  /** Seconds since it bit, for the snap of its jaws. */
  age = 9;

  constructor(parent: THREE.Object3D, cordMaterial: THREE.Material) {
    this.model.root.scale.setScalar(0.5);
    this.cord = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 10), cordMaterial);
    this.cord.castShadow = true;
    parent.add(this.model.root, this.cord);
  }

  /** `anchor` is where the cord is tied, once it has bitten. */
  pose(state: 'away' | 'dragged' | 'biting', camera: THREE.Vector3, tip: THREE.Vector3, along: THREE.Vector3, anchor: THREE.Vector3): void {
    const { model, cord } = this;
    model.root.visible = state !== 'away';
    cord.visible = state === 'biting';
    if (state === 'away') return;
    const x = along.clone().cross(camera.clone().sub(tip)).normalize();
    model.root.position.copy(tip);
    model.root.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, along, x.clone().cross(along)));
    model.gape(state === 'dragged' ? 0.12 : Math.max(0.1, 0.5 * Math.exp(-this.age * 14)));
    if (state !== 'biting') return;
    const from = model.ring.clone().multiplyScalar(model.root.scale.x).applyQuaternion(model.root.quaternion).add(tip);
    const span = anchor.clone().sub(from);
    const length = span.length();
    cord.position.copy(from).addScaledVector(span, 0.5);
    cord.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), span.normalize());
    const width = Math.min(0.05, 0.07 / Math.sqrt(length + 0.3));
    cord.scale.set(width, length, width);
  }
}

/** What the scene asks of a hideout, whether it is one or several worked as one. */
export interface HideoutScene {
  readonly root: THREE.Group;
  readonly hideout: Hideout;
  /** 0 as found, 1 rinsed. */
  readonly clean: number;
  locate(ray: THREE.Ray, pieces: boolean): Point | null;
  spot(item: Item): THREE.Vector3 | null;
  pull(item: Item | null, by?: THREE.Vector3): void;
  take(item: Item): THREE.Mesh | null;
  update(dt: number, camera: THREE.Vector3, clamping: boolean): void;
  dispose(): void;
  touch(q: Point): THREE.Vector3;
  grip(): { tip: THREE.Vector3; along: THREE.Vector3 }[];
  bite(part: string): void;
  dress(uniforms: SkinUniforms): void;
  /** Straight out of it, in the scene; of several, out of the one an item is in. */
  outwards(item?: Item): THREE.Vector3;
  /** Stains of sebum for the skin to paint, from `from` on. Returns where the next one goes. */
  stains(out: THREE.Vector4[], from?: number): number;
}

/** What a hideout holds and what keeps it open. Each kind says where its space is and how it moves. */
export abstract class HideoutView implements HideoutScene {
  readonly root = new THREE.Group();
  protected pieces: Piece[] = [];
  // Sebum is a stain the skin paints itself (see stains()): its piece only marks where it is, to aim at it
  private readonly sebum = new THREE.MeshBasicMaterial({ visible: false });
  private readonly stone = new THREE.MeshStandardMaterial({ color: '#e2cd8c', roughness: 0.9 });
  protected readonly cordMaterial = new THREE.MeshStandardMaterial({ color: '#f3bd45', roughness: 0.8 });
  /** The one the tweezers have, and how far they have brought it. */
  private pulled: { item: Item; by: THREE.Vector3 } | null = null;
  private readonly amount: number;
  /** 0 as found, 1 rinsed. */
  clean = 0;

  constructor(readonly hideout: Hideout, items: Item[], skin: THREE.Mesh, own: Partial<Record<Item['kind'], THREE.Mesh>> = {}) {
    const inwards = this.outwards().negate();
    const START = 1.1;
    skin.updateMatrixWorld();
    this.amount = items.filter(isTucked).length;
    const resting: { piece: Piece; r: number; hard: boolean }[] = [];
    for (const item of items) {
      const baked = own[item.kind];
      if (!isTucked(item) && !baked) continue;
      const hard = item.kind === 'stone';
      const mesh = baked ?? (hard ? new THREE.Mesh(stoneGeometry(item.seed), this.stone) : new THREE.Mesh(new THREE.SphereGeometry(1, 8, 6), this.sebum));
      mesh.castShadow = hard || !!baked;
      mesh.receiveShadow = true;
      this.root.add(mesh);
      const at = hideout.fromPlane(item);
      const piece: Piece = { item, mesh, at, z: 0, now: { ...at, z: 0 }, seen: item.hp, own: null };
      this.pieces.push(piece);
      if (baked) {
        piece.own = piece.now = this.unproject(mesh.position);
        piece.z = piece.own.z;
        continue;
      }
      resting.push({ piece, r: item.r / SCULPT.scale, hard });
    }
    // The skin is modelled open. Around the middle as well, or a bump beside it would still cover half of it
    const AROUND = [[0, 0], [0.6, 0], [-0.6, 0], [0, 0.6], [0, -0.6]];
    const hits = probe(skin, resting.flatMap(({ piece: { at }, r }) =>
      AROUND.map(([dx, dy]) => this.project({ x: at.x + dx * r, y: at.y + dy * r, z: START }).applyMatrix4(skin.matrixWorld))), inwards);
    resting.forEach(({ piece, r, hard }, i) => {
      const depths = AROUND.map((_, k) => {
        const hit = hits[i * AROUND.length + k];
        return hit === null ? 0 : START - hit / SCALE;
      });
      // A stone sits on the flesh; a stain lies right on it, over the middle
      piece.z = hard ? Math.max(depths[0], ...depths.map((d) => d - r * 0.35)) + r * 0.55 : depths[0];
    });
    this.clean = this.share;
  }

  /**
   * Stains of sebum still there, for the skin to paint: middle in the space of the sculpture (where the skin is as
   * modelled, before it folds) and how far each spreads. Written from `from` on; returns where the next one goes.
   */
  stains(out: THREE.Vector4[], from = 0): number {
    let next = from;
    for (const p of this.pieces) {
      if (p.item.kind !== 'sebum' || p.item.hp <= 0 || next >= out.length) continue;
      const { x, y, z } = worldToSculpt(this.project({ ...p.at, z: p.z }));
      // Wiped, it shrinks towards its middle until nothing is left
      out[next++].set(x, y, z, (p.item.r / SCULPT.scale) * STAIN * (0.25 + 0.75 * p.seen));
    }
    return next;
  }

  /** Between its space and the scene. */
  abstract project(q: Vector): THREE.Vector3;
  protected abstract unproject(p: THREE.Vector3): Vector;
  /** Straight out of it, in the scene. */
  abstract outwards(): THREE.Vector3;
  /** Depth of the plane on which the hand moves. */
  protected abstract readonly level: number;
  /** Where a piece is as things are, or null when it is covered. */
  protected abstract settle(piece: Piece): Vector | null;
  /** Where a tool that hovers over some point rests. */
  abstract touch(q: Point): THREE.Vector3;
  /** Tip and direction of each finger that holds an edge. */
  abstract grip(): { tip: THREE.Vector3; along: THREE.Vector3 }[];
  /** A clamp has just closed on the edge. */
  abstract bite(part: string): void;
  protected abstract poseHolders(dt: number, camera: THREE.Vector3, clamping: boolean): void;
  /** Tells the skin how to move. */
  abstract dress(uniforms: SkinUniforms): void;

  private get share(): number {
    const left = this.pieces.filter((p) => isTucked(p.item) && p.item.hp > 0).length;
    return this.amount ? 1 - left / this.amount : 1;
  }

  /**
   * The point of its space under a ray. With `pieces`, the one the ray meets first counts, wherever it is:
   * what is seen is what gets worked on, from any angle.
   */
  locate(ray: THREE.Ray, pieces: boolean): Point | null {
    const at = (t: number) => this.unproject(ray.origin.clone().addScaledVector(ray.direction, t));
    const [a, b] = [at(0), at(1)];
    if (b.z >= a.z) return null;
    const piece = pieces ? this.first(ray) : null;
    const q = at((a.z - (piece?.now.z ?? this.level)) / (a.z - b.z));
    return piece ? { x: q.x - piece.now.x + piece.at.x, y: q.y - piece.now.y + piece.at.y } : { x: q.x, y: q.y };
  }

  private first(ray: THREE.Ray): Piece | null {
    let best: Piece | null = null;
    let nearest = Infinity;
    const sphere = new THREE.Sphere();
    const at = new THREE.Vector3();
    for (const p of this.pieces) {
      if (!p.mesh.visible || !isTucked(p.item)) continue;
      p.mesh.getWorldPosition(sphere.center);
      sphere.radius = p.own ? 0.3 : Math.max(p.mesh.scale.x, 0.12) * 1.1;
      if (!ray.intersectSphere(sphere, at)) continue;
      const d = at.distanceTo(ray.origin);
      if (d < nearest) [best, nearest] = [p, d];
    }
    return best;
  }

  /** Where one of the pieces is right now, or null for anything else. */
  spot(item: Item): THREE.Vector3 | null {
    const piece = this.pieces.find((p) => p.item === item);
    return piece ? this.project(piece.now) : null;
  }

  /** The tweezers drag a piece some distance, or let go of it. */
  pull(item: Item | null, by = new THREE.Vector3()): void {
    this.pulled = item && { item, by: by.clone() };
  }

  /** Hands over what has come out, to be thrown away by someone else. */
  take(item: Item): THREE.Mesh | null {
    const index = this.pieces.findIndex((p) => p.item === item);
    if (index < 0) return null;
    this.pull(null);
    return this.pieces.splice(index, 1)[0].mesh;
  }

  update(dt: number, camera: THREE.Vector3, clamping: boolean): void {
    this.clean += (this.share - this.clean) * (1 - Math.exp(-dt * 3));
    for (const p of this.pieces) {
      const { hp, r, seed, kind } = p.item;
      // What is not tucked away stays where it is
      const settled = isTucked(p.item) ? this.settle(p) : { ...p.at, z: p.z };
      p.mesh.visible = hp > 0 && !!settled;
      if (hp <= 0 || !settled) continue;
      p.now = p.own ? { x: p.own.x + settled.x - p.at.x, y: p.own.y + settled.y - p.at.y, z: settled.z } : settled;
      p.mesh.position.copy(this.project(p.now));
      if (this.pulled?.item === p.item) p.mesh.position.add(this.pulled.by);
      if (p.own) continue;
      p.seen += (hp - p.seen) * (1 - Math.exp(-dt * 14));
      const size = (r / SCULPT.scale) * SCALE;
      if (kind === 'stone') {
        p.mesh.rotation.set(seed * 6, seed * 3, 0.42 + (seed - 0.5) * 0.7);
        p.mesh.scale.set(size * 1.12, size * 0.9, size * 0.9);
        continue;
      }
      p.mesh.scale.setScalar(size * STAIN * 0.6);
    }
    this.poseHolders(dt, camera, clamping);
  }

  dispose(): void {
    this.root.removeFromParent();
    this.root.traverse((o) => o instanceof THREE.Mesh && o.geometry.dispose());
    for (const m of [this.sebum, this.stone, this.cordMaterial]) m.dispose();
  }
}

import * as THREE from 'three';
import type { Vector } from '../hideout';
import { HINGE, LID_EDGE, lidAngles, overLid, turnLid, type Lid } from '../lid';
import type { Item, Point } from '../types';
import { HideoutView, Holder, SCALE, sculptToWorld, worldToSculpt, type Piece } from './hideout-view';
import { shapeFold } from './sculpt/fold';
import type { SkinUniforms } from './skin';
import { Strand } from './strand';

/** Strings of grease between the scalp and the wig: where they start, where they are stuck to the lid, and how far they hold. */
const STRINGS: { from: Vector; to: Vector; r: number; holds: number }[] = [
  { from: { x: 0.18, y: 0.92, z: 0.62 }, to: { x: 0.2, y: 1, z: 0.6 }, r: 0.03, holds: 0.86 },
  { from: { x: 0.33, y: 0.86, z: 0.64 }, to: { x: 0.36, y: 0.99, z: 0.64 }, r: 0.026, holds: 0.62 },
  { from: { x: 0.47, y: 0.86, z: 0.62 }, to: { x: 0.5, y: 0.99, z: 0.62 }, r: 0.034, holds: 0.74 },
  { from: { x: 0.6, y: 0.86, z: 0.58 }, to: { x: 0.64, y: 0.99, z: 0.58 }, r: 0.028, holds: 0.55 },
  { from: { x: 0.72, y: 0.9, z: 0.5 }, to: { x: 0.8, y: 0.99, z: 0.48 }, r: 0.03, holds: 0.68 },
];
const GREASE = [new THREE.Color('#c99a2e'), new THREE.Color('#ecd27a')];
/** The curl on the other side of the wig, where the cord is tied. */
const ANCHOR = sculptToWorld({ x: -0.62, y: 1.52, z: 0.35 });

/** The lid of a wig. */
export class LidView extends HideoutView {
  protected readonly level = 0.6;
  private readonly holder: Holder;
  private readonly strings: { spec: (typeof STRINGS)[number]; strand: Strand }[];
  /** A string has just snapped, here. */
  onSnap: (at: THREE.Vector3) => void = () => {};

  constructor(private readonly lid: Lid, items: Item[], skin: THREE.Mesh, private readonly wig: THREE.Mesh, own: Partial<Record<Item['kind'], THREE.Mesh>>) {
    super(lid, items, skin, own);
    this.holder = new Holder(this.root, this.cordMaterial);
    const greasy = items.some((i) => i.kind === 'sebum' && i.hp > 0);
    this.strings = (greasy ? STRINGS : []).map((spec) => {
      const strand = new Strand(0.08, 20, 9);
      this.root.add(strand.mesh);
      return { spec, strand };
    });
  }

  project(q: Vector): THREE.Vector3 {
    return sculptToWorld(q);
  }
  protected unproject(p: THREE.Vector3): Vector {
    return worldToSculpt(p);
  }
  outwards(): THREE.Vector3 {
    return new THREE.Vector3(0, 0.25, 1).normalize();
  }

  protected settle({ at, z }: Piece): Vector | null {
    return this.lid.open < 0.03 ? null : { ...at, z };
  }

  touch(q: Point): THREE.Vector3 {
    return this.project({ ...q, z: this.lid.isOpen && overLid(q) ? 0.66 : 0.85 });
  }

  private edge(dx: number, dy: number, dz: number): THREE.Vector3 {
    return this.project(turnLid({ x: LID_EDGE.x + dx, y: LID_EDGE.y + dy, z: LID_EDGE.z + dz }, this.lid.open));
  }

  grip(): { tip: THREE.Vector3; along: THREE.Vector3 }[] {
    if (!this.lid.held) return [];
    return [-1, 1].map((side) => ({ tip: this.edge(-0.1 + side * 0.08, 0.02, 0.1), along: new THREE.Vector3(side * 0.2 + 0.25, -0.6, 0.7) }));
  }

  bite(): void {
    this.holder.age = 0;
  }

  protected poseHolders(dt: number, camera: THREE.Vector3, clamping: boolean): void {
    const { lid } = this;
    this.holder.age += dt;
    const tip = this.edge(0, 0.02, 0.06);
    const along = this.edge(-0.05, 0.4, 0.22).sub(tip).normalize();
    this.holder.pose(lid.clamped !== null ? 'biting' : clamping && lid.held ? 'dragged' : 'away', camera, tip, along, ANCHOR);

    const { turn, tilt, drop } = lidAngles(lid.open);
    const hinge = this.project(HINGE);
    this.wig.quaternion.setFromEuler(new THREE.Euler(tilt, 0, turn, 'ZYX'));
    this.wig.position.copy(hinge).sub(hinge.clone().applyQuaternion(this.wig.quaternion));
    this.wig.position.y -= drop * SCALE;

    for (const { spec, strand } of [...this.strings]) {
      const a = this.project(spec.from);
      const b = this.project(turnLid(spec.to, lid.open));
      strand.mesh.visible = lid.open > 0.04;
      if (lid.open > spec.holds) {
        this.strings.splice(this.strings.findIndex((s) => s.strand === strand), 1);
        strand.dispose();
        this.onSnap(a.lerp(b, 0.5));
        continue;
      }
      if (!strand.mesh.visible) continue;
      const thin = Math.min(1.2, 0.5 / Math.max(0.2, a.distanceTo(b)));
      strand.update((t, position, color) => {
        position.lerpVectors(a, b, t);
        position.z += 0.05 * Math.sin(t * Math.PI);
        color.lerpColors(GREASE[0], GREASE[1], Math.sin(t * 8) * 0.5 + 0.5);
        return spec.r * SCALE * (thin * 0.5 + Math.abs(t * 2 - 1) ** 3);
      });
    }
  }

  dress(uniforms: SkinUniforms): void {
    shapeFold(uniforms, null);
  }
}

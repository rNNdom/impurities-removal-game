import * as THREE from 'three';
import type { Vector } from '../hideout';
import { LIPS, Pouches, type Fold, type Lip, type Pouch } from '../pouch';
import type { Item, Point } from '../types';
import { HideoutView, Holder, sculptToWorld, worldToSculpt, type HideoutScene, type Piece } from './hideout-view';
import { shapeFold } from './sculpt/fold';
import type { SkinUniforms } from './skin';

/** A fold of skin. The skin itself is moved by its shader: see sculpt/fold.ts. */
export class PouchView extends HideoutView {
  protected readonly level: number;
  private readonly holders: Record<Lip, Holder>;

  /** `slot` is the one it has among the folds of the skin. */
  constructor(private readonly pouch: Pouch, items: Item[], skin: THREE.Mesh, own: Partial<Record<Item['kind'], THREE.Mesh>> = {}, private readonly slot = 0) {
    super(pouch, items, skin, own);
    const { inside, rest: [least, most] } = this.fold.shape;
    this.level = inside;
    this.holders = { upper: new Holder(this.root, this.cordMaterial), lower: new Holder(this.root, this.cordMaterial) };
    // Stains lie on the flesh wherever it is; only what sits on it is kept within bounds
    for (const p of this.pieces) if (!p.own && p.item.kind !== 'sebum') p.z = Math.min(most, Math.max(least, p.z));
  }

  private get fold(): Fold {
    return (this.hideout as Pouch).fold;
  }
  private direction(x: number, y: number, z: number): THREE.Vector3 {
    return this.project({ x, y, z }).sub(this.project({ x: 0, y: 0, z: 0 })).normalize();
  }

  project(q: Vector): THREE.Vector3 {
    return sculptToWorld(this.fold.toSculpt(q));
  }
  protected unproject(p: THREE.Vector3): Vector {
    return this.fold.fromSculpt(worldToSculpt(p));
  }
  outwards(): THREE.Vector3 {
    return this.direction(0, 0, 1);
  }

  /** Stuck to the flesh it moves with it, and sinks behind its lip as that closes, or it would poke through. */
  protected settle({ at, z, seen }: Piece): Vector | null {
    const { state } = this.pouch;
    if (state.upper + state.lower < 0.02) return null;
    const lip = Math.min(1, at.y > this.fold.shape.middle ? state.upper : state.lower);
    return { x: at.x + state.sway.x * 0.3, y: this.fold.across(at.x, at.y, state) + state.sway.y * 0.3, z: z - 0.24 * (1 - lip) - 0.02 * (1 - seen) };
  }

  touch({ x, y }: Point): THREE.Vector3 {
    const { inside, lipZ } = this.fold.shape;
    return this.project({ x, y, z: this.fold.exposes({ x, y }, this.pouch.state, 0) ? inside : lipZ.lower + 0.04 });
  }

  grip(): { tip: THREE.Vector3; along: THREE.Vector3 }[] {
    const { state, held } = this.pouch;
    if (!held) return [];
    const at = held === 'upper' ? state.upperAt : state.lowerAt;
    const up = held === 'upper' ? 1 : -1;
    return [-1, 1].map((side) => ({ tip: this.onLip(at + side * 0.075, held, up * 0.03, 0.08), along: this.direction(side * 0.16, up * 0.75, 0.55) }));
  }

  private onLip(x: number, lip: Lip, over: number, out: number): THREE.Vector3 {
    const { state } = this.pouch;
    const { middle, lipZ } = this.fold.shape;
    const { x: sx, y: sy, z: sz } = this.fold.bend({ x, y: middle, z: lipZ[lip] }, { ...state, upper: 1, lower: 1 });
    return this.project({ x: sx, y: this.fold.edge(x, lip, state) + over + (sy - middle), z: sz + out });
  }

  bite(lip: Lip): void {
    this.holders[lip].age = 0;
  }

  protected poseHolders(dt: number, camera: THREE.Vector3, clamping: boolean): void {
    const { state, clamps, held } = this.pouch;
    for (const lip of LIPS) {
      const holder = this.holders[lip];
      holder.age += dt;
      const up = lip === 'upper' ? 1 : -1;
      const tip = this.onLip(lip === 'upper' ? state.upperAt : state.lowerAt, lip, up > 0 ? -0.01 : -0.035, 0.06);
      holder.pose(clamps[lip] !== null ? 'biting' : clamping && held === lip ? 'dragged' : 'away', camera, tip, this.direction(0, up * 0.5, 0.3), sculptToWorld(this.fold.shape.anchors[lip]));
    }
  }

  dress(uniforms: SkinUniforms): void {
    const { state } = this.pouch;
    uniforms.uFold.value[this.slot].set(state.upper, state.lower, state.upperAt, state.lowerAt);
    uniforms.uSway.value[this.slot].set(state.sway.x, state.sway.y, state.sway.z);
    shapeFold(uniforms, this.fold, this.slot);
  }
}

/** Several folds of one face, each shown by a view of its own and worked as one. Parts are named `n:lip`. */
export class FoldsView implements HideoutScene {
  readonly root = new THREE.Group();
  private readonly views: PouchView[];

  constructor(readonly hideout: Pouches, items: Item[], skin: THREE.Mesh, own: Partial<Record<Item['kind'], THREE.Mesh>> = {}) {
    this.views = hideout.pouches.map((pouch, i) => {
      const mine = items.filter((item) => hideout.owner(item) === i);
      const theirs = Object.fromEntries(Object.entries(own).filter(([kind]) => mine.some((item) => item.kind === kind)));
      const view = new PouchView(pouch, mine, skin, theirs, i);
      this.root.add(view.root);
      return view;
    });
  }

  private shift(index: number, q: Point): Point {
    return { x: q.x + index * Pouches.SHIFT, y: q.y };
  }

  /** How much of everything inside is out, all of them together. */
  get clean(): number {
    return this.views.reduce((sum, v) => sum + v.clean, 0) / this.views.length;
  }

  /** The one under the ray that is nearest, or the one in hand when there is none. */
  locate(ray: THREE.Ray, pieces: boolean): Point | null {
    let best: { index: number; q: Point; distance: number } | null = null;
    this.views.forEach((view, index) => {
      const q = view.locate(ray, pieces);
      if (!q || !view.hideout.over(q)) return;
      const distance = view.touch(q).distanceTo(ray.origin);
      if (!best || distance < best.distance) best = { index, q, distance };
    });
    const found = best as { index: number; q: Point } | null;
    if (found) return this.shift(found.index, found.q);
    const { current } = this.hideout;
    const q = this.views[current].locate(ray, pieces);
    return q && this.shift(current, q);
  }

  spot(item: Item): THREE.Vector3 | null {
    for (const view of this.views) {
      const at = view.spot(item);
      if (at) return at;
    }
    return null;
  }
  pull(item: Item | null, by?: THREE.Vector3): void {
    for (const view of this.views) view.pull(item, by);
  }
  take(item: Item): THREE.Mesh | null {
    for (const view of this.views) {
      const mesh = view.take(item);
      if (mesh) return mesh;
    }
    return null;
  }
  update(dt: number, camera: THREE.Vector3, clamping: boolean): void {
    for (const view of this.views) view.update(dt, camera, clamping);
  }
  dispose(): void {
    for (const view of this.views) view.dispose();
    this.root.removeFromParent();
  }
  touch(q: Point): THREE.Vector3 {
    const [index, local] = this.hideout.split(q);
    return this.views[index].touch(local);
  }
  grip(): { tip: THREE.Vector3; along: THREE.Vector3 }[] {
    return this.views[this.hideout.current].grip();
  }
  bite(part: string): void {
    const [index, lip] = part.split(':');
    this.views[Number(index)]?.bite(lip as Lip);
  }
  dress(uniforms: SkinUniforms): void {
    for (const view of this.views) view.dress(uniforms);
  }
  stains(out: THREE.Vector4[], from = 0): number {
    return this.views.reduce((next, view) => view.stains(out, next), from);
  }
  /** Out of the fold something is in, or of the one in hand. */
  outwards(item?: Item): THREE.Vector3 {
    return this.views[item ? this.hideout.owner(item) : this.hideout.current].outwards();
  }
}

import { clamp } from './geometry';
import { pullSpring as pull, SCULPT, type Hideout, type Spring, type Vector } from './hideout';
import type { Item, Point } from './types';

export type Lip = 'upper' | 'lower';
export const LIPS: Lip[] = ['upper', 'lower'];

export interface FoldState {
  /** 0 shut, 1 as sculpted, more when stretched. */
  upper: number;
  lower: number;
  /** Where along the slit each lip is held. */
  upperAt: number;
  lowerAt: number;
  sway: Vector;
}

export const shutFold = (): FoldState => ({ upper: 0, lower: 0, upperAt: 0, lowerAt: 0, sway: { x: 0, y: 0, z: 0 } });

export interface FoldShape {
  /** Where it is in the sculpture, and how it is turned: first on the plane of the face, then sideways. */
  place: Vector;
  roll: number;
  turn: number;
  /** Middle line of the slit, half its length and half its height as sculpted, and how far around it the skin follows. */
  middle: number;
  halfX: number;
  halfY: number;
  /** How its ends close: 0.5 round like an ellipse, 1 pointed like a leaf. */
  ends: number;
  reach: number;
  /** Loose flesh that sways: its centre and size. */
  belly: Vector & { r: number };
  /** How far out each lip sticks. */
  lipZ: Record<Lip, number>;
  /** Depth at which the hand works inside, and the least and the most that things inside may stick out. */
  inside: number;
  rest: [number, number];
  /** Half size of the part of the face that moves with it. */
  over: { x: number; y: number };
  /** Where the cord of each clamp is tied, in the sculpture: an ear, a shirt, a tooth. */
  anchors: Record<Lip, Vector>;
}

/** How much of the way the lips go to shut it. */
export const SHUT = 0.97;
/** How much less the lip gives away from where it is held, and how wide the part that follows the hand is. */
export const LOCAL = 0.32;
export const WIDTH = 0.26;

/**
 * A fold of skin that opens. In its space x goes along the slit, y across it and z outwards. One open sculpture is
 * folded shut by moving everything around the slit towards its middle line.
 */
export class Fold {
  private readonly c: number[];
  constructor(readonly shape: FoldShape) {
    const { roll, turn } = shape;
    this.c = [Math.cos(roll), Math.sin(roll), Math.cos(turn), Math.sin(turn)];
  }

  private half(x: number): number {
    const { halfX, halfY, ends } = this.shape;
    return halfY * Math.max(0, 1 - (x / halfX) ** 2) ** ends;
  }

  /** Where a height of the open sculpture ends up. The same formula runs on the graphics card: see FOLD_GLSL. */
  across(x: number, y: number, s: FoldState): number {
    const { middle, reach } = this.shape;
    const v = y - middle;
    const h = this.half(x);
    const [amount, at] = v > 0 ? [s.upper, s.upperAt] : [s.lower, s.lowerAt];
    const open = amount * (1 - LOCAL + LOCAL * Math.exp(-(((x - at) / WIDTH) ** 2)));
    const k = (1 - open) * SHUT;
    const a = Math.abs(v);
    return middle + Math.sign(v) * (a < h ? a * (1 - k) : a - h * k * Math.exp(-(((a - h) / reach) ** 2)));
  }

  /** The whole movement of a point: folded and swayed. */
  bend({ x, y, z }: Vector, s: FoldState): Vector {
    const { belly } = this.shape;
    const loose = Math.exp(-((x - belly.x) ** 2 + (y - belly.y) ** 2 + (z - belly.z) ** 2) / belly.r ** 2);
    return { x: x + s.sway.x * loose, y: this.across(x, y, s) + s.sway.y * loose, z: z + s.sway.z * loose };
  }

  edge(x: number, lip: Lip, s: FoldState): number {
    return this.across(x, this.shape.middle + (lip === 'upper' ? 1 : -1) * this.half(x), s);
  }

  /** Whether something behind the slit can be reached with the lips as they are. */
  exposes({ x, y }: Point, s: FoldState, margin = 0.055): boolean {
    return s.upper + s.lower > 0.35 && y < this.edge(x, 'upper', s) + margin && y > this.edge(x, 'lower', s) - margin;
  }

  fromSculpt(p: Vector): Vector {
    const { place } = this.shape;
    const [cr, sr, ct, st] = this.c;
    const [dx, dy, dz] = [p.x - place.x, p.y - place.y, p.z - place.z];
    const x = cr * dx + sr * dy;
    return { x: ct * x + st * dz, y: -sr * dx + cr * dy, z: -st * x + ct * dz };
  }
  toSculpt(q: Vector): Vector {
    const { place } = this.shape;
    const [cr, sr, ct, st] = this.c;
    const x = ct * q.x - st * q.z;
    return { x: cr * x - sr * q.y + place.x, y: sr * x + cr * q.y + place.y, z: st * q.x + ct * q.z + place.z };
  }

  /** Between its space and the plane of the face, at the depth where the contents are. */
  readonly toPlane = ({ x, y }: Point): Point => {
    const p = this.toSculpt({ x, y, z: this.shape.inside / 2 });
    return { x: SCULPT.x + p.x * SCULPT.scale, y: SCULPT.y - p.y * SCULPT.scale };
  };
  readonly fromPlane = (p: Point): Point => {
    const o = this.toPlane({ x: 0, y: 0 });
    const [a, b] = [this.toPlane({ x: 1, y: 0 }), this.toPlane({ x: 0, y: 1 })].map((v) => ({ x: v.x - o.x, y: v.y - o.y }));
    const [dx, dy] = [p.x - o.x, p.y - o.y];
    const det = a.x * b.y - a.y * b.x;
    return { x: (dx * b.y - dy * b.x) / det, y: (a.x * dy - a.y * dx) / det };
  };

  /** The part of the face that moves with it, in its space. */
  readonly over = (q: Point): boolean => (q.x / this.shape.over.x) ** 2 + ((q.y + 0.03) / this.shape.over.y) ** 2 < 1;
}

/** The pouch on the cheek of Zib. */
export const CHEEK = new Fold({
  place: { x: 0.59, y: -0.46, z: 0.74 }, roll: 0.42, turn: -0.3,
  middle: 0.02, halfX: 0.42, halfY: 0.225, ends: 0.5, reach: 0.25,
  belly: { x: 0.04, y: -0.3, z: 0.2, r: 0.42 },
  lipZ: { upper: 0.2, lower: 0.36 }, inside: 0.2, rest: [0.05, 0.25],
  over: { x: 0.6, y: 0.55 },
  anchors: { upper: { x: 1.02, y: 0.36, z: -0.12 }, lower: { x: 0.98, y: -1.66, z: 0.62 } },
});

/** Between the chins of Brontes. */
export const CHINS = new Fold({
  place: { x: 0.02, y: -1.18, z: 0.95 }, roll: 0, turn: 0,
  middle: 0, halfX: 0.54, halfY: 0.23, ends: 1, reach: 0.25,
  belly: { x: 0, y: -0.3, z: 0.1, r: 0.6 },
  lipZ: { upper: 0.2, lower: 0.26 }, inside: 0.04, rest: [-0.25, 0.1],
  over: { x: 0.7, y: 0.56 },
  anchors: { upper: { x: 0.06, y: -0.7, z: 1.12 }, lower: { x: 0.35, y: -2.3, z: 0.9 } },
});

/** Between the two lowest rolls of flesh over the eye of Brontes. */
export const BROW = new Fold({
  place: { x: 0, y: 0.95, z: 0.8 }, roll: 0, turn: 0,
  middle: 0, halfX: 0.44, halfY: 0.13, ends: 1, reach: 0.08,
  belly: { x: 0, y: 0.2, z: 0.05, r: 0.4 },
  lipZ: { upper: 0.1, lower: 0.18 }, inside: 0.02, rest: [-0.2, 0.06],
  over: { x: 0.56, y: 0.24 },
  anchors: { upper: { x: 0.1, y: 1.5, z: 0.38 }, lower: { x: 0.78, y: 0.72, z: 0.42 } },
});

/** A clamp needs this much lip to hold on to. */
const HOLD = 0.3;
/** Stretched any further, it hurts. */
const STRETCH = 1.42;
const PATIENCE = 0.8;

/** Rules of the pouch: what the hand does to its lips. Knows nothing about the screen. */
export class Pouch implements Hideout<Lip> {
  /** How open each clamp keeps its lip, or null while it is in the tray. */
  readonly clamps: Record<Lip, number | null> = { upper: null, lower: null };
  readonly state = shutFold();
  /** Still stuck together with what has dried on the edge. */
  sealed = true;
  grab: { lip: Lip | null; from: Point; hand: Point; start: number; strain: number } | null = null;
  protected readonly lips: Record<Lip, Spring> = { upper: { value: 0, speed: 0 }, lower: { value: 0, speed: 0 } };
  private readonly swing: Record<'x' | 'y' | 'z', Spring> = { x: { value: 0, speed: 0 }, y: { value: 0, speed: 0 }, z: { value: 0, speed: 0 } };

  onUnseal: () => void = () => {};
  onOverstretch: () => void = () => {};

  readonly sore: Point;
  readonly fromPlane: Fold['fromPlane'];
  readonly toPlane: Fold['toPlane'];
  readonly over: Fold['over'];

  constructor(readonly fold: Fold) {
    this.fromPlane = fold.fromPlane;
    this.toPlane = fold.toPlane;
    this.over = fold.over;
    this.sore = fold.toPlane({ x: 0, y: 0 });
  }

  get held(): Lip | null {
    return this.grab?.lip ?? null;
  }
  unclamp(lip: Lip): void {
    this.clamps[lip] = null;
  }
  reaches(item: Item): boolean {
    return this.fold.exposes(this.fromPlane(item), this.state);
  }

  get free(): number {
    return LIPS.filter((l) => this.clamps[l] === null).length;
  }
  get isOpen(): boolean {
    return this.state.upper + this.state.lower > 0.35;
  }

  /** The clamp under a point, if any. */
  clampAt(p: Point): Lip | null {
    return LIPS.find((l) => {
      if (this.clamps[l] === null) return false;
      const x = l === 'upper' ? this.state.upperAt : this.state.lowerAt;
      return Math.hypot(p.x - x, p.y - this.fold.edge(x, l, this.state) - (l === 'upper' ? 0.1 : -0.1)) < 0.17;
    }) ?? null;
  }

  /** The hand takes hold. False when that lip is held by a clamp already. */
  press(p: Point): boolean {
    const [top, bottom] = LIPS.map((l) => this.fold.edge(p.x, l, this.state));
    // Shut, both lips are in the same place: the first movement tells which one
    const lip = top - bottom < 0.12 ? null : Math.abs(p.y - top) < Math.abs(p.y - bottom) ? 'upper' : 'lower';
    if (lip && this.clamps[lip] !== null) return false;
    this.grab = { lip, from: { ...p }, hand: { ...p }, start: lip ? this.state[lip] : 0, strain: 0 };
    if (lip) this.holdAt(lip, p.x);
    return true;
  }

  private holdAt(lip: Lip, x: number): void {
    this.state[lip === 'upper' ? 'upperAt' : 'lowerAt'] = clamp(x, -0.24, 0.24);
  }

  drag(p: Point): void {
    const { grab } = this;
    if (!grab) return;
    grab.hand = { ...p };
    if (grab.lip) return this.holdAt(grab.lip, p.x);
    const moved = p.y - grab.from.y;
    if (Math.abs(moved) < 0.02) return;
    const lip: Lip = moved > 0 ? 'upper' : 'lower';
    if (this.clamps[lip] !== null) grab.from = { ...p };
    else {
      Object.assign(grab, { lip, start: this.state[lip] });
      this.holdAt(lip, p.x);
    }
  }

  /** Lets go, leaving a clamp in place if that is the tool. False when there is too little lip for it. */
  release(withClamp = false): boolean {
    const lip = this.grab?.lip;
    this.grab = null;
    if (!withClamp || !lip) return true;
    if (this.state[lip] < HOLD) return false;
    this.clamps[lip] = Math.min(1.25, this.state[lip]);
    return true;
  }

  /** Something was scraped off or pulled: the flesh quivers. */
  nudge(x: number, y: number): void {
    this.swing.x.speed += x;
    this.swing.y.speed += y;
  }

  update(dt: number): void {
    // Springs this loose need short steps
    const steps = Math.max(1, Math.ceil(dt / 0.012));
    for (let i = 0; i < steps; i++) this.step(dt / steps);
  }

  /** What a lip does when nothing holds it: where it goes, and how stiffly. It falls shut slowly and wobbles. */
  protected idle(_: number): [target: number, stiffness: number, damping: number] {
    return [0, 34, 4.6];
  }

  private step(dt: number): void {
    const { grab, state, swing } = this;
    for (const lip of LIPS) {
      const spring = this.lips[lip];
      const held = this.clamps[lip];
      if (grab?.lip === lip) {
        const wanted = grab.start + ((grab.hand.y - grab.from.y) * (lip === 'upper' ? 1 : -1)) / this.fold.shape.halfY;
        // Gives freely at first and more and more reluctantly later
        let target = wanted < 0.8 ? Math.max(0, wanted) : 0.8 + 0.85 * (1 - Math.exp(-(wanted - 0.8) * 0.95));
        if (this.sealed && target < 0.36) target *= 0.55;
        else if (this.sealed) {
          this.sealed = false;
          swing.z.speed += 1.2;
          this.onUnseal();
        }
        pull(spring, target, 230, 19, dt);
        grab.strain = target > STRETCH ? grab.strain + dt : 0;
        if (grab.strain > PATIENCE) {
          this.grab = null;
          swing.y.speed += lip === 'upper' ? -2 : 2;
          this.onOverstretch();
        }
      } else if (held === null) pull(spring, ...this.idle(dt), dt);
      else pull(spring, held, 120, 7, dt);
      if (spring.value < 0) Object.assign(spring, { value: -spring.value * 0.2, speed: Math.abs(spring.speed) * 0.25 });
      state[lip] = spring.value;
    }
    // The belly hangs from the lips: it follows the hand a little and keeps swaying when they stop
    const reach = grab?.lip ? { x: grab.hand.x - grab.from.x, y: grab.hand.y - grab.from.y } : { x: 0, y: 0 };
    const limit = (v: number) => clamp(v, -0.3, 0.3);
    pull(swing.x, limit(reach.x) * 0.42, 60, 4.2, dt);
    pull(swing.y, limit(reach.y) * 0.16 - (this.lips.lower.speed + this.lips.upper.speed * -0.4) * 0.012, 60, 4.2, dt);
    pull(swing.z, grab?.lip ? 0.06 : 0, 70, 4.6, dt);
    for (const k of ['x', 'y', 'z'] as const) state.sway[k] = clamp(swing[k].value, -0.16, 0.16);
  }
}

/** Seconds the mouth on the cheek stays open, shows its teeth as a warning, and keeps shut. */
const CHEW = { open: 3, warning: 0.55, shut: 1.3 };

/** A mouth where there should not be one. It chews on its own, and bites whatever is inside when it shuts. */
export class Maw extends Pouch {
  sealed = false;
  private clock = CHEW.open + CHEW.warning;
  onBite: () => void = () => {};

  update(dt: number): void {
    const before = this.clock;
    const shutting = CHEW.open + CHEW.warning;
    this.clock = (this.clock + dt) % (shutting + CHEW.shut);
    // Something holds it open: it can only chew on air
    if (before < shutting && this.clock >= shutting && this.free === 2 && !this.held) this.onBite();
    super.update(dt);
  }

  protected idle(): [number, number, number] {
    if (this.clock < CHEW.open) return [0.95, 60, 9];
    return this.clock < CHEW.open + CHEW.warning ? [1.12 + 0.05 * Math.sin(this.clock * 60), 90, 9] : [0, 700, 34];
  }
}

/** The mouth on the cheek of Triz. */
export const MAW = new Fold({
  place: { x: 0.74, y: -0.42, z: 0.55 }, roll: 1.2, turn: 0,
  middle: 0, halfX: 0.285, halfY: 0.195, ends: 0.5, reach: 0.2,
  belly: { x: 0, y: -0.1, z: 0, r: 0.4 },
  lipZ: { upper: 0.07, lower: 0.07 }, inside: 0, rest: [-0.25, 0.02],
  over: { x: 0.45, y: 0.44 },
  anchors: { upper: { x: 0.28, y: -0.4, z: 0.9 }, lower: { x: 1.14, y: -0.12, z: 0 } },
});

/**
 * Several folds on one face, each with its lips and clamps, worked as one hideout. Its space is that of each fold, the
 * n-th shifted n times SHIFT along x; parts are named `n:lip`.
 */
export class Pouches implements Hideout<string> {
  /** Spaces of the folds side by side, so that a point says which one it is in. */
  static readonly SHIFT = 10;
  readonly pouches: Pouch[];
  /** The last one the hand went for. */
  private active = 0;

  constructor(folds: Fold[]) {
    this.pouches = folds.map((fold) => new Pouch(fold));
  }

  /** Which one a point of the shared space is in, and where in its own. */
  split(q: Point): [index: number, local: Point] {
    const index = clamp(Math.round(q.x / Pouches.SHIFT), 0, this.pouches.length - 1);
    return [index, { x: q.x - index * Pouches.SHIFT, y: q.y }];
  }
  private join(index: number, q: Point): Point {
    return { x: q.x + index * Pouches.SHIFT, y: q.y };
  }

  /** The last one the hand went for. */
  get current(): number {
    return this.active;
  }
  private part(index: number, lip: Lip | null): string | null {
    return lip && `${index}:${lip}`;
  }

  /** The one whose part of the face a point of the plane is in, or the one it is closest to. */
  owner(p: Point): number {
    let best = 0;
    let nearest = Infinity;
    this.pouches.forEach(({ fold }, i) => {
      const q = fold.fromPlane(p);
      const d = (q.x / fold.shape.over.x) ** 2 + ((q.y + 0.03) / fold.shape.over.y) ** 2;
      if (d < nearest) [best, nearest] = [i, d];
    });
    return best;
  }

  get held(): string | null {
    return this.part(this.active, this.pouches[this.active].held);
  }
  get free(): number {
    return this.pouches.reduce((sum, p) => sum + p.free, 0);
  }
  get isOpen(): boolean {
    return this.pouches.some((p) => p.isOpen);
  }
  get sore(): Point {
    return this.pouches[this.active].sore;
  }
  readonly fromPlane = (p: Point): Point => {
    const index = this.owner(p);
    return this.join(index, this.pouches[index].fromPlane(p));
  };
  readonly toPlane = (q: Point): Point => {
    const [index, local] = this.split(q);
    return this.pouches[index].toPlane(local);
  };
  readonly over = (q: Point): boolean => {
    const [index, local] = this.split(q);
    return this.pouches[index].over(local);
  };
  clampAt(q: Point): string | null {
    const [index, local] = this.split(q);
    return this.part(index, this.pouches[index].clampAt(local));
  }
  unclamp(part: string): void {
    const [index, lip] = part.split(':');
    this.pouches[Number(index)]?.unclamp(lip as Lip);
  }
  press(q: Point): boolean {
    const [index, local] = this.split(q);
    this.active = index;
    return this.pouches[index].press(local);
  }
  /** The hand keeps hold of the one it took, wherever it goes. */
  drag(q: Point): void {
    const pouch = this.pouches[this.active];
    pouch.drag(pouch.fromPlane(this.toPlane(q)));
  }
  release(withClamp?: boolean): boolean {
    return this.pouches[this.active].release(withClamp);
  }
  reaches(item: Item): boolean {
    return this.pouches[this.owner(item)].reaches(item);
  }
  nudge(x: number, y: number): void {
    this.pouches[this.active].nudge(x, y);
  }
  update(dt: number): void {
    for (const p of this.pouches) p.update(dt);
  }
  set onUnseal(f: () => void) {
    for (const p of this.pouches) p.onUnseal = f;
  }
  get onUnseal(): () => void {
    return this.pouches[0].onUnseal;
  }
  set onOverstretch(f: () => void) {
    for (const p of this.pouches) p.onOverstretch = f;
  }
  get onOverstretch(): () => void {
    return this.pouches[0].onOverstretch;
  }
}

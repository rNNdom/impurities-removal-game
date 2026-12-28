import { clamp } from './geometry';
import type { Item, Point } from './types';

/**
 * A fold of skin that opens. It has a space of its own, in the units of the sculpture: x along the slit, y across it
 * and z outwards. One open sculpture is folded shut by moving everything around the slit towards its middle line.
 */
export interface Vector {
  x: number;
  y: number;
  z: number;
}

/** Sculptures are this much smaller than plane units, and centred on this point of the plane. */
export const SCULPT = { scale: 250, x: 500, y: 570 };

export const POUCH = { x: 0.59, y: -0.46, z: 0.74, roll: 0.42, turn: -0.3 };
export const FOLD = {
  middle: 0.02, halfX: 0.42, halfY: 0.225, reach: 0.25, shut: 0.97,
  /** How much less the lip gives away from where it is held, and how wide the part that follows the hand is. */
  local: 0.32, width: 0.26,
  /** Loose flesh that sways: its centre and size. */
  belly: { x: 0.04, y: -0.3, z: 0.2, r: 0.42 },
};

export type Lip = 'upper' | 'lower';
export const LIPS: Lip[] = ['upper', 'lower'];
/** How far out each lip sticks. */
export const LIP_Z: Record<Lip, number> = { upper: 0.2, lower: 0.36 };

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

const slitHalf = (x: number) => FOLD.halfY * Math.sqrt(Math.max(0, 1 - (x / FOLD.halfX) ** 2));

/** Where a height of the open sculpture ends up. The same formula runs on the graphics card: see FOLD_GLSL. */
export function fold(x: number, y: number, s: FoldState): number {
  const v = y - FOLD.middle;
  const h = slitHalf(x);
  const [amount, at] = v > 0 ? [s.upper, s.upperAt] : [s.lower, s.lowerAt];
  const open = amount * (1 - FOLD.local + FOLD.local * Math.exp(-(((x - at) / FOLD.width) ** 2)));
  const k = (1 - open) * FOLD.shut;
  const a = Math.abs(v);
  return FOLD.middle + Math.sign(v) * (a < h ? a * (1 - k) : a - h * k * Math.exp(-(((a - h) / FOLD.reach) ** 2)));
}

/** The whole movement of a point: folded and swayed. */
export function bend({ x, y, z }: Vector, s: FoldState): Vector {
  const { belly } = FOLD;
  const loose = Math.exp(-((x - belly.x) ** 2 + (y - belly.y) ** 2 + (z - belly.z) ** 2) / belly.r ** 2);
  return { x: x + s.sway.x * loose, y: fold(x, y, s) + s.sway.y * loose, z: z + s.sway.z * loose };
}

export const lipEdge = (x: number, lip: Lip, s: FoldState) => fold(x, FOLD.middle + (lip === 'upper' ? 1 : -1) * slitHalf(x), s);

/** Whether something behind the slit can be reached with the lips as they are. */
export const isExposed = (x: number, y: number, s: FoldState, margin = 0.055): boolean =>
  s.upper + s.lower > 0.35 && y < lipEdge(x, 'upper', s) + margin && y > lipEdge(x, 'lower', s) - margin;

const [cr, sr, ct, st] = [Math.cos(POUCH.roll), Math.sin(POUCH.roll), Math.cos(POUCH.turn), Math.sin(POUCH.turn)];

export function toPouch(p: Vector): Vector {
  const [dx, dy, dz] = [p.x - POUCH.x, p.y - POUCH.y, p.z - POUCH.z];
  const x = cr * dx + sr * dy;
  return { x: ct * x + st * dz, y: -sr * dx + cr * dy, z: -st * x + ct * dz };
}
export function fromPouch(q: Vector): Vector {
  const x = ct * q.x - st * q.z;
  return { x: cr * x - sr * q.y + POUCH.x, y: sr * x + cr * q.y + POUCH.y, z: st * q.x + ct * q.z + POUCH.z };
}

/** Depth inside the pouch at which its contents are, to go back and forth between it and the plane of the face. */
const INSIDE = 0.1;
export function pouchToPlane(x: number, y: number): Point {
  const p = fromPouch({ x, y, z: INSIDE });
  return { x: SCULPT.x + p.x * SCULPT.scale, y: SCULPT.y - p.y * SCULPT.scale };
}
export function planeToPouch(p: Point): Point {
  const o = pouchToPlane(0, 0);
  const [a, b] = [pouchToPlane(1, 0), pouchToPlane(0, 1)].map((v) => ({ x: v.x - o.x, y: v.y - o.y }));
  const [dx, dy] = [p.x - o.x, p.y - o.y];
  const det = a.x * b.y - a.y * b.x;
  return { x: (dx * b.y - dy * b.x) / det, y: (a.x * dy - a.y * dx) / det };
}

/** Kinds that are found inside a pouch. */
export const isTucked = ({ kind }: Pick<Item, 'kind'>) => kind === 'sebum' || kind === 'stone';

/** The part of the face that moves with the pouch, in its space. */
export const overPouch = (q: Point) => (q.x / 0.6) ** 2 + ((q.y + 0.03) / 0.55) ** 2 < 1;

/** A clamp needs this much lip to hold on to. */
const HOLD = 0.3;
/** Stretched any further, it hurts. */
const STRETCH = 1.42;
const PATIENCE = 0.8;

interface Spring {
  value: number;
  speed: number;
}
const pull = (s: Spring, target: number, stiffness: number, damping: number, dt: number) => {
  s.speed += ((target - s.value) * stiffness - s.speed * damping) * dt;
  s.value += s.speed * dt;
};

/** Rules of the pouch: what the hand does to its lips. Knows nothing about the screen. */
export class Pouch {
  /** How open each clamp keeps its lip, or null while it is in the tray. */
  readonly clamps: Record<Lip, number | null> = { upper: null, lower: null };
  readonly state = shutFold();
  /** Still stuck together with what has dried on the edge. */
  sealed = true;
  grab: { lip: Lip | null; from: Point; hand: Point; start: number; strain: number } | null = null;
  private readonly lips: Record<Lip, Spring> = { upper: { value: 0, speed: 0 }, lower: { value: 0, speed: 0 } };
  private readonly swing: Record<'x' | 'y' | 'z', Spring> = { x: { value: 0, speed: 0 }, y: { value: 0, speed: 0 }, z: { value: 0, speed: 0 } };

  onUnseal: () => void = () => {};
  onOverstretch: () => void = () => {};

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
      return Math.hypot(p.x - x, p.y - lipEdge(x, l, this.state) - (l === 'upper' ? 0.1 : -0.1)) < 0.17;
    }) ?? null;
  }

  /** The hand takes hold. False when that lip is held by a clamp already. */
  press(p: Point): boolean {
    const [top, bottom] = LIPS.map((l) => lipEdge(p.x, l, this.state));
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

  private step(dt: number): void {
    const { grab, state, swing } = this;
    for (const lip of LIPS) {
      const spring = this.lips[lip];
      const held = this.clamps[lip];
      if (grab?.lip === lip) {
        const wanted = grab.start + ((grab.hand.y - grab.from.y) * (lip === 'upper' ? 1 : -1)) / FOLD.halfY;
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
      } else if (held === null) pull(spring, 0, 34, 4.6, dt); // falls shut slowly and wobbles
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

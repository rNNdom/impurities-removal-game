import { clamp } from './geometry';
import { pullSpring, SCULPT, type Hideout, type Spring, type Vector } from './hideout';
import type { Item, Point } from './types';

/** The right side of a wig, that turns around a hinge like the lid of a box. Its space is the sculpture seen from the front. */
export const HINGE: Vector = { x: -0.04, y: 1.22, z: 0.16 };
/** Radians: how far it sinks when shut, how far up it goes when fully open, and how far backwards. */
const REST = -0.15;
const TURN = 0.64;
const TILT = 0.2;
/** Middle of its front edge while shut. */
export const LID_EDGE: Vector = { x: 0.52, y: 0.8, z: 0.66 };

export const lidAngles = (open: number) => ({
  turn: REST + (TURN - REST) * open,
  tilt: -TILT * open,
  /** Shut, it also settles down on the head. */
  drop: 0.15 * Math.max(0, 1 - open * 2.5) ** 2,
});

/** Where a point of the lid ends up. */
export function turnLid({ x, y, z }: Vector, open: number): Vector {
  const { turn, tilt, drop } = lidAngles(open);
  const [dx, dy, dz] = [x - HINGE.x, y - HINGE.y, z - HINGE.z];
  const [cx, sx, cz, sz] = [Math.cos(tilt), Math.sin(tilt), Math.cos(turn), Math.sin(turn)];
  const y1 = cx * dy - sx * dz;
  return { x: cz * dx - sz * y1 + HINGE.x, y: sz * dx + cz * y1 + HINGE.y - drop, z: sx * dy + cx * dz + HINGE.z };
}

export const planeToSculpt = (p: Point): Point => ({ x: (p.x - SCULPT.x) / SCULPT.scale, y: (SCULPT.y - p.y) / SCULPT.scale });
export const sculptToPlane = (q: Point): Point => ({ x: SCULPT.x + q.x * SCULPT.scale, y: SCULPT.y - q.y * SCULPT.scale });
/** The lid, from its rim when shut up to where it gets when open. */
export const overLid = (q: Point) => ((q.x - 0.55) / 0.7) ** 2 + ((q.y - 1.13) / 0.54) ** 2 < 1;

/** Travel of the hand, in its space, that opens it completely. */
const TRAVEL = 0.62;
const HOLD = 0.3;
const STRETCH = 1.22;
const PATIENCE = 0.8;

/** Rules of the wig: a heavy lid stuck with grease. */
export class Lid implements Hideout<'lid'> {
  /** 0 shut, 1 open, a bit more when pulled. */
  open = 0;
  sealed = true;
  clamped: number | null = null;
  private grab: { from: Point; hand: Point; start: number; strain: number } | null = null;
  private readonly spring: Spring = { value: 0, speed: 0 };

  onUnseal: () => void = () => {};
  onOverstretch: () => void = () => {};

  readonly sore = sculptToPlane({ x: 0.3, y: 0.78 });
  readonly fromPlane = planeToSculpt;
  readonly toPlane = sculptToPlane;
  readonly over = overLid;

  get held(): 'lid' | null {
    return this.grab && 'lid';
  }
  get free(): number {
    return this.clamped === null ? 1 : 0;
  }
  get isOpen(): boolean {
    return this.open > 0.42;
  }

  clampAt(q: Point): 'lid' | null {
    if (this.clamped === null) return null;
    const at = turnLid(LID_EDGE, this.open);
    return Math.hypot(q.x - at.x, q.y - at.y - 0.08) < 0.27 ? 'lid' : null;
  }
  unclamp(): void {
    this.clamped = null;
  }

  press(q: Point): boolean {
    if (this.clamped !== null) return false;
    this.grab = { from: { ...q }, hand: { ...q }, start: this.open, strain: 0 };
    return true;
  }
  drag(q: Point): void {
    if (this.grab) this.grab.hand = { ...q };
  }
  release(withClamp = false): boolean {
    const had = this.grab;
    this.grab = null;
    if (!withClamp || !had) return true;
    if (this.open < HOLD) return false;
    this.clamped = Math.min(1.1, this.open);
    return true;
  }

  reaches(_: Item): boolean {
    return this.isOpen;
  }

  nudge(x: number, y: number): void {
    this.spring.speed += (y - x * 0.3) * 0.5;
  }

  update(dt: number): void {
    const steps = Math.max(1, Math.ceil(dt / 0.012));
    for (let i = 0; i < steps; i++) this.step(dt / steps);
  }

  private step(dt: number): void {
    const { grab, spring } = this;
    if (grab) {
      const wanted = grab.start + (grab.hand.y - grab.from.y) / TRAVEL;
      let target = wanted < 0.95 ? Math.max(0, wanted) : 0.95 + 0.45 * (1 - Math.exp(-(wanted - 0.95) * 1.6));
      if (this.sealed && target < 0.3) target *= 0.35; // the grease holds on
      else if (this.sealed) {
        this.sealed = false;
        this.onUnseal();
      }
      pullSpring(spring, target, 150, 17, dt);
      grab.strain = target > STRETCH ? grab.strain + dt : 0;
      if (grab.strain > PATIENCE) {
        this.grab = null;
        this.onOverstretch();
      }
    } else if (this.clamped !== null) pullSpring(spring, this.clamped, 130, 7, dt);
    else {
      spring.speed += (-7 - spring.speed * 1.1) * dt; // drops by its own weight
      spring.value += spring.speed * dt;
    }
    if (spring.value < 0) Object.assign(spring, { value: 0, speed: Math.abs(spring.speed) > 0.5 ? -spring.speed * 0.3 : 0 });
    this.open = clamp(spring.value, 0, 1.45);
  }
}

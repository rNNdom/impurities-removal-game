import type { Item, Point } from './types';

export interface Vector {
  x: number;
  y: number;
  z: number;
}

/** Sculptures are this much smaller than plane units, and centred on this point of the plane. */
export const SCULPT = { scale: 250, x: 500, y: 570 };

export interface Spring {
  value: number;
  speed: number;
}
export const pullSpring = (s: Spring, target: number, stiffness: number, damping: number, dt: number): void => {
  s.speed += ((target - s.value) * stiffness - s.speed * damping) * dt;
  s.value += s.speed * dt;
};

/** Kinds that are found inside a hideout. */
export const isTucked = ({ kind }: Pick<Item, 'kind'>) => kind === 'sebum' || kind === 'stone' || kind === 'comb' || kind === 'bell' || kind === 'duck';
/** Belongings of the client. They go back to them, not to the jar. */
export const isBelonging = ({ kind }: Pick<Item, 'kind'>) => kind === 'comb' || kind === 'monocle' || kind === 'bell' || kind === 'duck';

/**
 * Something on a face that has to be opened to get to what it hides. Each has a flat space of its own, in the units
 * of the sculpture, where the hand and the contents are. `Part` names what can be held: one or both edges.
 */
export interface Hideout<Part extends string = string> {
  /** What the hand has hold of right now. */
  readonly held: Part | null;
  /** Clamps left in the tray. */
  readonly free: number;
  readonly isOpen: boolean;
  /** Where it hurts when pulled too hard, on the plane of the face. */
  readonly sore: Point;
  fromPlane: (p: Point) => Point;
  toPlane: (q: Point) => Point;
  /** Whether a point of its space belongs to it, rather than to the face around it. */
  over: (q: Point) => boolean;
  clampAt: (q: Point) => Part | null;
  unclamp(part: Part): void;
  /** The hand takes hold. False when what is there is held by a clamp already. */
  press: (q: Point) => boolean;
  drag: (q: Point) => void;
  /** Lets go, leaving a clamp in place if that is the tool. False when it is not open enough for one. */
  release: (withClamp?: boolean) => boolean;
  /** Whether something inside is uncovered as things are. */
  reaches: (item: Item) => boolean;
  /** Something was scraped off or pulled: it quivers. */
  nudge: (x: number, y: number) => void;
  update: (dt: number) => void;
  onUnseal: () => void;
  onOverstretch: () => void;
  /** Some close on whatever is inside, without asking. */
  onBite?: () => void;
}

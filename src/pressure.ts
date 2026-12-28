import { clamp } from './geometry';

/** Horizontal travel, in pixels, that goes from no force to full force. */
const FULL_FORCE_PIXELS = 150;
/** Near the right edge a finger runs out of screen, so it needs less travel. */
const LEAST_PIXELS = 70;
/** Force reached just by holding, before moving the hand. */
const RESTING = 0.2;
const MAX_FORCE = 1.15;

/**
 * Force the hand puts on what it holds. Right is always more and left always less, the way the needle
 * of the gauge moves, no matter where the hand started or which way it went first. It never builds up
 * slack either: past none or past full, turning back answers at once.
 */
export class Pressure {
  private pushed = 0;
  private seconds = 0;
  private readonly travel: number;

  /** `room` is the distance left to the edge of the screen, for hands that cannot go beyond it. */
  constructor(private x: number, room = Infinity) {
    this.travel = clamp(room, LEAST_PIXELS, FULL_FORCE_PIXELS);
  }

  move(x: number, dt: number): void {
    this.pushed = clamp(this.pushed + (x - this.x) / this.travel, 0, MAX_FORCE - RESTING);
    this.x = x;
    this.seconds += dt;
  }

  get force(): number {
    return Math.min(RESTING, this.seconds * 0.7) + this.pushed;
  }

  /** The same, as pixels to the right. */
  get reach(): number {
    return this.pushed * FULL_FORCE_PIXELS;
  }
}

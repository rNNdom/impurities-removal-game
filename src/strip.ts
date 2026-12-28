import type { Point } from './types';

/** Pore strip size in face plane units. */
export const STRIP = { length: 144, width: 84 };

/** The strip is narrower in the middle, like the ones made for noses. */
export const stripHalfWidth = (dx: number) => (STRIP.width / 2) * (0.75 + 0.25 * Math.min(1, (Math.abs(dx) / STRIP.length) * 3));

export function isUnderStrip(p: Point, at: Point): boolean {
  const dx = p.x - at.x;
  return Math.abs(dx) <= STRIP.length / 2 && Math.abs(p.y - at.y) <= stripHalfWidth(dx);
}

/** Position from the end that lifts first (0) to the last one to come off (1). */
export function stripPosition(p: Point, at: Point, direction: number): number {
  const u = (p.x - at.x) / STRIP.length + 0.5;
  return direction > 0 ? u : 1 - u;
}

import { clamp } from './geometry';

/**
 * How far forwards a sculpted face reaches at each point of the plane. Sculptures are measured when they are modelled,
 * on the device; until then the face falls back to its simpler relief.
 */
export interface DepthMap {
  x: number;
  y: number;
  /** Plane units between samples. */
  step: number;
  columns: number;
  rows: number;
  /** In plane units, row by row. 0 where there is no face. */
  z: Float32Array;
}

const maps = new Map<string, DepthMap>();
export const setDepth = (character: string, map: DepthMap | null) => (map ? void maps.set(character, map) : void maps.delete(character));
export const depthOf = (character: string): DepthMap | undefined => maps.get(character);

export function depthAt({ x: x0, y: y0, step, columns, rows, z }: DepthMap, x: number, y: number): number {
  const u = clamp((x - x0) / step, 0, columns - 1.001);
  const v = clamp((y - y0) / step, 0, rows - 1.001);
  const [i, j] = [Math.floor(u), Math.floor(v)];
  const at = j * columns + i;
  const [a, b, c, d] = [z[at], z[at + 1], z[at + columns], z[at + columns + 1]];
  if (!a || !b || !c || !d) return Math.max(a, b, c, d) * (a && b && c && d ? 1 : +(z[Math.round(v) * columns + Math.round(u)] > 0));
  const [s, t] = [u - i, v - j];
  return (a * (1 - s) + b * s) * (1 - t) + (c * (1 - s) + d * s) * t;
}

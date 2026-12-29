import type { Point } from './types';

/** What grows on some faces, on the plane of each. This one, on Señor Seta. */
interface Patch extends Point {
  rx: number;
  ry: number;
}

const PATCHES: Patch[] = [{ x: 392, y: 690, rx: 52, ry: 46 }, { x: 655, y: 818, rx: 37, ry: 52 }, { x: 470, y: 905, rx: 62, ry: 33 }];
const SPACING = 21;

/** Pores packed like a honeycomb inside each patch. */
export const SPORES: Point[] = PATCHES.flatMap(({ x, y, rx, ry }) => {
  const list: Point[] = [];
  const rise = SPACING * 0.87;
  for (let row = -4; row <= 4; row++)
    for (let column = -4; column <= 4; column++) {
      const [dx, dy] = [(column + (row % 2 ? 0.5 : 0)) * SPACING, row * rise];
      if ((dx / rx) ** 2 + (dy / ry) ** 2 < 1) list.push({ x: x + dx, y: y + dy });
    }
  return list;
});

/** `r` is the radius of the stem at its foot; the cap is about twice as wide. */
export const SHROOMS: (Point & { r: number })[] = [
  { x: 316, y: 852, r: 23 }, { x: 352, y: 884, r: 16 }, { x: 648, y: 548, r: 21 }, { x: 640, y: 612, r: 15 }, { x: 640, y: 700, r: 19 },
  { x: 592, y: 896, r: 21 }, { x: 628, y: 926, r: 14 }, { x: 350, y: 560, r: 17 }, { x: 508, y: 574, r: 13 },
];

/** Boils of Triz, on the plane of his face. */
export const BOILS: (Point & { r: number })[] = [
  { x: 322, y: 318, r: 21 }, { x: 524, y: 398, r: 17 }, { x: 692, y: 256, r: 16 }, { x: 330, y: 578, r: 15 }, { x: 238, y: 700, r: 18 },
  { x: 330, y: 902, r: 22 }, { x: 470, y: 856, r: 16 }, { x: 612, y: 934, r: 21 }, { x: 742, y: 900, r: 18 }, { x: 560, y: 610, r: 16 },
];
export const isOverBoil = (p: Point): boolean => BOILS.some(({ x, y, r }) => Math.hypot(p.x - x, p.y - y) < r * 1.9);

/** Whether something else would be hidden by, or mixed up with, what grows there. */
export const isOvergrown = (p: Point): boolean =>
  PATCHES.some(({ x, y, rx, ry }) => ((p.x - x) / (rx + 12)) ** 2 + ((p.y - y) / (ry + 12)) ** 2 < 1) ||
  SHROOMS.some(({ x, y, r }) => Math.hypot(p.x - x, p.y - y + r * 0.8) < r * 2);

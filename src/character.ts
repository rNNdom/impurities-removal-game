import { distanceToSegment, inEllipse, inPolygon, lerp, smoothClosed } from './geometry';
import type { Ellipse, GoalKind, Point } from './types';

/**
 * Everything that makes a character: looks, anatomy and how dirty they arrive.
 * World space is 1000 x 1200 units. New presets only need another object like DON_POPI.
 */
export interface Character {
  id: string;
  name: string;
  palette: {
    skin: string;
    skinLight: string;
    skinShadow: string;
    skinDeep: string;
    lips: string;
    hair: string;
    iris: string;
    towel: string;
    towelShadow: string;
  };
  face: Point[];
  eyes: Ellipse[];
  ears: Ellipse[];
  nostrils: Ellipse[];
  mouth: Ellipse;
  /** Each eyebrow as a polyline from the inner to the outer end. */
  brows: Point[][];
  /** Lowest edge of the towel, i.e. where the forehead starts. */
  towelLine: (x: number) => number;
  /** Upper edge of the beard. */
  beardLine: (x: number) => number;
  mustache: Point[];
  /** How many impurities of each kind to roll, [min, max]. */
  amounts: Record<Exclude<GoalKind, 'hydration'>, [number, number]>;
}

const CENTER = 500;
const mirror = (p: Point): Point => ({ x: 2 * CENTER - p.x, y: p.y });

function symmetricFace(rightSide: Point[]): Point[] {
  const left = rightSide.slice(1, -1).reverse().map(mirror);
  return smoothClosed([...rightSide, ...left]);
}

const popiBrow: Point[] = [
  { x: 562, y: 428 },
  { x: 605, y: 408 },
  { x: 660, y: 394 },
  { x: 705, y: 404 },
  { x: 738, y: 432 },
];

export const DON_POPI: Character = {
  id: 'don-popi',
  name: 'Don Popi',
  palette: {
    skin: '#dfa074',
    skinLight: '#f2c197',
    skinShadow: '#bf7b51',
    skinDeep: '#8f5233',
    lips: '#b9604f',
    hair: '#2b1d18',
    iris: '#5f7f3a',
    towel: '#ee6c5b',
    towelShadow: '#c94d40',
  },
  face: symmetricFace([
    { x: 500, y: 130 },
    { x: 640, y: 145 },
    { x: 752, y: 225 },
    { x: 800, y: 360 },
    { x: 808, y: 510 },
    { x: 796, y: 660 },
    { x: 754, y: 810 },
    { x: 672, y: 930 },
    { x: 575, y: 992 },
    { x: 500, y: 1002 },
  ]),
  eyes: [
    { x: 362, y: 518, rx: 66, ry: 40 },
    { x: 638, y: 518, rx: 66, ry: 40 },
  ],
  ears: [
    { x: 178, y: 560, rx: 50, ry: 92 },
    { x: 822, y: 560, rx: 50, ry: 92 },
  ],
  nostrils: [
    { x: 468, y: 716, rx: 17, ry: 10 },
    { x: 532, y: 716, rx: 17, ry: 10 },
  ],
  mouth: { x: 500, y: 840, rx: 98, ry: 34 },
  brows: [popiBrow.map(mirror), popiBrow],
  towelLine: (x) => 292 + ((x - CENTER) / 300) ** 2 * 80,
  beardLine: (x) => {
    const dx = Math.abs(x - CENTER);
    if (dx < 130) return 884;
    return dx > 250 ? 640 : lerp(840, 640, (dx - 130) / 120);
  },
  mustache: [
    { x: 500, y: 756 },
    { x: 575, y: 748 },
    { x: 622, y: 790 },
    { x: 630, y: 826 },
    { x: 590, y: 800 },
    { x: 500, y: 790 },
    { x: 410, y: 800 },
    { x: 370, y: 826 },
    { x: 378, y: 790 },
    { x: 425, y: 748 },
  ],
  amounts: {
    blackhead: [400, 430],
    pimple: [48, 58],
    ingrown: [22, 28],
    beard: [220, 250],
    mustache: [50, 60],
    brow: [26, 34],
    nose: [12, 16],
    ear: [16, 20],
    crust: [24, 30],
    grime: [16, 22],
    dust: [22, 28],
  },
};

export const CHARACTERS: Character[] = [DON_POPI];

export function distanceToBrow(c: Character, p: Point): number {
  let best = Infinity;
  for (const brow of c.brows)
    for (let i = 0; i < brow.length - 1; i++) best = Math.min(best, distanceToSegment(p, brow[i], brow[i + 1]));
  return best;
}

/** No eyebrow reaches below this height, clearance included. */
const BROW_LIMIT = 470;

function isSkinPoint(c: Character, p: Point): boolean {
  // Cheapest tests first: this runs tens of thousands of times per face
  return (
    p.y > c.towelLine(p.x) + 6 &&
    !c.eyes.some((e) => inEllipse(p, e, 16)) &&
    !c.nostrils.some((n) => inEllipse(p, n, 6)) &&
    !inEllipse(p, c.mouth, 6) &&
    (p.y > BROW_LIMIT || distanceToBrow(c, p) > 24) &&
    inPolygon(p, c.face)
  );
}

/**
 * True when a disc of radius `margin` around `p` is entirely on reachable facial skin:
 * outside eyes, eyebrows, lips, nostrils, towel and the edge of the face.
 */
export function isSkin(c: Character, p: Point, margin = 0): boolean {
  if (!isSkinPoint(c, p)) return false;
  if (margin === 0) return true;
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    if (!isSkinPoint(c, { x: p.x + Math.cos(a) * margin, y: p.y + Math.sin(a) * margin })) return false;
  }
  return true;
}

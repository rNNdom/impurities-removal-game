import { distanceToSegment, inEllipse, inPolygon, lerp, smoothClosed } from './geometry';
import { BOILS, isOverBoil, isOvergrown, SHROOMS, SPORES } from './growths';
import { overLid, planeToSculpt } from './lid';
import { BROW, CHEEK, CHINS, MAW, type Fold } from './pouch';
import type { Ellipse, GoalKind, Point } from './types';

/** A soft hill (or, with a negative height, a dent) on both sides of the face. `x` counts from the centre line. */
export interface Bump extends Point {
  sx: number;
  sy: number;
  height: number;
}

/** A wrinkle: a groove along a line, on both sides of the face. `x` counts from the centre line. */
export interface Crease {
  points: Point[];
  depth: number;
  width: number;
}

type ReliefPart =
  | 'browRidge' | 'sockets' | 'cheeks' | 'temples' | 'noseTip' | 'noseWings' | 'nostrils'
  | 'muzzle' | 'philtrum' | 'chinFold' | 'chin';

export interface Relief {
  /** Top and bottom of the skull, and how far it reaches forwards. */
  top: number;
  bottom: number;
  depth: number;
  bumps: Record<ReliefPart, Bump>;
  /** Ridge of the nose: height and half width where it starts and where it ends, and the span where it fades out. */
  bridge: { height: [number, number]; width: [number, number]; end: [number, number] };
  /** Height of each lip and depth of the line between them. */
  lips: { upper: number; lower: number; line: number };
  creases: Crease[];
}

/** Eyelids are spheres sitting in their sockets, rotated open around the X axis. */
export interface Eyelids {
  ball: number;
  upper: number;
  lower: number;
  sink: number;
  openUpper: number;
  openLower: number;
}

/** `up` and `down` are how far the lids open from the middle of the eye, in times its radius. */
export interface SculptedEye {
  x: number;
  y: number;
  z: number;
  r: number;
  up: number;
  down: number;
  tint?: 'milky' | 'green' | 'red';
}

/** "r,g,b" and opacity. */
export type Tint = [string, number];

/** A lock of hair out of the towel, repeated on both sides. `x` counts from the centre line. */
export interface Lock {
  points: { x: number; y: number; z: number }[];
  /** World-plane units, like the points. */
  radius: number;
}

type Range = [number, number];

/**
 * Everything that makes a character: looks, anatomy and how dirty they arrive.
 * World space is 1000 x 1200 units. New presets only need another object like DON_POPI.
 */
export interface Character {
  id: string;
  name: string;
  palette: {
    skin: string;
    lid: string;
    /** Rim of an open pore. */
    pore: string;
    lips: string;
    mouthLine: string;
    hair: string;
    lash: string;
    iris: string;
    irisRim: string;
    irisRays: string;
    towel: string;
    towelSheen: string;
    /** Only for those who are not quite human: what shines through thin skin, the white of the eye and what comes out of pimples. */
    blood?: string;
    sclera?: string;
    pupil?: string;
    goo?: { pale: string; deep: string };
  };
  /** Colour painted over the skin. */
  pigment: {
    forehead: Tint;
    nose: Tint;
    cheeks: Tint;
    sockets: Tint;
    /** Shadow of a shaved beard. */
    stubble: Tint;
    spots: { count: number; size: number; tint: Tint };
  };
  relief: Relief;
  face: Point[];
  eyes: Ellipse[];
  eyelids: Eyelids;
  /** Thickness of the upper lash line, in world units. */
  lashes: number;
  ears: Ellipse[];
  earrings?: string;
  nostrils: Ellipse[];
  mouth: Ellipse;
  /** Each eyebrow as a polyline from the inner to the outer end. */
  brows: Point[][];
  /** Hairs of each eyebrow: half thickness at the inner and outer end, and how loose each tuft is. */
  browHair: { count: number; half: Range; length: Range; spread: number };
  /** Strands of each nose and ear hair. */
  wildStrands: number;
  locks: Lock[];
  /** Lowest edge of the towel, i.e. where the forehead starts. */
  towelLine: (x: number) => number;
  /** Null for a bare head. */
  towelStyle: { width: number; knot: 'cross' | 'side' | 'twist' } | null;
  /** A face modelled as a sculpture instead of a relief, with a fold that opens on its cheek. Everything else about it is the same. */
  sculpture?: {
    /** Eyeballs in the units of the sculpture. */
    eyes: SculptedEye[];
    /** Several folds open one by one, each with its own clamps. */
    hideout: Fold | Fold[] | 'lid' | null;
  };
  /** Places without skin to clean, besides the usual ones. */
  offLimits?: (p: Point) => boolean;
  /** Size of the eyes, 1 being Don Popi's, for the dirt around them. */
  eyeReach?: number;
  /** Width of neck and shoulders, 1 being Don Popi. */
  bust: { neck: number; shoulders: number };
  /** Upper edge of the beard. */
  beardLine: (x: number) => number;
  mustache: Point[];
  /** How many impurities of each kind to roll, [min, max]. Hydration never exceeds what fits on the face. */
  amounts: Record<GoalKind, Range>;
  /**
   * Raised whenever the face rolled for a seed changes for this one only: a visit saved with another one starts over,
   * while everyone else's go on. Absent is 0.
   */
  revision?: number;
  /** Pimples swollen, ripe and crusted: bigger as drawn, angrier around and with a scab on top. */
  nastyPimples?: boolean;
  /** Creases between rolls of flesh, on the plane, where hairs grow back in: how many and along which lines. */
  creases?: { hairs: Range; lines: ((x: number) => number)[] };
  /** Minimum distance between impurities of a kind: the fewer there are, the wider it should be. */
  gaps: Record<'pimple' | 'ingrown' | 'blackhead' | 'beard' | 'dust', number>;
  blackheads: { radius: Range; noseShare: number };
  hairLength: Record<'beard' | 'mustache' | 'nose' | 'ear', Range>;
}

const CENTER = 500;
const mirror = (p: Point): Point => ({ x: 2 * CENTER - p.x, y: p.y });

const both = (e: Ellipse): Ellipse[] => [{ ...e, ...mirror(e) }, e];

const eyebrows = (rightSide: Range[]): Point[][] => {
  const brow = rightSide.map(([x, y]) => ({ x, y }));
  return [brow.map(mirror), brow];
};

/** Short hair showing under the towel from the temples to the nape. `reach` is half the width of the head there. */
const shortHair = (reach: number, top: number, length: number): Lock[] =>
  [45, 8, -30, -70, -112, -155, -198, -238].map((z, i) => {
    const x = reach * (1 - Math.abs(z / 318) ** 2.4) ** (1 / 2.4);
    // The towel hangs lower at the back
    const y = top + Math.min(1, Math.max(0, -z) / 180) * 74;
    const end = length * (i ? 1 : 0.8);
    return {
      points: [{ x: x - 14, y: y - 40, z }, { x: x + 1, y: y + end * 0.4, z }, { x: x + 3, y: y + end, z: z - 6 }],
      radius: 23,
    };
  });

const NONE: Range = [0, 0];

function symmetricFace(rightSide: Point[]): Point[] {
  const left = rightSide.slice(1, -1).reverse().map(mirror);
  return smoothClosed([...rightSide, ...left]);
}

const POPI_EYELIDS: Eyelids = { ball: 60, upper: 66, lower: 64.2, sink: 27, openUpper: 0.5, openLower: 0.42 };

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
    lid: '#cf8a63',
    pore: '#d0946c',
    lips: '#b9604f',
    mouthLine: '#5c2620',
    hair: '#2b1d18',
    lash: '#2a1712',
    iris: '#5f7f3a',
    irisRim: '#2c3a1c',
    irisRays: 'rgba(215,220,130,0.5)',
    towel: '#ee6c5b',
    towelSheen: '#ffb3a4',
  },
  pigment: {
    forehead: ['250,205,165', 0.35],
    nose: ['214,98,74', 0.4],
    cheeks: ['220,92,70', 0.38],
    sockets: ['140,66,56', 0.34],
    stubble: ['96,84,84', 0.26],
    spots: { count: 140, size: 3, tint: ['150,80,48', 0.3] },
  },
  relief: {
    top: 130,
    bottom: 1002,
    depth: 270,
    bumps: {
      browRidge: { x: 110, y: 436, sx: 95, sy: 28, height: 16 },
      sockets: { x: 138, y: 520, sx: 66, sy: 44, height: -44 },
      cheeks: { x: 185, y: 655, sx: 85, sy: 70, height: 20 },
      temples: { x: 272, y: 430, sx: 50, sy: 90, height: -12 },
      noseTip: { x: 0, y: 684, sx: 42, sy: 34, height: 34 },
      noseWings: { x: 52, y: 702, sx: 24, sy: 22, height: 32 },
      nostrils: { x: 32, y: 717, sx: 15, sy: 10, height: -46 },
      muzzle: { x: 0, y: 820, sx: 120, sy: 75, height: 20 },
      philtrum: { x: 0, y: 765, sx: 10, sy: 20, height: -5 },
      chinFold: { x: 0, y: 895, sx: 60, sy: 14, height: -9 },
      chin: { x: 0, y: 945, sx: 62, sy: 36, height: 28 },
    },
    bridge: { height: [8, 72], width: [22, 36], end: [692, 738] },
    lips: { upper: 13, lower: 17, line: 13 },
    creases: [],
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
  eyelids: POPI_EYELIDS,
  lashes: 0.03,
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
  browHair: { count: 46, half: [13, 4], length: [20, 28], spread: 17 },
  wildStrands: 1,
  locks: [],
  towelLine: (x) => 292 + ((x - CENTER) / 300) ** 2 * 80,
  towelStyle: { width: 1, knot: 'cross' },
  bust: { neck: 1, shoulders: 1 },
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
    hydration: [72, 72], sebum: NONE, stone: NONE, comb: NONE, monocle: NONE, bell: NONE, spore: NONE, shroom: NONE, boil: NONE, duck: NONE, food: NONE,
  },
  gaps: { pimple: 34, ingrown: 28, blackhead: 8, beard: 12.5, dust: 44 },
  blackheads: { radius: [1.8, 4], noseShare: 0.42 },
  hairLength: { beard: [22, 32], mustache: [20, 30], nose: [18, 30], ear: [24, 40] },
};

export const NICO: Character = {
  ...DON_POPI,
  id: 'nico',
  name: 'Nico',
  palette: {
    skin: '#ecb793', lid: '#dfa07c', pore: '#dfa27e', lips: '#cf7a6a', mouthLine: '#7a3a30',
    hair: '#6b3d22', lash: '#4a2a1c', iris: '#4a7fb0', irisRim: '#1d3350', irisRays: 'rgba(190,225,245,0.5)',
    towel: '#f0b13a', towelSheen: '#ffe2a0',
  },
  pigment: {
    forehead: ['255,225,195', 0.35],
    nose: ['224,104,84', 0.36],
    cheeks: ['232,98,82', 0.42],
    sockets: ['170,86,72', 0.24],
    stubble: ['96,84,84', 0],
    spots: { count: 230, size: 3, tint: ['168,92,52', 0.38] },
  },
  // Soft and round: little brow, small upturned nose, full cheeks and a short chin
  relief: {
    top: 150,
    bottom: 972,
    depth: 262,
    bumps: {
      browRidge: { x: 110, y: 442, sx: 95, sy: 28, height: 7 },
      sockets: { x: 136, y: 526, sx: 70, sy: 48, height: -36 },
      cheeks: { x: 165, y: 668, sx: 90, sy: 78, height: 26 },
      temples: { x: 262, y: 430, sx: 50, sy: 90, height: -6 },
      noseTip: { x: 0, y: 674, sx: 38, sy: 30, height: 32 },
      noseWings: { x: 42, y: 688, sx: 22, sy: 19, height: 24 },
      nostrils: { x: 27, y: 703, sx: 13, sy: 9, height: -40 },
      muzzle: { x: 0, y: 802, sx: 105, sy: 70, height: 18 },
      philtrum: { x: 0, y: 745, sx: 10, sy: 18, height: -5 },
      chinFold: { x: 0, y: 866, sx: 54, sy: 14, height: -8 },
      chin: { x: 0, y: 912, sx: 58, sy: 36, height: 20 },
    },
    bridge: { height: [4, 50], width: [24, 34], end: [676, 722] },
    lips: { upper: 13, lower: 18, line: 12 },
    creases: [],
  },
  face: symmetricFace([
    { x: 500, y: 150 },
    { x: 632, y: 165 },
    { x: 738, y: 240 },
    { x: 780, y: 370 },
    { x: 786, y: 500 },
    { x: 780, y: 640 },
    { x: 738, y: 780 },
    { x: 654, y: 900 },
    { x: 564, y: 962 },
    { x: 500, y: 972 },
  ]),
  eyes: both({ x: 636, y: 526, rx: 70, ry: 44 }),
  eyelids: { ball: 64, upper: 70, lower: 68.2, sink: 30, openUpper: 0.56, openLower: 0.43 },
  lashes: 0.03,
  ears: both({ x: 806, y: 556, rx: 50, ry: 84 }),
  nostrils: both({ x: 527, y: 702, rx: 14, ry: 9 }),
  mouth: { x: 500, y: 812, rx: 84, ry: 32 },
  brows: eyebrows([[566, 436], [610, 420], [660, 410], [704, 416], [732, 436]]),
  browHair: { count: 38, half: [8, 3], length: [16, 22], spread: 12 },
  locks: shortHair(283, 372, 88),
  towelLine: (x) => 300 + ((x - CENTER) / 300) ** 2 * 70,
  towelStyle: { width: 0.96, knot: 'side' },
  bust: { neck: 0.78, shoulders: 0.86 },
  amounts: {
    blackhead: [88, 96], pimple: [38, 44], ingrown: NONE, beard: NONE, mustache: NONE, brow: NONE,
    nose: NONE, ear: NONE, crust: NONE, grime: NONE, dust: [16, 20], hydration: NONE, sebum: NONE, stone: NONE, comb: NONE, monocle: NONE, bell: NONE, spore: NONE, shroom: NONE, boil: NONE, duck: NONE, food: NONE,
  },
  gaps: { ...DON_POPI.gaps, pimple: 44, blackhead: 15, dust: 70 },
  blackheads: { radius: [2.4, 4], noseShare: 0.35 },
};

export const MARTA: Character = {
  ...DON_POPI,
  id: 'marta',
  name: 'Marta',
  palette: {
    skin: '#c98d66', lid: '#b3714f', pore: '#b57a55', lips: '#b2524c', mouthLine: '#54201d',
    hair: '#3a2018', lash: '#1c0f0c', iris: '#7a4a24', irisRim: '#2e1a0d', irisRays: 'rgba(230,175,100,0.45)',
    towel: '#8a63b8', towelSheen: '#dcc2ff',
  },
  pigment: {
    forehead: ['236,180,136', 0.35],
    nose: ['190,84,64', 0.28],
    cheeks: ['205,82,68', 0.36],
    sockets: ['112,52,46', 0.32],
    stubble: ['96,84,84', 0],
    spots: { count: 60, size: 2.5, tint: ['110,58,36', 0.3] },
  },
  // High cheekbones over a narrow jaw, flat brow and a finer nose
  relief: {
    top: 135,
    bottom: 984,
    depth: 264,
    bumps: {
      browRidge: { x: 110, y: 430, sx: 95, sy: 28, height: 6 },
      sockets: { x: 137, y: 518, sx: 68, sy: 46, height: -38 },
      cheeks: { x: 182, y: 640, sx: 78, sy: 58, height: 25 },
      temples: { x: 268, y: 430, sx: 50, sy: 90, height: -10 },
      noseTip: { x: 0, y: 680, sx: 36, sy: 30, height: 29 },
      noseWings: { x: 43, y: 697, sx: 21, sy: 19, height: 25 },
      nostrils: { x: 27, y: 712, sx: 13, sy: 9, height: -42 },
      muzzle: { x: 0, y: 815, sx: 108, sy: 70, height: 19 },
      philtrum: { x: 0, y: 757, sx: 10, sy: 19, height: -6 },
      chinFold: { x: 0, y: 886, sx: 52, sy: 14, height: -9 },
      chin: { x: 0, y: 930, sx: 50, sy: 34, height: 22 },
    },
    bridge: { height: [6, 60], width: [18, 29], end: [686, 730] },
    lips: { upper: 17, lower: 22, line: 14 },
    creases: [],
  },
  face: symmetricFace([
    { x: 500, y: 135 },
    { x: 636, y: 150 },
    { x: 742, y: 230 },
    { x: 786, y: 365 },
    { x: 792, y: 500 },
    { x: 780, y: 640 },
    { x: 722, y: 795 },
    { x: 630, y: 918 },
    { x: 552, y: 974 },
    { x: 500, y: 984 },
  ]),
  eyes: both({ x: 637, y: 518, rx: 69, ry: 43 }),
  eyelids: { ball: 62.5, upper: 69, lower: 67, sink: 29, openUpper: 0.52, openLower: 0.4 },
  lashes: 0.045,
  ears: both({ x: 812, y: 556, rx: 44, ry: 80 }),
  earrings: '#e2b34a',
  nostrils: both({ x: 527, y: 711, rx: 14, ry: 9 }),
  mouth: { x: 500, y: 832, rx: 92, ry: 38 },
  brows: eyebrows([[560, 424], [606, 406], [660, 393], [708, 398], [746, 418]]),
  browHair: { count: 40, half: [6, 2], length: [15, 20], spread: 8 },
  // Behind the ears and down to the shoulders, clear of the skin being cleaned
  locks: [
    { points: [{ x: 246, y: 372, z: -120 }, { x: 302, y: 490, z: -130 }, { x: 318, y: 680, z: -130 }, { x: 286, y: 880, z: -110 }, { x: 262, y: 1090, z: -40 }], radius: 56 },
  ],
  towelLine: (x) => 286 + ((x - CENTER) / 300) ** 2 * 82,
  towelStyle: { width: 0.98, knot: 'twist' },
  bust: { neck: 0.76, shoulders: 0.86 },
  amounts: {
    blackhead: [46, 52], pimple: NONE, ingrown: NONE, beard: NONE, mustache: NONE, brow: [24, 28],
    nose: NONE, ear: NONE, crust: [24, 28], grime: [20, 24], dust: [52, 58], hydration: NONE, sebum: NONE, stone: NONE, comb: NONE, monocle: NONE, bell: NONE, spore: NONE, shroom: NONE, boil: NONE, duck: NONE, food: NONE,
  },
  gaps: { ...DON_POPI.gaps, blackhead: 22, dust: 40 },
  blackheads: { radius: [2.4, 4], noseShare: 0.35 },
};

export const ANSELMO: Character = {
  ...DON_POPI,
  id: 'anselmo',
  name: 'Don Anselmo',
  palette: {
    skin: '#dea586', lid: '#cb8a70', pore: '#cd9176', lips: '#b3705f', mouthLine: '#6b352c',
    hair: '#c2bcb1', lash: '#7a6258', iris: '#7f9fb5', irisRim: '#3d5262', irisRays: 'rgba(225,238,245,0.5)',
    towel: '#2f8068', towelSheen: '#a5e0c8',
  },
  pigment: {
    forehead: ['246,205,175', 0.3],
    nose: ['208,78,66', 0.5],
    cheeks: ['212,82,70', 0.4],
    sockets: ['134,66,66', 0.4],
    stubble: ['150,140,140', 0.14],
    spots: { count: 26, size: 8, tint: ['140,84,52', 0.3] },
  },
  // Long and thin, with a big nose, sunken cheeks and wrinkles
  relief: {
    top: 130,
    bottom: 1006,
    depth: 268,
    bumps: {
      browRidge: { x: 108, y: 440, sx: 92, sy: 28, height: 20 },
      sockets: { x: 134, y: 526, sx: 66, sy: 48, height: -50 },
      cheeks: { x: 172, y: 628, sx: 74, sy: 44, height: 22 },
      temples: { x: 256, y: 430, sx: 54, sy: 90, height: -20 },
      noseTip: { x: 0, y: 704, sx: 50, sy: 40, height: 44 },
      noseWings: { x: 60, y: 722, sx: 27, sy: 25, height: 36 },
      nostrils: { x: 36, y: 739, sx: 17, sy: 11, height: -50 },
      muzzle: { x: 0, y: 846, sx: 104, sy: 66, height: 14 },
      philtrum: { x: 0, y: 790, sx: 10, sy: 20, height: -5 },
      chinFold: { x: 0, y: 910, sx: 60, sy: 14, height: -11 },
      chin: { x: 0, y: 956, sx: 56, sy: 32, height: 30 },
    },
    bridge: { height: [12, 76], width: [24, 40], end: [714, 762] },
    lips: { upper: 7, lower: 11, line: 13 },
    creases: [
      // Forehead
      { points: [{ x: 0, y: 344 }, { x: 90, y: 338 }, { x: 170, y: 350 }, { x: 225, y: 372 }], depth: 5, width: 5 },
      { points: [{ x: 0, y: 374 }, { x: 80, y: 366 }, { x: 160, y: 374 }, { x: 215, y: 396 }], depth: 5, width: 5 },
      // Frown
      { points: [{ x: 26, y: 404 }, { x: 22, y: 430 }, { x: 28, y: 456 }], depth: 5, width: 5 },
      // Crow's feet
      { points: [{ x: 208, y: 524 }, { x: 228, y: 514 }, { x: 250, y: 500 }], depth: 5, width: 4 },
      { points: [{ x: 210, y: 538 }, { x: 232, y: 540 }, { x: 254, y: 540 }], depth: 5, width: 4 },
      { points: [{ x: 206, y: 552 }, { x: 226, y: 564 }, { x: 246, y: 578 }], depth: 5, width: 4 },
      // Bags under the eyes
      { points: [{ x: 78, y: 582 }, { x: 110, y: 604 }, { x: 150, y: 608 }, { x: 192, y: 588 }], depth: 7, width: 7 },
      // From the nose to the mouth, and from the mouth down
      { points: [{ x: 84, y: 716 }, { x: 108, y: 750 }, { x: 126, y: 800 }, { x: 130, y: 850 }], depth: 12, width: 9 },
      { points: [{ x: 108, y: 874 }, { x: 112, y: 904 }, { x: 104, y: 936 }], depth: 7, width: 7 },
    ],
  },
  face: symmetricFace([
    { x: 500, y: 130 },
    { x: 628, y: 146 },
    { x: 728, y: 226 },
    { x: 770, y: 360 },
    { x: 774, y: 500 },
    { x: 758, y: 650 },
    { x: 718, y: 805 },
    { x: 646, y: 930 },
    { x: 566, y: 996 },
    { x: 500, y: 1006 },
  ]),
  eyes: both({ x: 634, y: 526, rx: 66, ry: 38 }),
  eyelids: { ball: 60, upper: 66, lower: 64.2, sink: 27, openUpper: 0.36, openLower: 0.36 },
  lashes: 0.022,
  ears: both({ x: 802, y: 582, rx: 64, ry: 126 }),
  nostrils: both({ x: 536, y: 738, rx: 19, ry: 11 }),
  mouth: { x: 500, y: 864, rx: 92, ry: 26 },
  brows: eyebrows([[560, 440], [604, 422], [656, 410], [700, 418], [734, 442]]),
  browHair: { count: 54, half: [16, 8], length: [26, 38], spread: 18 },
  wildStrands: 3,
  locks: shortHair(271, 360, 100),
  towelLine: (x) => 280 + ((x - CENTER) / 300) ** 2 * 84,
  towelStyle: { width: 0.94, knot: 'side' },
  bust: { neck: 0.84, shoulders: 0.92 },
  amounts: {
    blackhead: [22, 28], pimple: NONE, ingrown: NONE, beard: NONE, mustache: NONE, brow: [28, 34],
    nose: [26, 30], ear: [52, 58], crust: NONE, grime: NONE, dust: NONE, hydration: [54, 60], sebum: NONE, stone: NONE, comb: NONE, monocle: NONE, bell: NONE, spore: NONE, shroom: NONE, boil: NONE, duck: NONE, food: NONE,
  },
  gaps: { ...DON_POPI.gaps, blackhead: 34 },
  blackheads: { radius: [2.6, 4], noseShare: 0.4 },
  hairLength: { ...DON_POPI.hairLength, nose: [26, 42], ear: [34, 58] },
};

export const TOMAS: Character = {
  ...DON_POPI,
  id: 'tomas',
  name: 'Tomás',
  palette: {
    skin: '#a26a47', lid: '#8c5638', pore: '#935d3e', lips: '#8f4a40', mouthLine: '#3d1814',
    hair: '#17100e', lash: '#140b08', iris: '#4f2f1a', irisRim: '#1d100a', irisRays: 'rgba(190,130,75,0.4)',
    towel: '#3b78c2', towelSheen: '#a9cdff',
  },
  pigment: {
    forehead: ['205,146,104', 0.35],
    nose: ['150,62,46', 0.26],
    cheeks: ['160,62,48', 0.26],
    sockets: ['74,36,30', 0.34],
    stubble: ['48,40,42', 0.34],
    spots: { count: 24, size: 2.5, tint: ['60,30,20', 0.35] },
  },
  // Square: heavy brow, wide jaw, strong chin
  relief: {
    top: 136,
    bottom: 1004,
    depth: 272,
    bumps: {
      browRidge: { x: 110, y: 446, sx: 98, sy: 26, height: 22 },
      sockets: { x: 138, y: 522, sx: 66, sy: 42, height: -46 },
      cheeks: { x: 200, y: 640, sx: 76, sy: 56, height: 20 },
      temples: { x: 272, y: 430, sx: 50, sy: 90, height: -12 },
      noseTip: { x: 0, y: 690, sx: 46, sy: 32, height: 34 },
      noseWings: { x: 60, y: 707, sx: 27, sy: 23, height: 36 },
      nostrils: { x: 36, y: 722, sx: 17, sy: 10, height: -46 },
      muzzle: { x: 0, y: 830, sx: 124, sy: 75, height: 22 },
      philtrum: { x: 0, y: 773, sx: 11, sy: 19, height: -6 },
      chinFold: { x: 0, y: 902, sx: 66, sy: 13, height: -12 },
      chin: { x: 0, y: 950, sx: 84, sy: 34, height: 32 },
    },
    bridge: { height: [12, 66], width: [26, 42], end: [698, 744] },
    lips: { upper: 17, lower: 21, line: 13 },
    creases: [],
  },
  face: symmetricFace([
    { x: 500, y: 136 },
    { x: 648, y: 150 },
    { x: 760, y: 228 },
    { x: 802, y: 360 },
    { x: 806, y: 510 },
    { x: 804, y: 680 },
    { x: 780, y: 836 },
    { x: 706, y: 948 },
    { x: 600, y: 998 },
    { x: 500, y: 1004 },
  ]),
  eyes: both({ x: 638, y: 520, rx: 66, ry: 38 }),
  eyelids: { ball: 60, upper: 66, lower: 64.2, sink: 27, openUpper: 0.44, openLower: 0.38 },
  lashes: 0.034,
  ears: both({ x: 822, y: 556, rx: 46, ry: 84 }),
  nostrils: both({ x: 536, y: 721, rx: 18, ry: 10 }),
  mouth: { x: 500, y: 848, rx: 106, ry: 38 },
  brows: eyebrows([[558, 438], [606, 422], [664, 412], [714, 416], [748, 436]]),
  browHair: { count: 52, half: [14, 6], length: [20, 27], spread: 17 },
  locks: shortHair(300, 376, 84),
  towelLine: (x) => 304 + ((x - CENTER) / 300) ** 2 * 70,
  towelStyle: { width: 1, knot: 'cross' },
  bust: { neck: 1.12, shoulders: 1.06 },
  beardLine: (x) => {
    const dx = Math.abs(x - CENTER);
    if (dx < 135) return 894;
    return dx > 250 ? 650 : lerp(856, 650, (dx - 135) / 115);
  },
  mustache: DON_POPI.mustache.map((p) => ({ x: p.x, y: p.y + 6 })),
  amounts: {
    blackhead: NONE, pimple: [28, 34], ingrown: [20, 26], beard: [160, 176], mustache: [40, 46], brow: [24, 28],
    nose: NONE, ear: NONE, crust: NONE, grime: NONE, dust: NONE, hydration: NONE, sebum: NONE, stone: NONE, comb: NONE, monocle: NONE, bell: NONE, spore: NONE, shroom: NONE, boil: NONE, duck: NONE, food: NONE,
  },
  gaps: { ...DON_POPI.gaps, pimple: 46, ingrown: 34, beard: 15 },
  hairLength: { ...DON_POPI.hairLength, beard: [17, 25], mustache: [17, 25] },
};

/** For those without eyebrows: well away from the face, so that no skin is set aside for them. */
const NO_BROWS = eyebrows([[560, -900], [600, -900]]);

/** Outline of the part of the sculpture that faces the viewer enough to work on it. */
const ZIB_FACE: Point[] = ([
  [470, 176], [570, 196], [628, 262], [656, 340], [660, 430], [682, 500], [728, 545], [748, 610], [762, 670], [758, 740],
  [752, 800], [740, 850], [680, 892], [612, 940], [560, 982], [450, 984], [385, 960], [342, 900], [340, 830], [322, 780],
  [286, 720], [268, 650], [266, 580], [284, 510], [308, 440], [290, 380], [262, 330], [262, 262], [320, 200],
] as const).map(([x, y]) => ({ x, y }));

export const ZIB: Character = {
  ...NICO,
  id: 'zib',
  name: 'Zib',
  palette: {
    skin: '#8fae2e', lid: '#6f7a30', pore: '#6f8a2c', lips: '#7d8a3a', mouthLine: '#4a1420',
    hair: '#17120f', lash: '#3a3a18', iris: '#e0a412', irisRim: '#5a3a04', irisRays: 'rgba(255,232,120,0.6)',
    towel: '#7a5bd0', towelSheen: '#d5c6ff',
    blood: '#942019', sclera: '#efe4cb', goo: { pale: '#d6fbff', deep: '#5fd0e0' },
  },
  // Only used while the sculpture is not ready
  relief: {
    top: 170,
    bottom: 990,
    depth: 262,
    bumps: {
      browRidge: { x: 110, y: 400, sx: 95, sy: 28, height: 14 },
      sockets: { x: 90, y: 478, sx: 56, sy: 40, height: -26 },
      cheeks: { x: 150, y: 640, sx: 90, sy: 78, height: 26 },
      temples: { x: 262, y: 430, sx: 50, sy: 90, height: -6 },
      noseTip: { x: 0, y: 560, sx: 50, sy: 40, height: 40 },
      noseWings: { x: 45, y: 570, sx: 24, sy: 20, height: 18 },
      nostrils: { x: 27, y: 562, sx: 13, sy: 9, height: -30 },
      muzzle: { x: 0, y: 700, sx: 105, sy: 70, height: 12 },
      philtrum: { x: 0, y: 640, sx: 10, sy: 18, height: -3 },
      chinFold: { x: 0, y: 780, sx: 54, sy: 14, height: -8 },
      chin: { x: 0, y: 850, sx: 80, sy: 50, height: 20 },
    },
    bridge: { height: [4, 30], width: [24, 34], end: [570, 610] },
    lips: { upper: 8, lower: 10, line: 8 },
    creases: [],
  },
  sculpture: {
    eyes: [{ x: -0.36, y: 0.43, z: 0.67, r: 0.21, up: 0.34, down: 0.5 }, { x: 0.34, y: 0.31, z: 0.63, r: 0.175, up: 0.34, down: 0.5 }],
    hideout: CHEEK,
  },
  offLimits: (p) => CHEEK.over(CHEEK.fromPlane(p)),
  face: ZIB_FACE,
  eyes: [{ x: 410, y: 463, rx: 55, ry: 31 }, { x: 585, y: 493, rx: 46, ry: 26 }],
  eyelids: { ball: 52, upper: 54, lower: 54, sink: 0, openUpper: 1.15, openLower: 1.05 },
  ears: [],
  locks: [],
  nostrils: [{ x: 462, y: 560, rx: 14, ry: 20 }, { x: 490, y: 542, rx: 13, ry: 17 }, { x: 518, y: 567, rx: 15, ry: 20 }],
  mouth: { x: 445, y: 700, rx: 88, ry: 36 },
  brows: NO_BROWS,
  browHair: { count: 0, half: [1, 1], length: [1, 1], spread: 1 },
  towelLine: () => 262,
  towelStyle: null,
  eyeReach: 0.72,
  amounts: {
    blackhead: [155, 170], pimple: [25, 29], ingrown: NONE, beard: NONE, mustache: NONE, brow: NONE,
    nose: NONE, ear: NONE, crust: [14, 18], grime: NONE, dust: [24, 30], hydration: NONE, sebum: [11, 11], stone: [5, 5], comb: NONE, monocle: NONE, bell: NONE, spore: NONE, shroom: NONE, boil: NONE, duck: NONE, food: [12, 14],
  },
  nastyPimples: true,
  gaps: { ...DON_POPI.gaps, pimple: 40, blackhead: 11, dust: 44 },
  blackheads: { radius: [2.4, 4.4], noseShare: 0.2 },
};

/** Outline of the skin that the cap leaves in view and that faces the viewer enough to work on it. */
const SETA_FACE: Point[] = ([
  [620, 414], [672, 460], [674, 550], [650, 604], [648, 620], [668, 646], [674, 664], [672, 674], [660, 688], [682, 726],
  [682, 738], [674, 748], [674, 756], [690, 780], [692, 822], [700, 836], [706, 866], [704, 886], [684, 934], [684, 944],
  [692, 950], [640, 984], [400, 984], [378, 976], [312, 954], [312, 948], [338, 950], [344, 938], [308, 908], [278, 866],
  [278, 776], [282, 758], [296, 738], [290, 712], [294, 700], [316, 672], [316, 664], [308, 654], [318, 628], [342, 604],
  [332, 548], [344, 470], [420, 424],
] as const).map(([x, y]) => ({ x, y }));

export const SETA: Character = {
  ...ANSELMO,
  id: 'seta',
  name: 'Hugus',
  palette: {
    ...ANSELMO.palette,
    skin: '#b39a72', lid: '#8c7550', pore: '#9a8058', lips: '#7d6048', mouthLine: '#3a2620',
    hair: '#3d2f20', lash: '#3d2f20', iris: '#d79a1c', irisRim: '#4a3208', irisRays: 'rgba(255,225,120,0.55)',
    sclera: '#e9ddbd', blood: '#7a3f22', goo: { pale: '#ecd9ff', deep: '#a884cf' },
  },
  // Only used while the sculpture is not ready
  relief: { ...ANSELMO.relief, creases: [] },
  sculpture: {
    eyes: [
      { x: -0.3, y: 0.36, z: 0.56, r: 0.185, up: 0.42, down: 0.6 },
      { x: 0.31, y: 0.24, z: 0.55, r: 0.21, up: 0.22, down: 0.78, tint: 'milky' },
    ],
    hideout: null,
  },
  offLimits: isOvergrown,
  face: SETA_FACE,
  eyes: [{ x: 425, y: 482, rx: 50, ry: 34 }, { x: 578, y: 516, rx: 56, ry: 36 }],
  eyelids: { ball: 52, upper: 54, lower: 54, sink: 0, openUpper: 1.15, openLower: 1.05 },
  eyeReach: 0.7,
  ears: [],
  locks: [],
  nostrils: [{ x: 500, y: 690, rx: 14, ry: 10 }, { x: 540, y: 694, rx: 14, ry: 10 }],
  mouth: { x: 512, y: 768, rx: 92, ry: 44 },
  brows: NO_BROWS,
  browHair: { count: 0, half: [1, 1], length: [1, 1], spread: 1 },
  towelLine: () => 270,
  towelStyle: null,
  amounts: {
    blackhead: [76, 86], pimple: [14, 17], ingrown: NONE, beard: NONE, mustache: NONE, brow: NONE,
    nose: NONE, ear: NONE, crust: [14, 18], grime: NONE, dust: [10, 13], hydration: [15, 19], sebum: NONE, stone: NONE, comb: NONE, monocle: NONE, bell: NONE, spore: [SPORES.length, SPORES.length], shroom: [SHROOMS.length, SHROOMS.length], boil: NONE, duck: NONE, food: [10, 12],
  },
  gaps: { ...DON_POPI.gaps, pimple: 38, blackhead: 11, dust: 42 },
  blackheads: { radius: [2.4, 4.2], noseShare: 0.45 },
};

/** Outline of the skin of the sculpture that no wig covers and that faces the viewer enough to work on it. */
const VLADO_FACE: Point[] = ([
  [344, 318], [600, 322], [660, 390], [686, 450], [688, 488], [698, 498], [708, 498], [722, 528], [748, 608], [764, 686],
  [764, 792], [746, 856], [736, 862], [664, 876], [642, 876], [624, 894], [600, 908], [400, 908], [382, 854], [374, 844],
  [374, 814], [366, 806], [338, 796], [314, 780], [296, 722], [292, 538], [334, 402],
] as const).map(([x, y]) => ({ x, y }));

export const VLADO: Character = {
  ...ANSELMO,
  id: 'vlado',
  name: 'Vladimico',
  palette: {
    skin: '#8f8a92', lid: '#6d5a72', pore: '#7d7682', lips: '#4b2338', mouthLine: '#1c0a12',
    hair: '#26222a', lash: '#2a1a2a', iris: '#e0a412', irisRim: '#5a3a04', irisRays: 'rgba(255,232,120,0.6)',
    towel: '#5a1230', towelSheen: '#d45a82',
    blood: '#571238', sclera: '#eadfc6',
  },
  // Only used while the sculpture is not ready
  relief: { ...ANSELMO.relief, creases: [] },
  sculpture: {
    eyes: [
      { x: -0.35, y: 0.26, z: 0.6, r: 0.205, up: 0.56, down: 0.48 },
      { x: 0.34, y: 0.14, z: 0.57, r: 0.19, up: 0.2, down: 0.42, tint: 'milky' },
    ],
    hideout: 'lid',
  },
  offLimits(p) {
    const inside = (x: number, y: number, rx: number, ry: number) => ((p.x - x) / rx) ** 2 + ((p.y - y) / ry) ** 2 < 1;
    // The wig, the monocle, the moustache and both eyebrows
    return overLid(planeToSculpt(p)) || inside(411, 505, 82, 82) || inside(505, 712, 135, 42) || inside(415, 428, 85, 26) || inside(610, 468, 85, 36);
  },
  face: VLADO_FACE,
  eyes: [{ x: 412, y: 505, rx: 55, ry: 36 }, { x: 585, y: 535, rx: 51, ry: 29 }],
  eyelids: { ball: 52, upper: 54, lower: 54, sink: 0, openUpper: 1.15, openLower: 1.05 },
  ears: [{ x: 236, y: 490, rx: 40, ry: 34 }, { x: 756, y: 508, rx: 40, ry: 34 }],
  locks: [],
  nostrils: [{ x: 467, y: 662, rx: 16, ry: 13 }, { x: 537, y: 667, rx: 18, ry: 14 }],
  mouth: { x: 497, y: 748, rx: 95, ry: 36 },
  brows: eyebrows([[546, 436], [580, 432], [622, 445]]),
  // His eyebrows are part of the sculpture
  browHair: { count: 0, half: [1, 1], length: [1, 1], spread: 1 },
  wildStrands: 1,
  towelLine: () => 300,
  towelStyle: null,
  eyeReach: 0.74,
  amounts: {
    blackhead: [125, 138], pimple: [22, 26], ingrown: NONE, beard: NONE, mustache: NONE, brow: [10, 14],
    nose: [16, 20], ear: [22, 28], crust: [14, 18], grime: NONE, dust: NONE, hydration: [26, 32],
    sebum: [10, 10], stone: [4, 4], comb: [1, 1], monocle: [1, 1], bell: NONE, spore: NONE, shroom: NONE, boil: NONE, duck: NONE, food: [12, 14],
  },
  gaps: { ...DON_POPI.gaps, blackhead: 11, pimple: 38 },
  blackheads: { radius: [2.4, 4.4], noseShare: 0.45 },
  hairLength: { ...DON_POPI.hairLength, nose: [16, 28], ear: [20, 34] },
};

/** Bottom of the gap between two of the chins of Brontes, k counted from the top, worked out from his sculpture. */
const chinCrease = (k: number) => (x: number): number => {
  const s = (x - 500) / 250;
  const roll = (i: number) => -0.84 - 0.255 * i + 0.17 * s * s * (1 - 0.1 * i) + 0.035 * Math.sin(s * 3 + i * 1.7);
  return 570 - ((roll(k) + roll(k + 1)) / 2) * 250;
};
/** The same between the two lowest rolls over his eye. */
const browCrease = (x: number): number => {
  const s = (x - 500) / 250;
  const roll = (i: number) => 0.93 + 0.2 * i - 0.1 * Math.cos(s * 2.6) * (1 - 0.25 * i) - 0.03 * Math.sin(s * 7 + i * 2);
  return 570 - ((roll(0) + roll(1)) / 2) * 250;
};

/** Outline of the part of the sculpture that faces the viewer enough to work on it. */
const BRONTES_FACE: Point[] = ([
  [390, 290], [610, 290], [680, 360], [708, 446], [762, 544], [790, 618], [802, 838], [784, 850], [784, 860], [766, 890],
  [774, 898], [808, 904], [810, 938], [790, 950], [784, 956], [784, 964], [790, 970], [812, 970], [812, 974], [620, 974],
  [190, 974], [190, 966], [208, 968], [214, 962], [214, 956], [192, 938], [196, 896], [208, 894], [216, 886], [200, 862],
  [204, 844], [198, 838], [210, 618], [248, 524], [286, 456], [296, 456], [302, 450], [300, 418], [320, 360],
] as const).map(([x, y]) => ({ x, y }));

export const BRONTES: Character = {
  ...TOMAS,
  id: 'brontes',
  name: 'Brontes',
  palette: {
    skin: '#c07a55', lid: '#a5613f', pore: '#a8623f', lips: '#8f4a38', mouthLine: '#43201b',
    hair: '#3a1f10', lash: '#2f180d', iris: '#e0b012', irisRim: '#5a3f04', irisRays: 'rgba(255,240,130,0.6)',
    towel: '#3b78c2', towelSheen: '#a9cdff', sclera: '#efe4cb',
  },
  // Only used while the sculpture is not ready
  relief: { ...TOMAS.relief, top: 130, bottom: 1004 },
  sculpture: { eyes: [{ x: 0, y: 0.36, z: 0.66, r: 0.37, up: 0.62, down: 0.55 }], hideout: [CHINS, BROW] },
  offLimits: (p) => [CHINS, BROW].some((fold) => fold.over(fold.fromPlane(p))),
  face: BRONTES_FACE,
  eyes: [{ x: 500, y: 480, rx: 96, ry: 60 }],
  eyelids: { ball: 92, upper: 96, lower: 96, sink: 0, openUpper: 1.15, openLower: 1.05 },
  eyeReach: 1.45,
  ears: [],
  locks: [],
  nostrils: [{ x: 467, y: 664, rx: 23, ry: 19 }, { x: 538, y: 661, rx: 24, ry: 20 }],
  mouth: { x: 508, y: 731, rx: 120, ry: 50 },
  brows: NO_BROWS,
  browHair: { count: 0, half: [1, 1], length: [1, 1], spread: 1 },
  towelLine: () => 280,
  towelStyle: null,
  beardLine: (x) => (Math.abs(x - CENTER) > 125 ? 640 : 1100),
  amounts: {
    blackhead: [165, 180], pimple: [28, 32], ingrown: [14, 18], beard: [124, 138], mustache: NONE, brow: NONE,
    nose: [16, 20], ear: NONE, crust: [24, 28], grime: [12, 16], dust: NONE, hydration: NONE,
    sebum: [20, 20], stone: [8, 8], comb: NONE, monocle: NONE, bell: [1, 1], spore: NONE, shroom: NONE, boil: NONE, duck: NONE, food: [16, 18],
  },
  // 1: a second fold, over the eye, moved what was on it
  revision: 1,
  nastyPimples: true,
  // Hairs grow back into the creases between his chins, and between the rolls over his eye
  creases: { hairs: [10, 14], lines: [browCrease, chinCrease(0), chinCrease(1), chinCrease(2)] },
  gaps: { ...DON_POPI.gaps, pimple: 42, ingrown: 32, beard: 13.5, blackhead: 11.5 },
  blackheads: { radius: [2.4, 4.6], noseShare: 0.35 },
};

/** Outline of both heads, as far as they face the viewer enough to work on them. */
const TRIZ_FACE: Point[] = ([
  [594, 214], [716, 214], [732, 224], [766, 274], [782, 328], [780, 380], [772, 404], [756, 432], [724, 462], [696, 476],
  [654, 488], [636, 506], [620, 546], [620, 556], [626, 562], [638, 562], [674, 552], [696, 562], [714, 558], [736, 566],
  [754, 546], [766, 542], [822, 562], [834, 616], [830, 630], [814, 652], [788, 668], [784, 702], [766, 742], [748, 762],
  [720, 782], [720, 802], [684, 838], [692, 846], [742, 848], [762, 854], [764, 872], [770, 878], [798, 884], [796, 894],
  [768, 924], [768, 930], [776, 938], [836, 942], [840, 962], [812, 984], [780, 1000], [526, 1000], [250, 1000], [186, 964],
  [172, 950], [166, 930], [214, 932], [220, 922], [198, 902], [196, 892], [206, 882], [232, 878], [246, 852], [286, 842],
  [292, 830], [280, 814], [280, 798], [310, 792], [316, 786], [292, 760], [256, 754], [224, 736], [204, 692], [196, 636],
  [198, 570], [228, 528], [286, 500], [286, 398], [266, 334], [238, 290], [240, 268], [268, 248], [302, 242], [358, 266],
  [370, 276], [390, 272], [452, 276], [482, 270], [524, 276], [536, 270], [578, 224],
] as const).map(([x, y]) => ({ x, y }));

export const TRIZ: Character = {
  ...DON_POPI,
  id: 'triz',
  name: 'Triz',
  palette: {
    skin: '#a3a13f', lid: '#7d7b2e', pore: '#8a8834', lips: '#8a4a62', mouthLine: '#3a1f30',
    hair: '#4d2360', lash: '#33203c', iris: '#d79a1c', irisRim: '#4a3208', irisRays: 'rgba(255,225,120,0.55)',
    towel: '#e98a2c', towelSheen: '#ffd49a',
    blood: '#73590d', sclera: '#efe8c4', goo: { pale: '#eaffb0', deep: '#a9d63c' },
  },
  sculpture: {
    eyes: [
      { x: -0.52, y: 0.42, z: 0.62, r: 0.27, up: 0.55, down: 0.7 }, { x: 0.06, y: 0.3, z: 0.72, r: 0.17, up: 0.62, down: 0.7, tint: 'green' },
      { x: -0.24, y: 0.92, z: 0.62, r: 0.14, up: 0.66, down: 0.7, tint: 'milky' }, { x: 0.52, y: 1.02, z: 0.46, r: 0.15, up: 0.5, down: 0.7 },
      { x: 0.86, y: 0.98, z: 0.4, r: 0.19, up: 0.7, down: 0.7, tint: 'red' }, { x: -0.95, y: -0.08, z: 0.42, r: 0.12, up: 0.58, down: 0.7 },
    ],
    hideout: MAW,
  },
  offLimits: (p) => isOverBoil(p) || MAW.over(MAW.fromPlane(p)) || ((p.x - 685) / 62) ** 2 + ((p.y - 432) / 40) ** 2 < 1,
  face: TRIZ_FACE,
  eyes: [
    { x: 370, y: 465, rx: 72, ry: 52 }, { x: 515, y: 495, rx: 46, ry: 34 }, { x: 440, y: 340, rx: 38, ry: 28 },
    { x: 630, y: 315, rx: 41, ry: 29 }, { x: 715, y: 325, rx: 51, ry: 38 }, { x: 262, y: 590, rx: 33, ry: 24 },
  ],
  eyelids: { ball: 52, upper: 54, lower: 54, sink: 0, openUpper: 1.15, openLower: 1.05 },
  ears: [{ x: 237, y: 445, rx: 40, ry: 48 }, { x: 796, y: 596, rx: 34, ry: 40 }],
  locks: [],
  nostrils: [{ x: 430, y: 605, rx: 19, ry: 17 }, { x: 472, y: 602, rx: 16, ry: 16 }],
  mouth: { x: 470, y: 690, rx: 135, ry: 62 },
  brows: NO_BROWS,
  browHair: { count: 0, half: [1, 1], length: [1, 1], spread: 1 },
  wildStrands: 2,
  towelLine: () => 170,
  towelStyle: null,
  beardLine: (x) => (x < 330 ? 660 : 790),
  amounts: {
    blackhead: [180, 196], pimple: [21, 25], ingrown: [13, 17], beard: [106, 118], mustache: NONE, brow: NONE,
    nose: [14, 18], ear: [18, 22], crust: [34, 40], grime: NONE, dust: [9, 12], hydration: [18, 22],
    sebum: [7, 7], stone: [3, 3], comb: NONE, monocle: NONE, bell: NONE, spore: NONE, shroom: NONE, boil: [BOILS.length, BOILS.length], duck: [1, 1], food: [14, 16],
  },
  gaps: { ...DON_POPI.gaps, blackhead: 10, beard: 13, pimple: 36, ingrown: 30, dust: 42 },
  blackheads: { radius: [2.2, 4.6], noseShare: 0.25 },
};

export const CHARACTERS: Character[] = [NICO, MARTA, ANSELMO, TOMAS, DON_POPI, ZIB, SETA, VLADO, BRONTES, TRIZ];

export const characterById = (id: string): Character | undefined => CHARACTERS.find((c) => c.id === id);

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
    !c.offLimits?.(p) &&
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
